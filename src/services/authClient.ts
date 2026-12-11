import type {
  AdaptiveStudyFormat,
  AuthSessionUser,
  InstitutionalDashboardPayload,
  InstitutionalPlan,
  PublicInstitutionDirectoryItem,
  QuestionDifficulty,
  StudentRoutineInspectionPayload,
  StudentSearchResult,
} from '../types/institutional';
import type { WeekDay } from '../types/study';

// Held strictly in JS memory (never written to localStorage or sessionStorage)
let sessionBearerToken: string | null = null;

export function setInMemorySessionToken(token: string | null) {
  sessionBearerToken = token;
}

export function getInMemorySessionToken(): string | null {
  return sessionBearerToken;
}

async function apiJson<T>(url: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  if (!headers.has('Content-Type') && init?.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (sessionBearerToken) {
    headers.set('Authorization', `Bearer ${sessionBearerToken}`);
  }
  const res = await fetch(url, { ...init, headers });
  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) {
    throw new Error(data.error || `Erro na requisição (${res.status}).`);
  }
  return data;
}

export async function fetchCaptchaChallenge(): Promise<{
  captchaToken: string;
  svgDataUri: string;
}> {
  return apiJson('/api/auth/captcha');
}

export async function fetchPublicInstitutions(): Promise<PublicInstitutionDirectoryItem[]> {
  const res = await apiJson<{ institutions: PublicInstitutionDirectoryItem[] }>(
    '/api/institutions/directory'
  );
  return res.institutions;
}

export async function createInstitutionAndLogin(payload: {
  institutionName: string;
  sizeTier: string;
  plan: InstitutionalPlan;
  defaultStudyFormat: AdaptiveStudyFormat;
  dailyTargetMinutes: number;
  welcomeMessage: string;
  creatorPosition: string;
  creatorName: string;
  password: string;
  confirmPassword: string;
  captchaToken: string;
  captchaAnswer: string;
}): Promise<{
  token: string;
  credentials: { rg: string; ra: string };
  session: AuthSessionUser;
}> {
  const data = await apiJson<{
    token: string;
    credentials: { rg: string; ra: string };
    session: AuthSessionUser;
  }>('/api/auth/institution/create', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  setInMemorySessionToken(data.token);
  return data;
}

export async function submitAccessRequest(payload: {
  institutionId: string;
  role: 'professor' | 'student';
  name: string;
  detail: string;
  captchaToken: string;
  captchaAnswer: string;
}): Promise<{
  requestId: string;
  institutionId: string;
  institutionRg: string;
  institutionName: string;
  role: 'professor' | 'student';
  status: 'pending';
}> {
  return apiJson('/api/auth/request-access', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function pollAccessRequestStatus(requestId: string): Promise<{
  requestId: string;
  institutionId: string;
  institutionRg: string;
  institutionName: string;
  role: 'professor' | 'student';
  name: string;
  detail: string;
  status: 'pending' | 'approved' | 'rejected';
  generatedRa: string | null;
}> {
  return apiJson(`/api/auth/request-status/${encodeURIComponent(requestId)}`);
}

export async function checkRaStatus(payload: {
  institutionIdOrRg: string;
  ra: string;
}): Promise<{
  found: boolean;
  status: 'approved_pending_password' | 'active' | null;
  name?: string;
  role?: 'institution_admin' | 'professor' | 'student' | null;
  institutionId?: string;
  institutionName?: string | null;
  institutionRg?: string | null;
}> {
  return apiJson('/api/auth/ra-status', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function activateRaPasswordAndLogin(payload: {
  institutionIdOrRg: string;
  ra: string;
  password: string;
  confirmPassword: string;
  captchaToken: string;
  captchaAnswer: string;
}): Promise<{ token: string; session: AuthSessionUser }> {
  const data = await apiJson<{ token: string; session: AuthSessionUser }>(
    '/api/auth/activate-ra',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
  setInMemorySessionToken(data.token);
  return data;
}

export async function loginWithRaOrRg(payload: {
  institutionIdOrRg: string;
  ra?: string;
  password: string;
  captchaToken: string;
  captchaAnswer: string;
}): Promise<{ token: string; session: AuthSessionUser }> {
  const data = await apiJson<{ token: string; session: AuthSessionUser }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  setInMemorySessionToken(data.token);
  return data;
}

export async function fetchWorkspaceApi<T>(): Promise<T> {
  return apiJson<T>('/api/workspace');
}

export async function saveWorkspaceApi<T>(payload: T): Promise<T> {
  return apiJson<T>('/api/workspace', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export async function fetchInstitutionalDashboard(): Promise<InstitutionalDashboardPayload> {
  return apiJson('/api/institutional/dashboard');
}

export async function searchInstitutionStudentsApi(
  query: string
): Promise<{ students: StudentSearchResult[] }> {
  const qs = new URLSearchParams({ q: query });
  return apiJson(`/api/institutional/students/search?${qs.toString()}`);
}

export async function fetchStudentRoutineApi(
  studentId: string
): Promise<StudentRoutineInspectionPayload> {
  return apiJson(`/api/institutional/students/${encodeURIComponent(studentId)}/routine`);
}

export async function reviewAccessRequestApi(requestId: string, approve: boolean): Promise<{
  status: 'approved' | 'rejected';
  generatedRa: string | null;
}> {
  return apiJson(`/api/institutional/requests/${encodeURIComponent(requestId)}/review`, {
    method: 'POST',
    body: JSON.stringify({ approve }),
  });
}

export async function updateInstitutionSettingsApi(patch: {
  plan?: InstitutionalPlan;
  sizeTier?: string;
  defaultStudyFormat?: AdaptiveStudyFormat;
  welcomeMessage?: string;
}): Promise<void> {
  await apiJson('/api/institutional/settings', {
    method: 'PUT',
    body: JSON.stringify(patch),
  });
}

export async function updateMemberPreferencesApi(patch: {
  adaptiveFormat?: AdaptiveStudyFormat;
  dailyTargetMinutes?: number;
  restrictSimuladoScores?: boolean;
}): Promise<void> {
  await apiJson('/api/institutional/preferences', {
    method: 'PUT',
    body: JSON.stringify(patch),
  });
}

export async function createInstRoutineApi(input: {
  targetScope: string;
  targetLabel: string;
  title: string;
  subject: string;
  day: WeekDay;
  startTime: string;
  durationMin: number;
  notes: string;
  isTask: boolean;
}): Promise<void> {
  await apiJson('/api/institutional/routines', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function toggleInstRoutineApi(routineId: string): Promise<void> {
  await apiJson(`/api/institutional/routines/${encodeURIComponent(routineId)}/toggle`, {
    method: 'POST',
  });
}

export async function addInstQuestionsApi(
  items: Array<{
    subject: string;
    topic: string;
    difficulty: QuestionDifficulty;
    question: string;
    options: string[];
    correctIndex: number;
    explanation: string;
    generatedByJarvis: boolean;
  }>
): Promise<void> {
  await apiJson('/api/institutional/questions', {
    method: 'POST',
    body: JSON.stringify({ items }),
  });
}

export async function saveInstGradeApi(input: {
  studentId: string;
  kind: 'nota' | 'simulado';
  title: string;
  subject: string;
  score: number;
  maxScore: number;
  notes: string;
}): Promise<void> {
  await apiJson('/api/institutional/grades', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function createForumPostApi(input: {
  subject: string;
  title: string;
  body: string;
}): Promise<void> {
  await apiJson('/api/institutional/forum/posts', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function createForumReplyApi(postId: string, body: string): Promise<void> {
  await apiJson(`/api/institutional/forum/posts/${encodeURIComponent(postId)}/replies`, {
    method: 'POST',
    body: JSON.stringify({ body }),
  });
}
