import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type, ThinkingLevel } from '@google/genai';
import {
  checkRateLimit,
  clearRateLimit,
  extractSixDigits,
  generateSvgCaptcha,
  recordFailedAttempt,
  signSessionToken,
  validateStrongPassword,
  verifyCaptchaChallenge,
  verifySessionToken,
  type AuthSessionPayload,
} from './src/server/authSecurity.ts';
import {
  activateAccountPassword,
  addInstitutionalQuestions,
  authenticateByRaOrRg,
  checkRaActivationState,
  createAccessRequest,
  createInstitutionAccount,
  createInstitutionalForumPost,
  createInstitutionalForumReply,
  createInstitutionalRoutine,
  getAccessRequestStatus,
  getAccountSessionSummary,
  getInstitutionalDashboard,
  getStudentRoutineForStaff,
  getWorkspaceForAccount,
  listPublicInstitutions,
  reviewAccessRequest,
  saveInstitutionalGrade,
  saveWorkspaceForAccount,
  searchInstitutionStudents,
  toggleInstitutionalRoutineCompletion,
  updateInstitutionSettings,
  updateMemberStudyPreferences,
  type AdaptiveFormat,
  type InstPlan,
} from './src/server/dbEngine.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const MODEL_NAME = 'gemini-4-hydrogen';

interface AuthenticatedRequest extends express.Request {
  authSession?: AuthSessionPayload;
}

function getClientIp(req: express.Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim();
  }
  return req.socket.remoteAddress || 'unknown';
}

function requireAuth(
  req: AuthenticatedRequest,
  res: express.Response,
  next: express.NextFunction
) {
  const header = req.headers.authorization;
  const token =
    typeof header === 'string' && header.startsWith('Bearer ')
      ? header.slice(7).trim()
      : undefined;
  const session = verifySessionToken(token);
  if (!session) {
    return res.status(401).json({ error: 'Sessão expirada ou não autenticada. Entre com seu RA ou RG.' });
  }
  req.authSession = session;
  return next();
}

function getAiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY não configurada. Verifique o painel Settings > Secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function handleJarvisError(err: unknown, res: express.Response) {
  const message = err instanceof Error ? err.message : 'Erro desconhecido ao consultar o JARVIS.';
  console.error('JARVIS Gemini API error:', err);

  if (
    message.includes('API_KEY_INVALID') ||
    message.includes('PERMISSION_DENIED') ||
    message.includes('não configurada')
  ) {
    return res.status(400).json({
      error: 'Chave da API Gemini ausente ou inválida. Verifique a configuração em Settings > Secrets.',
    });
  }
  if (message.includes('RESOURCE_EXHAUSTED') || message.includes('429')) {
    return res.status(429).json({
      error: 'Limite de cota da API atingido no momento. Tente novamente em instantes.',
    });
  }
  return res.status(500).json({ error: message });
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });
  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // =========================================================================
  // AUTHENTICATION, CAPTCHA, RG INSTITUCIONAL & 6-DIGIT RA WORKFLOW
  // =========================================================================

  app.get('/api/auth/captcha', (_req, res) => {
    res.json(generateSvgCaptcha());
  });

  app.get('/api/institutions/directory', (_req, res) => {
    res.json({ institutions: listPublicInstitutions() });
  });

  app.post('/api/auth/institution/create', (req, res) => {
    try {
      const {
        institutionName,
        sizeTier,
        plan,
        defaultStudyFormat,
        dailyTargetMinutes,
        welcomeMessage,
        creatorPosition,
        creatorName,
        password,
        confirmPassword,
        captchaToken,
        captchaAnswer,
      } = req.body as Record<string, unknown>;

      if (!verifyCaptchaChallenge(captchaToken, captchaAnswer)) {
        return res
          .status(400)
          .json({ error: 'Verificação CAPTCHA incorreta ou expirada. Atualize o código e tente novamente.' });
      }

      if (typeof institutionName !== 'string' || institutionName.trim().length < 2) {
        return res.status(400).json({ error: 'Informe o nome completo da instituição.' });
      }
      if (typeof creatorName !== 'string' || creatorName.trim().length < 2) {
        return res.status(400).json({ error: 'Informe seu nome completo.' });
      }

      const pwdError = validateStrongPassword(password, confirmPassword);
      if (pwdError) {
        return res.status(400).json({ error: pwdError });
      }

      const validPlan: InstPlan =
        plan === 'Starter' || plan === 'Campus Full' ? plan : 'Turma Pro';
      const validFormat: AdaptiveFormat =
        defaultStudyFormat === 'Flashcards & Revisão' ||
        defaultStudyFormat === 'Resumos & Mapas' ||
        defaultStudyFormat === 'Blocos Pomodoro'
          ? defaultStudyFormat
          : 'Simulados Ativos';

      const created = createInstitutionAccount({
        institutionName,
        sizeTier: typeof sizeTier === 'string' ? sizeTier : 'Média (51–300)',
        plan: validPlan,
        defaultStudyFormat: validFormat,
        dailyTargetMinutes: Number(dailyTargetMinutes) || 180,
        welcomeMessage: typeof welcomeMessage === 'string' ? welcomeMessage : '',
        creatorPosition: typeof creatorPosition === 'string' ? creatorPosition : 'Diretor / Coordenador',
        creatorName,
        password: String(password),
      });

      const token = signSessionToken({
        accountId: created.accountId,
        institutionId: created.institutionId,
        ra: created.ra,
        rg: created.rg,
        role: created.role,
      });

      return res.status(201).json({
        token,
        credentials: {
          rg: created.rg,
          ra: created.ra,
        },
        session: getAccountSessionSummary(created.accountId),
      });
    } catch (err) {
      return res.status(400).json({
        error: err instanceof Error ? err.message : 'Erro ao criar instituição.',
      });
    }
  });

  app.post('/api/auth/request-access', (req, res) => {
    try {
      const { institutionId, role, name, detail, captchaToken, captchaAnswer } = req.body as Record<
        string,
        unknown
      >;

      if (!verifyCaptchaChallenge(captchaToken, captchaAnswer)) {
        return res
          .status(400)
          .json({ error: 'CAPTCHA incorreto ou expirado. Atualize e tente novamente.' });
      }
      if (typeof institutionId !== 'string' || !institutionId.trim()) {
        return res.status(400).json({ error: 'Selecione uma instituição válida.' });
      }
      if (role !== 'student' && role !== 'professor') {
        return res.status(400).json({ error: 'Tipo de acesso inválido.' });
      }
      if (typeof name !== 'string' || name.trim().length < 2) {
        return res.status(400).json({ error: 'Informe seu nome completo.' });
      }

      const created = createAccessRequest({
        institutionId: institutionId.trim(),
        role,
        name: name.trim(),
        detail: typeof detail === 'string' ? detail : '',
      });

      return res.status(201).json(created);
    } catch (err) {
      return res.status(400).json({
        error: err instanceof Error ? err.message : 'Não foi possível enviar a solicitação.',
      });
    }
  });

  app.get('/api/auth/request-status/:requestId', (req, res) => {
    const info = getAccessRequestStatus(req.params.requestId);
    if (!info) {
      return res.status(404).json({ error: 'Solicitação não encontrada.' });
    }
    return res.json(info);
  });

  app.post('/api/auth/ra-status', (req, res) => {
    const { institutionIdOrRg, ra } = req.body as Record<string, unknown>;
    const cleanRa = extractSixDigits(ra);
    if (typeof institutionIdOrRg !== 'string' || !institutionIdOrRg.trim() || cleanRa.length !== 6) {
      return res.status(400).json({ error: 'Informe a instituição (ou RG) e os 6 dígitos do seu RA.' });
    }
    return res.json(checkRaActivationState(institutionIdOrRg, cleanRa));
  });

  app.post('/api/auth/activate-ra', (req, res) => {
    try {
      const { institutionIdOrRg, ra, password, confirmPassword, captchaToken, captchaAnswer } =
        req.body as Record<string, unknown>;

      if (!verifyCaptchaChallenge(captchaToken, captchaAnswer)) {
        return res
          .status(400)
          .json({ error: 'CAPTCHA incorreto ou expirado. Tente novamente.' });
      }

      const cleanRa = extractSixDigits(ra);
      if (typeof institutionIdOrRg !== 'string' || !institutionIdOrRg.trim() || cleanRa.length !== 6) {
        return res.status(400).json({ error: 'Informe a instituição (ou RG) e seu RA de 6 dígitos.' });
      }

      const pwdErr = validateStrongPassword(password, confirmPassword);
      if (pwdErr) {
        return res.status(400).json({ error: pwdErr });
      }

      const activated = activateAccountPassword({
        institutionIdOrRg,
        ra: cleanRa,
        password: String(password),
      });

      const token = signSessionToken({
        accountId: activated.accountId,
        institutionId: activated.institutionId,
        ra: activated.ra,
        rg: activated.rg,
        role: activated.role,
      });

      return res.json({
        token,
        session: getAccountSessionSummary(activated.accountId),
      });
    } catch (err) {
      return res.status(400).json({
        error: err instanceof Error ? err.message : 'Erro ao definir senha do RA.',
      });
    }
  });

  app.post('/api/auth/login', (req, res) => {
    const ip = getClientIp(req);
    const { institutionIdOrRg, ra, password, captchaToken, captchaAnswer } = req.body as Record<
      string,
      unknown
    >;

    const cleanRa = extractSixDigits(ra);
    const instKey = typeof institutionIdOrRg === 'string' ? institutionIdOrRg.trim() : '';
    const rateKey = `${ip}:${instKey}:${cleanRa || 'rg'}`;

    const limitCheck = checkRateLimit(rateKey);
    if (!limitCheck.allowed) {
      return res.status(429).json({
        error: `Muitas tentativas inválidas. Por segurança, aguarde ${limitCheck.retryAfterSec}s antes de tentar novamente.`,
      });
    }

    if (!verifyCaptchaChallenge(captchaToken, captchaAnswer)) {
      recordFailedAttempt(rateKey);
      return res
        .status(400)
        .json({ error: 'CAPTCHA inválido ou expirado. Preencha o novo código.' });
    }

    if (!instKey || typeof password !== 'string' || !password) {
      recordFailedAttempt(rateKey);
      return res.status(400).json({ error: 'Informe instituição/RG, RA e senha.' });
    }

    const authenticated = authenticateByRaOrRg({
      institutionIdOrRg: instKey,
      ra: cleanRa,
      password,
    });

    if (!authenticated) {
      recordFailedAttempt(rateKey);
      return res
        .status(401)
        .json({ error: 'Credenciais inválidas ou RA ainda não ativado.' });
    }

    clearRateLimit(rateKey);
    const token = signSessionToken({
      accountId: authenticated.accountId,
      institutionId: authenticated.institutionId,
      ra: authenticated.ra,
      rg: authenticated.rg,
      role: authenticated.role,
    });

    return res.json({
      token,
      session: getAccountSessionSummary(authenticated.accountId),
    });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    const summary = getAccountSessionSummary(req.authSession!.accountId);
    if (!summary) {
      return res.status(404).json({ error: 'Conta não encontrada.' });
    }
    return res.json({ session: summary });
  });

  // =========================================================================
  // PERSONAL WORKSPACE (ISOLATED PER ACCOUNT, ZEROED BY DEFAULT)
  // =========================================================================

  app.get('/api/workspace', requireAuth, (req: AuthenticatedRequest, res) => {
    const data = getWorkspaceForAccount(req.authSession!.accountId);
    if (!data) {
      return res.status(404).json({ error: 'Espaço de trabalho não encontrado.' });
    }
    return res.json(data);
  });

  app.put('/api/workspace', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const updated = saveWorkspaceForAccount(req.authSession!.accountId, req.body ?? {});
      return res.json(updated);
    } catch (err) {
      return res.status(400).json({
        error: err instanceof Error ? err.message : 'Erro ao salvar espaço de trabalho.',
      });
    }
  });

  // =========================================================================
  // REAL OPERATIONAL INSTITUTIONAL PORTAL
  // =========================================================================

  app.get('/api/institutional/dashboard', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const data = getInstitutionalDashboard(
        req.authSession!.institutionId,
        req.authSession!.accountId,
        req.authSession!.role
      );
      return res.json(data);
    } catch (err) {
      return res.status(400).json({
        error: err instanceof Error ? err.message : 'Erro ao carregar dados institucionais.',
      });
    }
  });

  app.get('/api/institutional/students/search', requireAuth, (req: AuthenticatedRequest, res) => {
    if (req.authSession!.role === 'student') {
      return res.status(403).json({
        error: 'Apenas coordenadores e professores podem consultar rotinas de alunos.',
      });
    }
    try {
      const q = typeof req.query.q === 'string' ? req.query.q : '';
      const students = searchInstitutionStudents(req.authSession!.institutionId, q);
      return res.json({ students });
    } catch (err) {
      return res.status(400).json({
        error: err instanceof Error ? err.message : 'Erro ao buscar alunos.',
      });
    }
  });

  app.get(
    '/api/institutional/students/:studentId/routine',
    requireAuth,
    (req: AuthenticatedRequest, res) => {
      if (req.authSession!.role === 'student') {
        return res.status(403).json({
          error: 'Cada aluno só pode visualizar e editar a própria rotina.',
        });
      }
      const studentId =
        typeof req.params.studentId === 'string' ? req.params.studentId.trim() : '';
      if (!studentId) {
        return res.status(400).json({ error: 'Identificador do aluno inválido.' });
      }
      try {
        const data = getStudentRoutineForStaff(req.authSession!.institutionId, studentId);
        return res.json(data);
      } catch (err) {
        return res.status(404).json({
          error: err instanceof Error ? err.message : 'Rotina do aluno não localizada.',
        });
      }
    }
  );

  app.post(
    '/api/institutional/requests/:requestId/review',
    requireAuth,
    (req: AuthenticatedRequest, res) => {
      if (req.authSession!.role !== 'institution_admin') {
        return res
          .status(403)
          .json({ error: 'Apenas a administração da instituição pode aprovar ou recusar RAs.' });
      }
      try {
        const approve = Boolean((req.body as { approve?: boolean })?.approve);
        const result = reviewAccessRequest({
          requestId: req.params.requestId,
          institutionId: req.authSession!.institutionId,
          approve,
        });
        return res.json(result);
      } catch (err) {
        return res.status(400).json({
          error: err instanceof Error ? err.message : 'Erro ao analisar solicitação.',
        });
      }
    }
  );

  app.put('/api/institutional/settings', requireAuth, (req: AuthenticatedRequest, res) => {
    if (req.authSession!.role !== 'institution_admin') {
      return res.status(403).json({ error: 'Apenas a administração altera configurações da instituição.' });
    }
    try {
      updateInstitutionSettings(req.authSession!.institutionId, req.body ?? {});
      return res.json({ ok: true });
    } catch (err) {
      return res.status(400).json({
        error: err instanceof Error ? err.message : 'Erro ao atualizar instituição.',
      });
    }
  });

  app.put('/api/institutional/preferences', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      updateMemberStudyPreferences(req.authSession!.accountId, req.body ?? {});
      return res.json({ ok: true });
    } catch (err) {
      return res.status(400).json({
        error: err instanceof Error ? err.message : 'Erro ao salvar preferências.',
      });
    }
  });

  app.post('/api/institutional/routines', requireAuth, (req: AuthenticatedRequest, res) => {
    if (req.authSession!.role === 'student') {
      return res.status(403).json({ error: 'Apenas coordenação ou professores propõem rotinas.' });
    }
    try {
      const summary = getAccountSessionSummary(req.authSession!.accountId);
      const { targetScope, targetLabel, title, subject, day, startTime, durationMin, notes, isTask } =
        req.body as Record<string, unknown>;
      if (typeof title !== 'string' || !title.trim()) {
        return res.status(400).json({ error: 'Informe um título para o bloco ou tarefa.' });
      }
      const id = createInstitutionalRoutine({
        institutionId: req.authSession!.institutionId,
        authorId: req.authSession!.accountId,
        authorName: summary?.name || 'Docente',
        targetScope: typeof targetScope === 'string' ? targetScope : 'all',
        targetLabel: typeof targetLabel === 'string' ? targetLabel : 'Toda a turma',
        title,
        subject: typeof subject === 'string' ? subject : 'Geral',
        day: typeof day === 'string' ? day : 'Segunda',
        startTime: typeof startTime === 'string' ? startTime : '09:00',
        durationMin: Number(durationMin) || 50,
        notes: typeof notes === 'string' ? notes : '',
        isTask: Boolean(isTask),
      });
      return res.status(201).json({ id });
    } catch (err) {
      return res.status(400).json({
        error: err instanceof Error ? err.message : 'Erro ao criar rotina institucional.',
      });
    }
  });

  app.post(
    '/api/institutional/routines/:routineId/toggle',
    requireAuth,
    (req: AuthenticatedRequest, res) => {
      try {
        toggleInstitutionalRoutineCompletion(
          req.authSession!.institutionId,
          req.params.routineId,
          req.authSession!.accountId
        );
        return res.json({ ok: true });
      } catch (err) {
        return res.status(400).json({
          error: err instanceof Error ? err.message : 'Erro ao atualizar conclusão.',
        });
      }
    }
  );

  app.post('/api/institutional/questions', requireAuth, (req: AuthenticatedRequest, res) => {
    if (req.authSession!.role === 'student') {
      return res.status(403).json({ error: 'Apenas professores ou coordenação adicionam questões.' });
    }
    try {
      const summary = getAccountSessionSummary(req.authSession!.accountId);
      const items = Array.isArray((req.body as { items?: unknown[] })?.items)
        ? ((req.body as { items: unknown[] }).items as Array<{
            subject: string;
            topic: string;
            difficulty: string;
            question: string;
            options: string[];
            correctIndex: number;
            explanation: string;
            generatedByJarvis: boolean;
          }>)
        : [];
      if (items.length === 0) {
        return res.status(400).json({ error: 'Nenhuma questão enviada.' });
      }
      addInstitutionalQuestions({
        institutionId: req.authSession!.institutionId,
        authorId: req.authSession!.accountId,
        authorName: summary?.name || 'Docente',
        items,
      });
      return res.status(201).json({ ok: true });
    } catch (err) {
      return res.status(400).json({
        error: err instanceof Error ? err.message : 'Erro ao salvar questões.',
      });
    }
  });

  app.post('/api/institutional/grades', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const summary = getAccountSessionSummary(req.authSession!.accountId);
      const { studentId, kind, title, subject, score, maxScore, notes } = req.body as Record<
        string,
        unknown
      >;
      const isStaff = req.authSession!.role !== 'student';
      const resolvedKind = kind === 'simulado' ? 'simulado' : 'nota';
      const targetStudentId =
        isStaff && typeof studentId === 'string' && studentId
          ? studentId
          : req.authSession!.accountId;

      if (!isStaff && (resolvedKind !== 'simulado' || targetStudentId !== req.authSession!.accountId)) {
        return res
          .status(403)
          .json({ error: 'Alunos podem registrar apenas seus próprios simulados.' });
      }

      saveInstitutionalGrade({
        institutionId: req.authSession!.institutionId,
        studentId: targetStudentId,
        authorId: req.authSession!.accountId,
        authorName: summary?.name || 'Usuário',
        kind: resolvedKind,
        title: typeof title === 'string' ? title : 'Avaliação',
        subject: typeof subject === 'string' ? subject : 'Geral',
        score: Number(score) || 0,
        maxScore: Number(maxScore) || 10,
        notes: typeof notes === 'string' ? notes : '',
      });
      return res.status(201).json({ ok: true });
    } catch (err) {
      return res.status(400).json({
        error: err instanceof Error ? err.message : 'Erro ao salvar nota.',
      });
    }
  });

  app.post('/api/institutional/forum/posts', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const summary = getAccountSessionSummary(req.authSession!.accountId);
      const { subject, title, body } = req.body as Record<string, unknown>;
      if (typeof title !== 'string' || !title.trim() || typeof body !== 'string' || !body.trim()) {
        return res.status(400).json({ error: 'Preencha título e mensagem do tópico.' });
      }
      const id = createInstitutionalForumPost({
        institutionId: req.authSession!.institutionId,
        authorId: req.authSession!.accountId,
        authorName: summary?.name || 'Membro',
        authorRole: req.authSession!.role,
        subject: typeof subject === 'string' ? subject : 'Geral',
        title,
        body,
      });
      return res.status(201).json({ id });
    } catch (err) {
      return res.status(400).json({
        error: err instanceof Error ? err.message : 'Erro ao publicar tópico.',
      });
    }
  });

  app.post(
    '/api/institutional/forum/posts/:postId/replies',
    requireAuth,
    (req: AuthenticatedRequest, res) => {
      try {
        const summary = getAccountSessionSummary(req.authSession!.accountId);
        const body = (req.body as { body?: string })?.body;
        if (typeof body !== 'string' || !body.trim()) {
          return res.status(400).json({ error: 'Digite uma resposta antes de enviar.' });
        }
        const id = createInstitutionalForumReply({
          institutionId: req.authSession!.institutionId,
          postId: req.params.postId,
          authorId: req.authSession!.accountId,
          authorName: summary?.name || 'Membro',
          authorRole: req.authSession!.role,
          body,
        });
        return res.status(201).json({ id });
      } catch (err) {
        return res.status(400).json({
          error: err instanceof Error ? err.message : 'Erro ao enviar resposta.',
        });
      }
    }
  );

  // 1. JARVIS Study Studio (with NotebookLM active Sources grounding)
  app.post('/api/jarvis/study', async (req, res) => {
    try {
      const { mode, topic, prompt, context, history, sources } = req.body as {
        mode: 'explain' | 'flashcards' | 'quiz' | 'summary' | 'chat';
        topic?: string;
        prompt: string;
        context?: string;
        history?: Array<{ role: 'user' | 'model'; text: string }>;
        sources?: Array<{ title: string; type: string; extractedContent: string }>;
      };

      if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
        return res.status(400).json({ error: 'Informe um tema ou dúvida para o JARVIS.' });
      }

      const ai = getAiClient();
      const sourcesBlock =
        Array.isArray(sources) && sources.length > 0
          ? `\n\nFONTES ATIVAS DO ALUNO (NotebookLM - baseie sua resposta prioritariamente nestas fontes e cite [Fonte: Título] quando usá-las):\n${sources
              .slice(0, 8)
              .map(
                (s, i) =>
                  `--- Fonte ${i + 1}: ${s.title} (${s.type}) ---\n${s.extractedContent.slice(0, 6000)}`
              )
              .join('\n\n')}`
          : '';

      if (mode === 'flashcards') {
        const response = await ai.models.generateContent({
          model: MODEL_NAME,
          contents: `Crie 5 flashcards de estudo de alta qualidade em português sobre: "${topic || prompt}". Detalhes: ${prompt}. ${context ? `Rotina do aluno: ${context}` : ''}${sourcesBlock}`,
          config: {
            systemInstruction:
              'Você é o JARVIS, mentor de aprendizagem ativa do DEEP DEEP DEEP. Gere flashcards objetivos e claros em português brasileiro, priorizando o conteúdo das fontes ativas quando fornecidas.',
            responseMimeType: 'application/json',
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseSchema: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  front: { type: Type.STRING, description: 'Pergunta ou conceito na frente do cartão.' },
                  back: { type: Type.STRING, description: 'Resposta clara e direta no verso.' },
                  hint: { type: Type.STRING, description: 'Dica curta ou referência da fonte.' },
                },
                required: ['front', 'back', 'hint'],
              },
            },
          },
        });
        const cards = JSON.parse((response.text ?? '[]').trim());
        return res.json({ mode, cards });
      }

      if (mode === 'quiz') {
        const response = await ai.models.generateContent({
          model: MODEL_NAME,
          contents: `Gere 4 questões de múltipla escolha em português sobre: "${topic || prompt}". Detalhes: ${prompt}. ${context ? `Contexto: ${context}` : ''}${sourcesBlock}`,
          config: {
            systemInstruction:
              'Você é o JARVIS, elaborador de simulados do DEEP DEEP DEEP. Crie perguntas com 4 alternativas, exatamente uma correta, e explicação didática curta citando a fonte quando aplicável.',
            responseMimeType: 'application/json',
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseSchema: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  question: { type: Type.STRING },
                  options: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                  },
                  correctIndex: { type: Type.INTEGER },
                  explanation: { type: Type.STRING },
                },
                required: ['question', 'options', 'correctIndex', 'explanation'],
              },
            },
          },
        });
        const questions = JSON.parse((response.text ?? '[]').trim());
        return res.json({ mode, questions });
      }

      if (mode === 'chat') {
        const systemInstruction = `Você é o JARVIS do aplicativo DEEP DEEP DEEP, um assistente de estudos inteligente, preciso e organizado em português brasileiro. Quando fontes do aluno estiverem ativas, baseie suas respostas nelas e cite [Fonte: Nome]. ${context ? `Rotina atual: ${context}.` : ''}${sourcesBlock}`;

        const contents = [
          ...(Array.isArray(history)
            ? history.slice(-10).map((m) => ({
                role: m.role === 'model' ? 'model' : 'user',
                parts: [{ text: m.text }],
              }))
            : []),
          { role: 'user', parts: [{ text: prompt }] },
        ];

        const response = await ai.models.generateContent({
          model: MODEL_NAME,
          contents,
          config: {
            systemInstruction,
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          },
        });
        return res.json({ mode, text: response.text ?? '' });
      }

      const modeInstruction =
        mode === 'summary'
          ? 'Crie um resumo estruturado em tópicos com: 1) Ideia Central, 2) Pontos-Chave das Fontes, 3) Exemplos Práticos e 4) Checklist de Revisão.'
          : 'Explique de forma clara, serena e progressiva, com exemplos concretos e um mini exercício de fixação ao final.';

      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: `Tema: ${topic || 'Estudo Geral'}\nPedido: ${prompt}\n${context ? `Contexto: ${context}` : ''}${sourcesBlock}`,
        config: {
          systemInstruction: `Você é o JARVIS do DEEP DEEP DEEP. ${modeInstruction}`,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });

      return res.json({ mode, text: response.text ?? '' });
    } catch (err) {
      return handleJarvisError(err, res);
    }
  });

  // 2. JARVIS NotebookLM Source Ingestion (PDF, Image/Photo, or Text)
  app.post('/api/jarvis/ingest-source', async (req, res) => {
    try {
      const { title, type, mimeType, base64Data, rawText } = req.body as {
        title: string;
        type: 'pdf' | 'image' | 'text';
        mimeType?: string;
        base64Data?: string;
        rawText?: string;
      };

      const ai = getAiClient();

      if (type === 'text') {
        if (!rawText || !rawText.trim()) {
          return res.status(400).json({ error: 'Cole algum texto para adicionar como fonte.' });
        }
        const response = await ai.models.generateContent({
          model: MODEL_NAME,
          contents: `Resuma em 2 frases diretas em português o conteúdo desta fonte de estudo chamada "${title}":\n\n${rawText.slice(0, 8000)}`,
          config: {
            responseMimeType: 'application/json',
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                summary: { type: Type.STRING },
              },
              required: ['summary'],
            },
          },
        });
        const parsed = JSON.parse((response.text ?? '{}').trim());
        return res.json({
          summary: String(parsed.summary || rawText.slice(0, 140)),
          extractedContent: rawText.slice(0, 18000),
        });
      }

      if (!base64Data || !mimeType) {
        return res.status(400).json({ error: 'Envie um arquivo PDF ou imagem válido.' });
      }

      const filePart = {
        inlineData: {
          mimeType,
          data: base64Data,
        },
      };
      const textPart = {
        text: `Analise esta fonte de estudo (${type === 'pdf' ? 'documento PDF' : 'foto/imagem de material de aula'}) intitulada "${title}". Extraia fielmente todo o texto, fórmulas, definições, tópicos e informações relevantes em português para servir como fonte de consulta no JARVIS, além de gerar um resumo objetivo de 2 frases.`,
      };

      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: { parts: [filePart, textPart] },
        config: {
          responseMimeType: 'application/json',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              summary: { type: Type.STRING, description: 'Resumo curto de até 2 frases.' },
              extractedContent: {
                type: Type.STRING,
                description: 'Texto estruturado completo, conceitos e fórmulas extraídas da fonte.',
              },
            },
            required: ['summary', 'extractedContent'],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      return res.json({
        summary: String(parsed.summary || 'Fonte analisada pelo JARVIS.'),
        extractedContent: String(parsed.extractedContent || ''),
      });
    } catch (err) {
      return handleJarvisError(err, res);
    }
  });

  // 3. JARVIS Multimodal Grading Criteria -> Live Google-Sheets-Formula Table
  app.post('/api/jarvis/extract-grading', async (req, res) => {
    try {
      const { mimeType, base64Data, notes } = req.body as {
        mimeType?: string;
        base64Data?: string;
        notes?: string;
      };

      if (!base64Data && !notes?.trim()) {
        return res.status(400).json({ error: 'Envie uma foto ou PDF do critério de avaliação do professor.' });
      }

      const ai = getAiClient();
      const parts: Array<Record<string, unknown>> = [];
      if (base64Data && mimeType) {
        parts.push({
          inlineData: {
            mimeType,
            data: base64Data,
          },
        });
      }
      parts.push({
        text: `Analise este documento/foto com a forma de avaliação do professor${notes ? ` (Observação do aluno: ${notes})` : ''}.
Identifique todas as avaliações (provas, trabalhos, listas, seminários), seus pesos ou pontuações, e a regra exata de média final/parcial.
Monte uma planilha compatível com Google Sheets com:
1) Coluna A: "Disciplina / Cenário" (inclua 3 cenários ou linhas editáveis: Ex. "Minhas Notas Atuais", "Simulação Meta", "Simulação Mínima" ou as disciplinas identificadas).
2) Colunas numéricas para cada avaliação encontrada (ex: "P1 (30%)", "P2 (40%)", "Trabalho (30%)") preenchidas com valores de exemplo editáveis ou 0.
3) Uma coluna "Média Parcial" do tipo "formula" usando a fórmula exata do professor em sintaxe Google Sheets (ex: =ROUND(B1*0.3+C1*0.4+D1*0.3, 2) onde linha 1 é a primeira linha de dados!).
4) Uma coluna "Situação" do tipo "formula" usando =IF(...) para indicar aprovação/exame conforme a nota mínima encontrada (padrão 7.0 ou 5.0/6.0 se especificado no documento).`,
      });

      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: { parts },
        config: {
          systemInstruction:
            'Você é o JARVIS, especialista em planos de ensino e planilhas Google Sheets. Retorne um JSON estruturado com título, descrição, resumo da regra de avaliação (gradingSummary), colunas (name, type: "text"|"number"|"formula"|"status") e linhas onde as fórmulas usam sintaxe inglesa padrão do Google Sheets (=SUM, =AVERAGE, =IF, =ROUND) com referências 1-based onde a linha 1 é a primeira linha de dados.',
          responseMimeType: 'application/json',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              description: { type: Type.STRING },
              gradingSummary: { type: Type.STRING },
              columns: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    name: { type: Type.STRING },
                    type: { type: Type.STRING },
                  },
                  required: ['name', 'type'],
                },
              },
              rows: {
                type: Type.ARRAY,
                items: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
              },
            },
            required: ['title', 'description', 'gradingSummary', 'columns', 'rows'],
          },
        },
      });

      const sheet = JSON.parse((response.text ?? '{}').trim());
      return res.json(sheet);
    } catch (err) {
      return handleJarvisError(err, res);
    }
  });

  // 4. JARVIS Healthy Routine Optimizer (with Locations & Travel Modes)
  app.post('/api/jarvis/routine', async (req, res) => {
    try {
      const { goal, subjects, hoursPerDay, preferredPeriod, locations } = req.body as {
        goal: string;
        subjects: string;
        hoursPerDay?: string;
        preferredPeriod?: string;
        locations?: string;
      };

      if (!goal || !goal.trim()) {
        return res.status(400).json({ error: 'Descreva seu objetivo para o JARVIS otimizar a rotina.' });
      }

      const ai = getAiClient();
      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: `Monte uma rotina semanal SAUDÁVEL, limpa e equilibrada para o objetivo: "${goal}". Matérias/atividades: "${subjects || 'Estudos gerais'}". Carga diária: ${hoursPerDay || '3 horas'}. Período: ${preferredPeriod || 'Flexível'}. ${locations ? `Locais frequentados: ${locations}.` : ''} Inclua intervalos saudáveis para descanso, hidratação/refeições e evite maratonas cansativas. Gere entre 6 e 10 blocos distribuídos na semana.`,
        config: {
          systemInstruction:
            'Você é o JARVIS do DEEP DEEP DEEP, especialista em produtividade saudável. Crie blocos realistas com intervalos entre turnos, dias exatos ("Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado", "Domingo"), cor ("cobalt", "coral", "pink", "violet", "lime" ou "navy"), local sugerido e modo de deslocamento ("driving" ou "walking").',
          responseMimeType: 'application/json',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              summary: { type: Type.STRING },
              blocks: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    day: { type: Type.STRING },
                    startTime: { type: Type.STRING },
                    durationMin: { type: Type.INTEGER },
                    subject: { type: Type.STRING },
                    title: { type: Type.STRING },
                    notes: { type: Type.STRING },
                    accent: { type: Type.STRING, description: 'cobalt, coral, pink, violet, lime ou navy' },
                    locationName: { type: Type.STRING },
                    locationAddress: { type: Type.STRING },
                    travelMode: { type: Type.STRING, description: 'driving ou walking' },
                  },
                  required: [
                    'day',
                    'startTime',
                    'durationMin',
                    'subject',
                    'title',
                    'notes',
                    'accent',
                    'locationName',
                    'locationAddress',
                    'travelMode',
                  ],
                },
              },
            },
            required: ['summary', 'blocks'],
          },
        },
      });

      const data = JSON.parse((response.text ?? '{}').trim());
      return res.json(data);
    } catch (err) {
      return handleJarvisError(err, res);
    }
  });

  // 5. JARVIS Google Maps Grounding for Real Commute Distances & Driving/Walking Times
  app.post('/api/jarvis/commute', async (req, res) => {
    try {
      const { origin, stops, latLng } = req.body as {
        origin: string;
        stops: Array<{ title: string; startTime: string; locationAddress: string }>;
        latLng?: { latitude: number; longitude: number };
      };

      if (!Array.isArray(stops) || stops.length === 0) {
        return res.status(400).json({ error: 'Adicione endereços aos blocos da rotina para calcular rotas.' });
      }

      const ai = getAiClient();
      const itineraryText = stops
        .map((s, i) => `${i + 1}. ${s.startTime} — ${s.title} em: ${s.locationAddress}`)
        .join('\n');

      const config: Record<string, unknown> = {
        tools: [{ googleMaps: {} }],
      };
      if (latLng && typeof latLng.latitude === 'number' && typeof latLng.longitude === 'number') {
        config.toolConfig = {
          retrievalConfig: {
            latLng: {
              latitude: latLng.latitude,
              longitude: latLng.longitude,
            },
          },
        };
      }

      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: `Você é o JARVIS analisando deslocamentos no Google Maps para uma rotina saudável.
Ponto de partida: ${origin || 'Campus Universitário / Casa'}
Paradas do dia:
${itineraryText}

Para cada trecho consecutivo, informe em português:
- Distância aproximada (km ou metros)
- Tempo estimado **de carro** e **a pé**
- Recomendação prática do JARVIS sobre qual modo escolher e quantos minutos sair antes para manter a rotina calma e sem atrasos.`,
        config,
      });

      const rawChunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
      const mapLinks = rawChunks
        .map((c) => (c as unknown as { maps?: { uri?: string; title?: string } }).maps)
        .filter((m): m is { uri: string; title?: string } => Boolean(m?.uri));

      return res.json({
        analysis: response.text ?? '',
        mapLinks,
      });
    } catch (err) {
      return handleJarvisError(err, res);
    }
  });

  // 6. JARVIS Spreadsheet Generator
  app.post('/api/jarvis/spreadsheet', async (req, res) => {
    try {
      const { prompt, currentSheet } = req.body as {
        prompt: string;
        currentSheet?: { title: string; columns: string[]; rowCount: number };
      };

      if (!prompt || !prompt.trim()) {
        return res.status(400).json({ error: 'Descreva a planilha que você deseja criar.' });
      }

      const ai = getAiClient();
      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: `Crie uma planilha completa e prática de estudos compatível com Google Sheets para: "${prompt}". ${currentSheet ? `Contexto da planilha atual "${currentSheet.title}" (${currentSheet.columns.join(', ')}).` : ''} Inclua de 4 a 7 colunas e de 4 a 8 linhas preenchidas, usando fórmulas reais no padrão Google Sheets (=SUM(B1:B4), =AVERAGE(C1:E1), =IF(D1>=7, "Aprovado", "Revisar"), =ROUND(..., 2) onde linha 1 é a primeira linha de dados).`,
        config: {
          systemInstruction:
            'Você é o JARVIS, especialista em planilhas Google Sheets. Retorne um JSON com título, descrição, colunas (name, type: "text"|"number"|"status"|"date"|"formula") e linhas em string usando fórmulas inglesas padrão Google Sheets (=SUM, =AVERAGE, =IF, =COUNT, =ROUND).',
          responseMimeType: 'application/json',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              description: { type: Type.STRING },
              columns: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    name: { type: Type.STRING },
                    type: { type: Type.STRING },
                  },
                  required: ['name', 'type'],
                },
              },
              rows: {
                type: Type.ARRAY,
                items: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
              },
            },
            required: ['title', 'description', 'columns', 'rows'],
          },
        },
      });

      const sheet = JSON.parse((response.text ?? '{}').trim());
      return res.json(sheet);
    } catch (err) {
      return handleJarvisError(err, res);
    }
  });

  // 7. JARVIS Institutional Question Bank Generator (stateless — results saved in Firestore)
  app.post('/api/jarvis/institutional-questions', async (req, res) => {
    try {
      const { subject, topic, difficulty, count } = req.body as {
        subject?: string;
        topic?: string;
        difficulty?: 'Fácil' | 'Média' | 'Difícil';
        count?: number;
      };
      if (!subject?.trim() || !topic?.trim()) {
        return res
          .status(400)
          .json({ error: 'Informe disciplina e tópico para o JARVIS criar as questões.' });
      }
      const total = Math.max(1, Math.min(5, Number(count) || 3));
      const diff = difficulty || 'Média';

      const ai = getAiClient();
      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: `Crie ${total} questões inéditas de múltipla escolha em português brasileiro para o banco institucional.
Matéria: ${subject.trim()}
Tópico: ${topic.trim()}
Nível de dificuldade: ${diff}
Cada questão deve ter enunciado claro, exatamente 4 alternativas (options), índice da resposta correta (0 a 3) e explicação didática curta.`,
        config: {
          systemInstruction:
            'Você é o JARVIS, assistente pedagógico de professores do DEEP DEEP DEEP. Elabore questões rigorosas, bem redigidas e calibradas ao nível pedido.',
          responseMimeType: 'application/json',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseSchema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                question: { type: Type.STRING },
                options: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                correctIndex: { type: Type.INTEGER },
                explanation: { type: Type.STRING },
              },
              required: ['question', 'options', 'correctIndex', 'explanation'],
            },
          },
        },
      });

      const generated = JSON.parse((response.text ?? '[]').trim()) as Array<{
        question: string;
        options: string[];
        correctIndex: number;
        explanation: string;
      }>;

      return res.json({ questions: generated });
    } catch (err) {
      return handleJarvisError(err, res);
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`DEEP DEEP DEEP server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
