import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { hashPassword, verifyPasswordHash } from './authSecurity.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.resolve(__dirname, '../../.data');
const DB_PATH = path.join(DATA_DIR, 'deep_studio.sqlite');

fs.mkdirSync(DATA_DIR, { recursive: true });

const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

db.exec(`
  CREATE TABLE IF NOT EXISTS institutions (
    id TEXT PRIMARY KEY,
    rg TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    size_tier TEXT NOT NULL,
    plan TEXT NOT NULL,
    default_study_format TEXT NOT NULL,
    daily_target_minutes INTEGER NOT NULL DEFAULT 180,
    welcome_message TEXT NOT NULL DEFAULT '',
    owner_account_id TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS accounts (
    id TEXT PRIMARY KEY,
    institution_id TEXT NOT NULL,
    ra TEXT NOT NULL,
    role TEXT NOT NULL,
    creator_position TEXT NOT NULL DEFAULT '',
    name TEXT NOT NULL,
    subject_area TEXT NOT NULL DEFAULT '',
    cohort TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL,
    password_salt TEXT,
    password_hash TEXT,
    adaptive_format TEXT NOT NULL DEFAULT 'Simulados Ativos',
    daily_target_minutes INTEGER NOT NULL DEFAULT 180,
    restrict_simulado_scores INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    activated_at TEXT,
    UNIQUE(institution_id, ra),
    FOREIGN KEY (institution_id) REFERENCES institutions(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS access_requests (
    id TEXT PRIMARY KEY,
    institution_id TEXT NOT NULL,
    role TEXT NOT NULL,
    name TEXT NOT NULL,
    detail TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL,
    generated_ra TEXT,
    account_id TEXT,
    created_at TEXT NOT NULL,
    reviewed_at TEXT,
    FOREIGN KEY (institution_id) REFERENCES institutions(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS user_workspaces (
    account_id TEXT PRIMARY KEY,
    settings_json TEXT NOT NULL,
    routines_json TEXT NOT NULL,
    spreadsheets_json TEXT NOT NULL,
    sources_json TEXT NOT NULL,
    flashcards_json TEXT NOT NULL,
    notes_json TEXT NOT NULL,
    chats_json TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS inst_routines (
    id TEXT PRIMARY KEY,
    institution_id TEXT NOT NULL,
    author_id TEXT NOT NULL,
    author_name TEXT NOT NULL,
    target_scope TEXT NOT NULL,
    target_label TEXT NOT NULL,
    title TEXT NOT NULL,
    subject TEXT NOT NULL,
    day TEXT NOT NULL,
    start_time TEXT NOT NULL,
    duration_min INTEGER NOT NULL,
    notes TEXT NOT NULL DEFAULT '',
    is_task INTEGER NOT NULL DEFAULT 0,
    completed_by_json TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL,
    FOREIGN KEY (institution_id) REFERENCES institutions(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS inst_questions (
    id TEXT PRIMARY KEY,
    institution_id TEXT NOT NULL,
    author_id TEXT NOT NULL,
    author_name TEXT NOT NULL,
    subject TEXT NOT NULL,
    topic TEXT NOT NULL,
    difficulty TEXT NOT NULL,
    question TEXT NOT NULL,
    options_json TEXT NOT NULL,
    correct_index INTEGER NOT NULL,
    explanation TEXT NOT NULL DEFAULT '',
    generated_by_jarvis INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    FOREIGN KEY (institution_id) REFERENCES institutions(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS inst_grades (
    id TEXT PRIMARY KEY,
    institution_id TEXT NOT NULL,
    student_id TEXT NOT NULL,
    student_name TEXT NOT NULL,
    author_id TEXT NOT NULL,
    author_name TEXT NOT NULL,
    kind TEXT NOT NULL,
    title TEXT NOT NULL,
    subject TEXT NOT NULL,
    score REAL NOT NULL,
    max_score REAL NOT NULL,
    notes TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    FOREIGN KEY (institution_id) REFERENCES institutions(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS inst_forum_posts (
    id TEXT PRIMARY KEY,
    institution_id TEXT NOT NULL,
    author_id TEXT NOT NULL,
    author_name TEXT NOT NULL,
    author_role TEXT NOT NULL,
    subject TEXT NOT NULL,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (institution_id) REFERENCES institutions(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS inst_forum_replies (
    id TEXT PRIMARY KEY,
    institution_id TEXT NOT NULL,
    post_id TEXT NOT NULL,
    author_id TEXT NOT NULL,
    author_name TEXT NOT NULL,
    author_role TEXT NOT NULL,
    body TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (post_id) REFERENCES inst_forum_posts(id) ON DELETE CASCADE
  );
`);

export type InstRole = 'institution_admin' | 'professor' | 'student';
export type InstPlan = 'Starter' | 'Turma Pro' | 'Campus Full';
export type AdaptiveFormat =
  | 'Simulados Ativos'
  | 'Flashcards & Revisão'
  | 'Resumos & Mapas'
  | 'Blocos Pomodoro';

function nowIso(): string {
  return new Date().toISOString();
}

function generateUniqueSixDigitRg(): string {
  const checkStmt = db.prepare('SELECT 1 FROM institutions WHERE rg = ? LIMIT 1');
  for (let i = 0; i < 40; i += 1) {
    const candidate = String(crypto.randomInt(100000, 1000000));
    if (!checkStmt.get(candidate)) return candidate;
  }
  throw new Error('Falha ao gerar RG institucional único.');
}

function generateUniqueSixDigitRa(institutionId: string): string {
  const checkStmt = db.prepare(
    'SELECT 1 FROM accounts WHERE institution_id = ? AND ra = ? LIMIT 1'
  );
  for (let i = 0; i < 40; i += 1) {
    const candidate = String(crypto.randomInt(100000, 1000000));
    if (!checkStmt.get(institutionId, candidate)) return candidate;
  }
  throw new Error('Falha ao gerar RA único para a instituição.');
}

function createZeroedWorkspaceRow(accountId: string, name: string, dailyTargetMinutes: number) {
  const settings = {
    studentName: name,
    focusGoal: 'Cadência e autonomia nos estudos',
    dailyTargetMinutes,
    heroAccent: 'cobalt',
    homeAddress: '',
  };
  db.prepare(`
    INSERT INTO user_workspaces (
      account_id, settings_json, routines_json, spreadsheets_json,
      sources_json, flashcards_json, notes_json, chats_json, updated_at
    ) VALUES (?, ?, '[]', '[]', '[]', '[]', '[]', '[]', ?)
  `).run(accountId, JSON.stringify(settings), nowIso());
}

export function listPublicInstitutions() {
  const rows = db
    .prepare(
      `SELECT id, rg, name, size_tier, plan, created_at
       FROM institutions
       ORDER BY created_at DESC
       LIMIT 100`
    )
    .all() as Array<{
    id: string;
    rg: string;
    name: string;
    size_tier: string;
    plan: string;
    created_at: string;
  }>;

  const countStmt = db.prepare(
    'SELECT COUNT(*) as total FROM accounts WHERE institution_id = ?'
  );

  return rows.map((row) => {
    const countRow = countStmt.get(row.id) as { total?: number } | undefined;
    return {
      id: row.id,
      rg: row.rg,
      name: row.name,
      sizeTier: row.size_tier,
      plan: row.plan,
      memberCount: Number(countRow?.total ?? 1),
    };
  });
}

export function findInstitutionByRgOrId(queryStr: string) {
  const cleanedDigits = queryStr.replace(/\D+/g, '').slice(0, 6);
  if (cleanedDigits.length === 6) {
    const byRg = db
      .prepare('SELECT * FROM institutions WHERE rg = ? LIMIT 1')
      .get(cleanedDigits) as Record<string, unknown> | undefined;
    if (byRg) return byRg;
  }
  return db
    .prepare('SELECT * FROM institutions WHERE id = ? LIMIT 1')
    .get(queryStr.trim()) as Record<string, unknown> | undefined;
}

export function createInstitutionAccount(params: {
  institutionName: string;
  sizeTier: string;
  plan: InstPlan;
  defaultStudyFormat: AdaptiveFormat;
  dailyTargetMinutes: number;
  welcomeMessage: string;
  creatorPosition: string;
  creatorName: string;
  password: string;
}) {
  const instId = `inst_${crypto.randomUUID()}`;
  const accountId = `acc_${crypto.randomUUID()}`;
  const rg = generateUniqueSixDigitRg();
  const ra = generateUniqueSixDigitRa(instId);
  const { salt, hash } = hashPassword(params.password);
  const createdAt = nowIso();
  const dailyMin = Math.max(30, Math.min(720, Math.round(params.dailyTargetMinutes || 180)));

  db.exec('BEGIN');
  try {
    db.prepare(`
      INSERT INTO institutions (
        id, rg, name, size_tier, plan, default_study_format,
        daily_target_minutes, welcome_message, owner_account_id, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      instId,
      rg,
      params.institutionName.trim().slice(0, 90),
      params.sizeTier.trim().slice(0, 50) || 'Média (51–300)',
      params.plan,
      params.defaultStudyFormat,
      dailyMin,
      params.welcomeMessage.trim().slice(0, 280),
      accountId,
      createdAt
    );

    db.prepare(`
      INSERT INTO accounts (
        id, institution_id, ra, role, creator_position, name,
        subject_area, cohort, status, password_salt, password_hash,
        adaptive_format, daily_target_minutes, restrict_simulado_scores,
        created_at, activated_at
      ) VALUES (?, ?, ?, 'institution_admin', ?, ?, 'Coordenação', '', 'active', ?, ?, ?, ?, 0, ?, ?)
    `).run(
      accountId,
      instId,
      ra,
      params.creatorPosition.trim().slice(0, 60) || 'Diretor / Coordenador',
      params.creatorName.trim().slice(0, 80),
      salt,
      hash,
      params.defaultStudyFormat,
      dailyMin,
      createdAt,
      createdAt
    );

    createZeroedWorkspaceRow(accountId, params.creatorName.trim().slice(0, 80), dailyMin);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  return {
    institutionId: instId,
    rg,
    ra,
    accountId,
    role: 'institution_admin' as const,
  };
}

export function createAccessRequest(params: {
  institutionId: string;
  role: 'professor' | 'student';
  name: string;
  detail: string;
}) {
  const inst = db
    .prepare('SELECT id, rg, name FROM institutions WHERE id = ? LIMIT 1')
    .get(params.institutionId) as { id: string; rg: string; name: string } | undefined;
  if (!inst) {
    throw new Error('Instituição não encontrada. Confira o nome ou RG institucional.');
  }

  const requestId = `req_${crypto.randomUUID()}`;
  const createdAt = nowIso();
  db.prepare(`
    INSERT INTO access_requests (
      id, institution_id, role, name, detail, status, created_at
    ) VALUES (?, ?, ?, ?, ?, 'pending', ?)
  `).run(
    requestId,
    inst.id,
    params.role,
    params.name.trim().slice(0, 80),
    params.detail.trim().slice(0, 60),
    createdAt
  );

  return {
    requestId,
    institutionId: inst.id,
    institutionRg: inst.rg,
    institutionName: inst.name,
    role: params.role,
    status: 'pending' as const,
  };
}

export function getAccessRequestStatus(requestId: string) {
  const row = db
    .prepare(
      `SELECT r.id, r.institution_id, r.role, r.name, r.detail, r.status, r.generated_ra,
              i.rg as institution_rg, i.name as institution_name
       FROM access_requests r
       JOIN institutions i ON i.id = r.institution_id
       WHERE r.id = ? LIMIT 1`
    )
    .get(requestId) as Record<string, unknown> | undefined;
  if (!row) return null;
  return {
    requestId: String(row.id),
    institutionId: String(row.institution_id),
    institutionRg: String(row.institution_rg),
    institutionName: String(row.institution_name),
    role: row.role as 'professor' | 'student',
    name: String(row.name),
    detail: String(row.detail ?? ''),
    status: row.status as 'pending' | 'approved' | 'rejected',
    generatedRa: row.generated_ra ? String(row.generated_ra) : null,
  };
}

export function reviewAccessRequest(params: {
  requestId: string;
  institutionId: string;
  approve: boolean;
}) {
  const reqRow = db
    .prepare(
      'SELECT * FROM access_requests WHERE id = ? AND institution_id = ? LIMIT 1'
    )
    .get(params.requestId, params.institutionId) as Record<string, unknown> | undefined;

  if (!reqRow) {
    throw new Error('Solicitação não encontrada nesta instituição.');
  }
  if (reqRow.status !== 'pending') {
    throw new Error('Esta solicitação já foi analisada.');
  }

  const inst = db
    .prepare('SELECT default_study_format, daily_target_minutes FROM institutions WHERE id = ? LIMIT 1')
    .get(params.institutionId) as { default_study_format: string; daily_target_minutes: number } | undefined;

  const reviewedAt = nowIso();

  if (!params.approve) {
    db.prepare(
      `UPDATE access_requests SET status = 'rejected', reviewed_at = ? WHERE id = ?`
    ).run(reviewedAt, params.requestId);
    return { status: 'rejected' as const, generatedRa: null };
  }

  const ra = generateUniqueSixDigitRa(params.institutionId);
  const accountId = `acc_${crypto.randomUUID()}`;
  const role = reqRow.role === 'professor' ? 'professor' : 'student';
  const name = String(reqRow.name);
  const detail = String(reqRow.detail ?? '');
  const dailyMin = Number(inst?.daily_target_minutes ?? 180);
  const adaptiveFormat = String(inst?.default_study_format ?? 'Simulados Ativos');

  db.exec('BEGIN');
  try {
    db.prepare(`
      INSERT INTO accounts (
        id, institution_id, ra, role, creator_position, name,
        subject_area, cohort, status, adaptive_format, daily_target_minutes,
        restrict_simulado_scores, created_at
      ) VALUES (?, ?, ?, ?, '', ?, ?, ?, 'approved_pending_password', ?, ?, 0, ?)
    `).run(
      accountId,
      params.institutionId,
      ra,
      role,
      name,
      role === 'professor' ? detail : '',
      role === 'student' ? detail : '',
      adaptiveFormat,
      dailyMin,
      reviewedAt
    );

    createZeroedWorkspaceRow(accountId, name, dailyMin);

    db.prepare(
      `UPDATE access_requests
       SET status = 'approved', generated_ra = ?, account_id = ?, reviewed_at = ?
       WHERE id = ?`
    ).run(ra, accountId, reviewedAt, params.requestId);

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  return { status: 'approved' as const, generatedRa: ra, accountId };
}

export function checkRaActivationState(institutionIdOrRg: string, ra: string) {
  const inst = findInstitutionByRgOrId(institutionIdOrRg);
  if (!inst) {
    return { found: false as const, status: null, institutionName: null, institutionRg: null, role: null };
  }
  const acc = db
    .prepare(
      'SELECT id, name, role, status FROM accounts WHERE institution_id = ? AND ra = ? LIMIT 1'
    )
    .get(String(inst.id), ra) as
    | { id: string; name: string; role: InstRole; status: string }
    | undefined;

  if (!acc) {
    return {
      found: false as const,
      status: null,
      institutionName: String(inst.name),
      institutionRg: String(inst.rg),
      role: null,
    };
  }

  return {
    found: true as const,
    status: acc.status as 'approved_pending_password' | 'active',
    name: acc.name,
    role: acc.role,
    institutionId: String(inst.id),
    institutionName: String(inst.name),
    institutionRg: String(inst.rg),
  };
}

export function activateAccountPassword(params: {
  institutionIdOrRg: string;
  ra: string;
  password: string;
}) {
  const inst = findInstitutionByRgOrId(params.institutionIdOrRg);
  if (!inst) {
    throw new Error('Instituição não encontrada.');
  }
  const acc = db
    .prepare('SELECT * FROM accounts WHERE institution_id = ? AND ra = ? LIMIT 1')
    .get(String(inst.id), params.ra) as Record<string, unknown> | undefined;

  if (!acc) {
    throw new Error('RA não localizado nesta instituição.');
  }
  if (acc.status !== 'approved_pending_password') {
    throw new Error('Este RA já possui senha cadastrada. Faça login usando sua senha.');
  }

  const { salt, hash } = hashPassword(params.password);
  const activatedAt = nowIso();
  db.prepare(
    `UPDATE accounts
     SET status = 'active', password_salt = ?, password_hash = ?, activated_at = ?
     WHERE id = ?`
  ).run(salt, hash, activatedAt, String(acc.id));

  return {
    accountId: String(acc.id),
    institutionId: String(inst.id),
    rg: String(inst.rg),
    ra: String(acc.ra),
    role: acc.role as InstRole,
    name: String(acc.name),
  };
}

export function authenticateByRaOrRg(params: {
  institutionIdOrRg: string;
  ra?: string;
  password: string;
}) {
  const inst = findInstitutionByRgOrId(params.institutionIdOrRg);
  if (!inst) return null;

  let acc: Record<string, unknown> | undefined;
  const cleanRa = (params.ra ?? '').replace(/\D+/g, '').slice(0, 6);

  if (cleanRa.length === 6) {
    acc = db
      .prepare('SELECT * FROM accounts WHERE institution_id = ? AND ra = ? LIMIT 1')
      .get(String(inst.id), cleanRa) as Record<string, unknown> | undefined;
  } else {
    // Institution founder can also authenticate directly using the institution RG + founder password
    acc = db
      .prepare('SELECT * FROM accounts WHERE id = ? AND institution_id = ? LIMIT 1')
      .get(String(inst.owner_account_id), String(inst.id)) as Record<string, unknown> | undefined;
  }

  if (!acc || acc.status !== 'active') return null;

  const valid = verifyPasswordHash(
    params.password,
    String(acc.password_salt ?? ''),
    String(acc.password_hash ?? '')
  );
  if (!valid) return null;

  return {
    accountId: String(acc.id),
    institutionId: String(inst.id),
    institutionName: String(inst.name),
    rg: String(inst.rg),
    ra: String(acc.ra),
    role: acc.role as InstRole,
    name: String(acc.name),
  };
}

export function getAccountSessionSummary(accountId: string) {
  const row = db
    .prepare(
      `SELECT a.*, i.rg as institution_rg, i.name as institution_name, i.size_tier, i.plan
       FROM accounts a
       JOIN institutions i ON i.id = a.institution_id
       WHERE a.id = ? LIMIT 1`
    )
    .get(accountId) as Record<string, unknown> | undefined;
  if (!row) return null;
  return {
    accountId: String(row.id),
    institutionId: String(row.institution_id),
    institutionName: String(row.institution_name),
    institutionRg: String(row.institution_rg),
    sizeTier: String(row.size_tier),
    plan: row.plan as InstPlan,
    ra: String(row.ra),
    role: row.role as InstRole,
    creatorPosition: String(row.creator_position ?? ''),
    name: String(row.name),
    subjectArea: String(row.subject_area ?? ''),
    cohort: String(row.cohort ?? ''),
    adaptiveFormat: row.adaptive_format as AdaptiveFormat,
    dailyTargetMinutes: Number(row.daily_target_minutes ?? 180),
    restrictSimuladoScores: Boolean(row.restrict_simulado_scores),
  };
}

export function getWorkspaceForAccount(accountId: string) {
  const row = db
    .prepare('SELECT * FROM user_workspaces WHERE account_id = ? LIMIT 1')
    .get(accountId) as Record<string, unknown> | undefined;
  if (!row) {
    return null;
  }
  return {
    settings: JSON.parse(String(row.settings_json)),
    routines: JSON.parse(String(row.routines_json)),
    spreadsheets: JSON.parse(String(row.spreadsheets_json)),
    sources: JSON.parse(String(row.sources_json)),
    flashcards: JSON.parse(String(row.flashcards_json)),
    notes: JSON.parse(String(row.notes_json)),
    chats: JSON.parse(String(row.chats_json)),
  };
}

export function saveWorkspaceForAccount(
  accountId: string,
  payload: {
    settings?: unknown;
    routines?: unknown;
    spreadsheets?: unknown;
    sources?: unknown;
    flashcards?: unknown;
    notes?: unknown;
    chats?: unknown;
  }
) {
  const existing = getWorkspaceForAccount(accountId);
  if (!existing) throw new Error('Espaço de trabalho não encontrado.');

  const next = {
    settings: payload.settings ?? existing.settings,
    routines: Array.isArray(payload.routines) ? payload.routines : existing.routines,
    spreadsheets: Array.isArray(payload.spreadsheets) ? payload.spreadsheets : existing.spreadsheets,
    sources: Array.isArray(payload.sources) ? payload.sources : existing.sources,
    flashcards: Array.isArray(payload.flashcards) ? payload.flashcards : existing.flashcards,
    notes: Array.isArray(payload.notes) ? payload.notes : existing.notes,
    chats: Array.isArray(payload.chats) ? payload.chats : existing.chats,
  };

  db.prepare(`
    UPDATE user_workspaces
    SET settings_json = ?, routines_json = ?, spreadsheets_json = ?,
        sources_json = ?, flashcards_json = ?, notes_json = ?, chats_json = ?, updated_at = ?
    WHERE account_id = ?
  `).run(
    JSON.stringify(next.settings),
    JSON.stringify(next.routines),
    JSON.stringify(next.spreadsheets),
    JSON.stringify(next.sources),
    JSON.stringify(next.flashcards),
    JSON.stringify(next.notes),
    JSON.stringify(next.chats),
    nowIso(),
    accountId
  );

  return next;
}

export function getInstitutionalDashboard(institutionId: string, viewerAccountId: string, viewerRole: InstRole) {
  const inst = db
    .prepare('SELECT * FROM institutions WHERE id = ? LIMIT 1')
    .get(institutionId) as Record<string, unknown> | undefined;
  if (!inst) throw new Error('Instituição não encontrada.');

  const memberRows = db
    .prepare(
      `SELECT id, institution_id, ra, role, creator_position, name, subject_area, cohort,
              status, adaptive_format, daily_target_minutes, restrict_simulado_scores
       FROM accounts
       WHERE institution_id = ?
       ORDER BY created_at ASC`
    )
    .all(institutionId) as Array<Record<string, unknown>>;

  const members = memberRows.map((m) => ({
    id: String(m.id),
    institutionId: String(m.institution_id),
    ra: String(m.ra),
    role: m.role as InstRole,
    creatorPosition: String(m.creator_position ?? ''),
    name: String(m.name),
    subjectArea: String(m.subject_area ?? ''),
    cohort: String(m.cohort ?? ''),
    status: String(m.status),
    adaptiveFormat: m.adaptive_format as AdaptiveFormat,
    dailyTargetMinutes: Number(m.daily_target_minutes ?? 180),
    restrictSimuladoScores: Boolean(m.restrict_simulado_scores),
  }));

  const currentMember = members.find((m) => m.id === viewerAccountId);
  if (!currentMember) throw new Error('Conta não vinculada a esta instituição.');

  const isStaff = viewerRole === 'institution_admin' || viewerRole === 'professor';

  const requestRows = isStaff
    ? (db
        .prepare(
          `SELECT id, role, name, detail, status, generated_ra, created_at
           FROM access_requests
           WHERE institution_id = ?
           ORDER BY created_at DESC
           LIMIT 100`
        )
        .all(institutionId) as Array<Record<string, unknown>>)
    : [];

  const routineRows = db
    .prepare(
      `SELECT * FROM inst_routines
       WHERE institution_id = ?
       ORDER BY created_at DESC
       LIMIT 150`
    )
    .all(institutionId) as Array<Record<string, unknown>>;

  const routines = routineRows
    .map((r) => ({
      id: String(r.id),
      institutionId: String(r.institution_id),
      authorId: String(r.author_id),
      authorName: String(r.author_name),
      targetScope: String(r.target_scope),
      targetLabel: String(r.target_label),
      title: String(r.title),
      subject: String(r.subject),
      day: String(r.day),
      startTime: String(r.start_time),
      durationMin: Number(r.duration_min),
      notes: String(r.notes ?? ''),
      isTask: Boolean(r.is_task),
      completedByIds: JSON.parse(String(r.completed_by_json || '[]')) as string[],
    }))
    .filter((r) => isStaff || r.targetScope === 'all' || r.targetScope === viewerAccountId);

  const questionRows = db
    .prepare(
      `SELECT * FROM inst_questions
       WHERE institution_id = ?
       ORDER BY created_at DESC
       LIMIT 150`
    )
    .all(institutionId) as Array<Record<string, unknown>>;

  const questions = questionRows.map((q) => ({
    id: String(q.id),
    institutionId: String(q.institution_id),
    authorId: String(q.author_id),
    authorName: String(q.author_name),
    subject: String(q.subject),
    topic: String(q.topic),
    difficulty: String(q.difficulty),
    question: String(q.question),
    options: JSON.parse(String(q.options_json || '[]')) as string[],
    correctIndex: Number(q.correct_index ?? 0),
    explanation: String(q.explanation ?? ''),
    generatedByJarvis: Boolean(q.generated_by_jarvis),
  }));

  const restrictMap = new Map<string, boolean>();
  for (const m of members) {
    restrictMap.set(m.id, m.restrictSimuladoScores);
  }

  const gradeRows = db
    .prepare(
      `SELECT * FROM inst_grades
       WHERE institution_id = ?
       ORDER BY created_at DESC
       LIMIT 200`
    )
    .all(institutionId) as Array<Record<string, unknown>>;

  const grades = gradeRows
    .map((g) => ({
      id: String(g.id),
      institutionId: String(g.institution_id),
      studentId: String(g.student_id),
      studentName: String(g.student_name),
      authorId: String(g.author_id),
      authorName: String(g.author_name),
      kind: (g.kind === 'simulado' ? 'simulado' : 'nota') as 'nota' | 'simulado',
      title: String(g.title),
      subject: String(g.subject),
      score: Number(g.score),
      maxScore: Number(g.max_score),
      notes: String(g.notes ?? ''),
    }))
    .filter((g) => {
      if (g.studentId === viewerAccountId) return true;
      if (!isStaff) return false;
      if (g.kind === 'simulado' && restrictMap.get(g.studentId)) return false;
      return true;
    });

  const postRows = db
    .prepare(
      `SELECT * FROM inst_forum_posts
       WHERE institution_id = ?
       ORDER BY created_at DESC
       LIMIT 80`
    )
    .all(institutionId) as Array<Record<string, unknown>>;

  const replyRows = db
    .prepare(
      `SELECT * FROM inst_forum_replies
       WHERE institution_id = ?
       ORDER BY created_at ASC`
    )
    .all(institutionId) as Array<Record<string, unknown>>;

  const repliesByPost = new Map<string, Array<Record<string, unknown>>>();
  for (const rep of replyRows) {
    const pid = String(rep.post_id);
    const list = repliesByPost.get(pid) ?? [];
    list.push({
      id: String(rep.id),
      postId: pid,
      authorId: String(rep.author_id),
      authorName: String(rep.author_name),
      authorRole: rep.author_role as InstRole,
      body: String(rep.body),
      createdAt: String(rep.created_at),
    });
    repliesByPost.set(pid, list);
  }

  const forumPosts = postRows.map((p) => ({
    id: String(p.id),
    institutionId: String(p.institution_id),
    authorId: String(p.author_id),
    authorName: String(p.author_name),
    authorRole: p.author_role as InstRole,
    subject: String(p.subject),
    title: String(p.title),
    body: String(p.body),
    createdAt: String(p.created_at),
    replies: repliesByPost.get(String(p.id)) ?? [],
  }));

  return {
    institution: {
      id: String(inst.id),
      rg: String(inst.rg),
      name: String(inst.name),
      sizeTier: String(inst.size_tier),
      plan: inst.plan as InstPlan,
      defaultStudyFormat: inst.default_study_format as AdaptiveFormat,
      dailyTargetMinutes: Number(inst.daily_target_minutes ?? 180),
      welcomeMessage: String(inst.welcome_message ?? ''),
      ownerAccountId: String(inst.owner_account_id),
    },
    currentMember,
    members,
    accessRequests: requestRows.map((r) => ({
      id: String(r.id),
      role: (r.role === 'professor' ? 'professor' : 'student') as 'professor' | 'student',
      name: String(r.name),
      detail: String(r.detail ?? ''),
      status: String(r.status),
      generatedRa: r.generated_ra ? String(r.generated_ra) : null,
      createdAt: String(r.created_at),
    })),
    routines,
    questions,
    grades,
    forumPosts,
  };
}

export function updateInstitutionSettings(
  institutionId: string,
  patch: {
    plan?: InstPlan;
    sizeTier?: string;
    defaultStudyFormat?: AdaptiveFormat;
    welcomeMessage?: string;
  }
) {
  const existing = db
    .prepare('SELECT * FROM institutions WHERE id = ? LIMIT 1')
    .get(institutionId) as Record<string, unknown> | undefined;
  if (!existing) throw new Error('Instituição não encontrada.');

  db.prepare(`
    UPDATE institutions
    SET plan = ?, size_tier = ?, default_study_format = ?, welcome_message = ?
    WHERE id = ?
  `).run(
    patch.plan ?? String(existing.plan),
    (patch.sizeTier ?? String(existing.size_tier)).slice(0, 50),
    patch.defaultStudyFormat ?? String(existing.default_study_format),
    (patch.welcomeMessage ?? String(existing.welcome_message ?? '')).slice(0, 280),
    institutionId
  );
}

export function updateMemberStudyPreferences(
  accountId: string,
  patch: {
    adaptiveFormat?: AdaptiveFormat;
    dailyTargetMinutes?: number;
    restrictSimuladoScores?: boolean;
  }
) {
  const existing = db
    .prepare('SELECT * FROM accounts WHERE id = ? LIMIT 1')
    .get(accountId) as Record<string, unknown> | undefined;
  if (!existing) throw new Error('Conta não encontrada.');

  db.prepare(`
    UPDATE accounts
    SET adaptive_format = ?, daily_target_minutes = ?, restrict_simulado_scores = ?
    WHERE id = ?
  `).run(
    patch.adaptiveFormat ?? String(existing.adaptive_format),
    Math.max(30, Math.min(720, Math.round(Number(patch.dailyTargetMinutes ?? existing.daily_target_minutes ?? 180)))),
    typeof patch.restrictSimuladoScores === 'boolean'
      ? patch.restrictSimuladoScores
        ? 1
        : 0
      : Number(existing.restrict_simulado_scores ?? 0),
    accountId
  );
}

export function createInstitutionalRoutine(params: {
  institutionId: string;
  authorId: string;
  authorName: string;
  targetScope: string;
  targetLabel: string;
  title: string;
  subject: string;
  day: string;
  startTime: string;
  durationMin: number;
  notes: string;
  isTask: boolean;
}) {
  const id = `rt_${crypto.randomUUID()}`;
  db.prepare(`
    INSERT INTO inst_routines (
      id, institution_id, author_id, author_name, target_scope, target_label,
      title, subject, day, start_time, duration_min, notes, is_task, completed_by_json, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '[]', ?)
  `).run(
    id,
    params.institutionId,
    params.authorId,
    params.authorName,
    params.targetScope || 'all',
    params.targetLabel || 'Toda a turma',
    params.title.trim().slice(0, 120),
    params.subject.trim().slice(0, 60) || 'Geral',
    params.day,
    params.startTime || '09:00',
    Math.max(15, Math.min(360, Math.round(Number(params.durationMin) || 50))),
    params.notes.trim().slice(0, 300),
    params.isTask ? 1 : 0,
    nowIso()
  );
  return id;
}

export function toggleInstitutionalRoutineCompletion(
  institutionId: string,
  routineId: string,
  accountId: string
) {
  const row = db
    .prepare(
      'SELECT completed_by_json, target_scope FROM inst_routines WHERE id = ? AND institution_id = ? LIMIT 1'
    )
    .get(routineId, institutionId) as
    | { completed_by_json: string; target_scope: string }
    | undefined;
  if (!row) throw new Error('Tarefa ou bloco não encontrado.');

  const current = JSON.parse(row.completed_by_json || '[]') as string[];
  const has = current.includes(accountId);
  const next = has ? current.filter((id) => id !== accountId) : [...current, accountId];

  db.prepare('UPDATE inst_routines SET completed_by_json = ? WHERE id = ?').run(
    JSON.stringify(next),
    routineId
  );
}

export function addInstitutionalQuestions(params: {
  institutionId: string;
  authorId: string;
  authorName: string;
  items: Array<{
    subject: string;
    topic: string;
    difficulty: string;
    question: string;
    options: string[];
    correctIndex: number;
    explanation: string;
    generatedByJarvis: boolean;
  }>;
}) {
  const stmt = db.prepare(`
    INSERT INTO inst_questions (
      id, institution_id, author_id, author_name, subject, topic, difficulty,
      question, options_json, correct_index, explanation, generated_by_jarvis, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const ts = nowIso();
  db.exec('BEGIN');
  try {
    for (const q of params.items) {
      stmt.run(
        `q_${crypto.randomUUID()}`,
        params.institutionId,
        params.authorId,
        params.authorName,
        q.subject.trim().slice(0, 60) || 'Geral',
        q.topic.trim().slice(0, 80) || 'Conteúdo',
        q.difficulty || 'Média',
        q.question.trim().slice(0, 1200),
        JSON.stringify(q.options.slice(0, 4).map((o) => String(o).trim())),
        Math.max(0, Math.min(3, Math.round(q.correctIndex))),
        String(q.explanation || '').trim().slice(0, 800),
        q.generatedByJarvis ? 1 : 0,
        ts
      );
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function saveInstitutionalGrade(params: {
  institutionId: string;
  studentId: string;
  authorId: string;
  authorName: string;
  kind: 'nota' | 'simulado';
  title: string;
  subject: string;
  score: number;
  maxScore: number;
  notes: string;
}) {
  const student = db
    .prepare(
      `SELECT id, name FROM accounts WHERE id = ? AND institution_id = ? AND role = 'student' LIMIT 1`
    )
    .get(params.studentId, params.institutionId) as { id: string; name: string } | undefined;
  if (!student) {
    throw new Error('Aluno não localizado nesta instituição.');
  }
  const maxScore = Math.max(1, Math.min(1000, Number(params.maxScore) || 10));
  const score = Math.max(0, Math.min(maxScore, Number(params.score) || 0));

  db.prepare(`
    INSERT INTO inst_grades (
      id, institution_id, student_id, student_name, author_id, author_name,
      kind, title, subject, score, max_score, notes, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    `g_${crypto.randomUUID()}`,
    params.institutionId,
    student.id,
    student.name,
    params.authorId,
    params.authorName,
    params.kind,
    params.title.trim().slice(0, 100) || 'Avaliação',
    params.subject.trim().slice(0, 60) || 'Geral',
    Number(score.toFixed(2)),
    Number(maxScore.toFixed(2)),
    params.notes.trim().slice(0, 240),
    nowIso()
  );
}

export function createInstitutionalForumPost(params: {
  institutionId: string;
  authorId: string;
  authorName: string;
  authorRole: InstRole;
  subject: string;
  title: string;
  body: string;
}) {
  const id = `post_${crypto.randomUUID()}`;
  db.prepare(`
    INSERT INTO inst_forum_posts (
      id, institution_id, author_id, author_name, author_role, subject, title, body, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    params.institutionId,
    params.authorId,
    params.authorName,
    params.authorRole,
    params.subject.trim().slice(0, 60) || 'Geral',
    params.title.trim().slice(0, 120),
    params.body.trim().slice(0, 1600),
    nowIso()
  );
  return id;
}

export function createInstitutionalForumReply(params: {
  institutionId: string;
  postId: string;
  authorId: string;
  authorName: string;
  authorRole: InstRole;
  body: string;
}) {
  const post = db
    .prepare('SELECT id FROM inst_forum_posts WHERE id = ? AND institution_id = ? LIMIT 1')
    .get(params.postId, params.institutionId);
  if (!post) throw new Error('Tópico do fórum não encontrado.');

  const id = `rep_${crypto.randomUUID()}`;
  db.prepare(`
    INSERT INTO inst_forum_replies (
      id, institution_id, post_id, author_id, author_name, author_role, body, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    params.institutionId,
    params.postId,
    params.authorId,
    params.authorName,
    params.authorRole,
    params.body.trim().slice(0, 1400),
    nowIso()
  );
  return id;
}

function escapeSqliteLike(value: string): string {
  return value.replace(/[%_\\]/g, '\\$&');
}

export function searchInstitutionStudents(institutionId: string, query: string) {
  const clean = query.trim().slice(0, 80);
  const rows = clean
    ? (db
        .prepare(
          `SELECT id, ra, name, cohort, adaptive_format, daily_target_minutes, status
           FROM accounts
           WHERE institution_id = ? AND role = 'student'
             AND (LOWER(name) LIKE LOWER(?) ESCAPE '\\' OR ra LIKE ? ESCAPE '\\')
           ORDER BY name ASC
           LIMIT 30`
        )
        .all(
          institutionId,
          `%${escapeSqliteLike(clean)}%`,
          `%${escapeSqliteLike(clean)}%`
        ) as Array<Record<string, unknown>>)
    : (db
        .prepare(
          `SELECT id, ra, name, cohort, adaptive_format, daily_target_minutes, status
           FROM accounts
           WHERE institution_id = ? AND role = 'student'
           ORDER BY name ASC
           LIMIT 30`
        )
        .all(institutionId) as Array<Record<string, unknown>>);

  return rows.map((r) => ({
    id: String(r.id),
    ra: String(r.ra),
    name: String(r.name),
    cohort: String(r.cohort ?? ''),
    adaptiveFormat: r.adaptive_format as AdaptiveFormat,
    dailyTargetMinutes: Number(r.daily_target_minutes ?? 180),
    status: String(r.status),
  }));
}

export function getStudentRoutineForStaff(institutionId: string, studentId: string) {
  const stu = db
    .prepare(
      `SELECT id, ra, name, cohort, adaptive_format, daily_target_minutes, status
       FROM accounts
       WHERE id = ? AND institution_id = ? AND role = 'student'
       LIMIT 1`
    )
    .get(studentId, institutionId) as Record<string, unknown> | undefined;

  if (!stu) {
    throw new Error('Aluno não localizado nesta instituição.');
  }

  const ws = db
    .prepare('SELECT settings_json, routines_json FROM user_workspaces WHERE account_id = ? LIMIT 1')
    .get(studentId) as { settings_json?: string; routines_json?: string } | undefined;

  let focusGoal = '';
  if (ws?.settings_json) {
    try {
      const parsedSettings = JSON.parse(ws.settings_json) as { focusGoal?: unknown };
      if (typeof parsedSettings.focusGoal === 'string') {
        focusGoal = parsedSettings.focusGoal;
      }
    } catch {
      focusGoal = '';
    }
  }

  let personalRoutines: Array<{
    id: string;
    day: string;
    startTime: string;
    durationMin: number;
    subject: string;
    title: string;
    notes: string;
    accent: string;
    completed: boolean;
    locationName?: string;
  }> = [];

  if (ws?.routines_json) {
    try {
      const parsed = JSON.parse(ws.routines_json);
      if (Array.isArray(parsed)) {
        personalRoutines = parsed
          .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
          .map((item) => ({
            id: String(item.id ?? ''),
            day: String(item.day ?? 'Segunda'),
            startTime: String(item.startTime ?? '08:00'),
            durationMin: Number(item.durationMin ?? 50),
            subject: String(item.subject ?? ''),
            title: String(item.title ?? ''),
            notes: String(item.notes ?? ''),
            accent: String(item.accent ?? 'navy'),
            completed: Boolean(item.completed),
            locationName: typeof item.locationName === 'string' && item.locationName ? item.locationName : undefined,
          }));
      }
    } catch {
      personalRoutines = [];
    }
  }

  const instRows = db
    .prepare(
      `SELECT id, title, subject, day, start_time, duration_min, notes, is_task, target_label, author_name, completed_by_json
       FROM inst_routines
       WHERE institution_id = ? AND (target_scope = 'all' OR target_scope = ?)
       ORDER BY created_at DESC
       LIMIT 100`
    )
    .all(institutionId, studentId) as Array<Record<string, unknown>>;

  const assignedRoutines = instRows.map((r) => {
    let completedIds: string[] = [];
    try {
      const parsedIds = JSON.parse(String(r.completed_by_json || '[]'));
      if (Array.isArray(parsedIds)) {
        completedIds = parsedIds.map(String);
      }
    } catch {
      completedIds = [];
    }
    return {
      id: String(r.id),
      title: String(r.title),
      subject: String(r.subject),
      day: String(r.day),
      startTime: String(r.start_time),
      durationMin: Number(r.duration_min),
      notes: String(r.notes ?? ''),
      isTask: Boolean(r.is_task),
      targetLabel: String(r.target_label),
      authorName: String(r.author_name),
      completedByStudent: completedIds.includes(studentId),
    };
  });

  return {
    student: {
      id: String(stu.id),
      ra: String(stu.ra),
      name: String(stu.name),
      cohort: String(stu.cohort ?? ''),
      adaptiveFormat: stu.adaptive_format as AdaptiveFormat,
      dailyTargetMinutes: Number(stu.daily_target_minutes ?? 180),
      status: String(stu.status),
    },
    focusGoal,
    personalRoutines,
    assignedRoutines,
  };
}

