import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Check,
  Clock,
  Copy,
  GraduationCap,
  KeyRound,
  Loader2,
  Lock,
  Moon,
  RefreshCw,
  ShieldCheck,
  Sun,
  UserCheck,
} from 'lucide-react';
import { DeepLogo } from './DeepLogo';
import { CaptchaField, PasswordPairFields } from './SecurityWidgets';
import {
  activateRaPasswordAndLogin,
  checkRaStatus,
  createInstitutionAndLogin,
  fetchPublicInstitutions,
  loginWithRaOrRg,
  pollAccessRequestStatus,
  submitAccessRequest,
} from '../services/authClient';
import type {
  AdaptiveStudyFormat,
  AuthSessionUser,
  InstitutionalPlan,
  PublicInstitutionDirectoryItem,
} from '../types/institutional';

interface AuthLandingPortalProps {
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onAuthenticated: (session: AuthSessionUser) => Promise<void>;
}

type RolePath = 'choose' | 'institution' | 'professor' | 'student';
type InstTab = 'create' | 'login_rg';
type MemberTab = 'request' | 'login_ra';

const SIZE_TIERS = [
  'Pequena (até 50 alunos)',
  'Média (51 a 300 alunos)',
  'Grande (301 a 1.500 alunos)',
  'Campus / Rede (1.500+)',
];

const PLANS: InstitutionalPlan[] = ['Starter', 'Turma Pro', 'Campus Full'];
const STUDY_FORMATS: AdaptiveStudyFormat[] = [
  'Simulados Ativos',
  'Flashcards & Revisão',
  'Resumos & Mapas',
  'Blocos Pomodoro',
];

export function AuthLandingPortal({
  theme,
  onToggleTheme,
  onAuthenticated,
}: AuthLandingPortalProps) {
  const [path, setPath] = useState<RolePath>('choose');
  const [instTab, setInstTab] = useState<InstTab>('create');
  const [memberTab, setMemberTab] = useState<MemberTab>('login_ra');

  const [directory, setDirectory] = useState<PublicInstitutionDirectoryItem[]>([]);
  const [loadingDir, setLoadingDir] = useState(false);

  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [captchaRefresh, setCaptchaRefresh] = useState(0);
  const [captchaToken, setCaptchaToken] = useState('');
  const [captchaAnswer, setCaptchaAnswer] = useState('');

  // Path 1A: Create Institution
  const [instName, setInstName] = useState('');
  const [instSize, setInstSize] = useState(SIZE_TIERS[1]);
  const [instPlan, setInstPlan] = useState<InstitutionalPlan>('Turma Pro');
  const [instFormat, setInstFormat] = useState<AdaptiveStudyFormat>('Simulados Ativos');
  const [instMinutes, setInstMinutes] = useState('180');
  const [instWelcome, setInstWelcome] = useState('');
  const [creatorPosition, setCreatorPosition] = useState('Diretor / Coordenador');
  const [creatorName, setCreatorName] = useState('');
  const [createPwd, setCreatePwd] = useState('');
  const [createConfirmPwd, setCreateConfirmPwd] = useState('');
  const [createdReceipt, setCreatedReceipt] = useState<{
    rg: string;
    ra: string;
    session: AuthSessionUser;
  } | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Path 1B: Institution Login via RG
  const [rgInput, setRgInput] = useState('');
  const [rgRaOptional, setRgRaOptional] = useState('');
  const [rgPwd, setRgPwd] = useState('');

  // Path 2 & 3A: Request Access (Student or Professor)
  const [reqInstId, setReqInstId] = useState('');
  const [reqName, setReqName] = useState('');
  const [reqDetail, setReqDetail] = useState('');
  const [pendingRequest, setPendingRequest] = useState<{
    requestId: string;
    institutionId: string;
    institutionRg: string;
    institutionName: string;
    role: 'professor' | 'student';
    status: 'pending' | 'approved' | 'rejected';
    generatedRa: string | null;
  } | null>(null);

  // Path 2 & 3B: Login / First-Access Password with 6-digit RA
  const [raInstQuery, setRaInstQuery] = useState('');
  const [raDigits, setRaDigits] = useState('');
  const [raStep, setRaStep] = useState<'identify' | 'activate' | 'password'>('identify');
  const [raMatchedInfo, setRaMatchedInfo] = useState<{
    name?: string;
    institutionName?: string | null;
    institutionRg?: string | null;
  } | null>(null);
  const [raPwd, setRaPwd] = useState('');
  const [raConfirmPwd, setRaConfirmPwd] = useState('');

  const loadDirectory = useCallback(async () => {
    setLoadingDir(true);
    try {
      const list = await fetchPublicInstitutions();
      setDirectory(list);
      if (list.length > 0) {
        setReqInstId((prev) => prev || list[0].id);
        setRaInstQuery((prev) => prev || list[0].rg);
      }
    } catch {
      // Ignore directory fetch failures cleanly
    } finally {
      setLoadingDir(false);
    }
  }, []);

  useEffect(() => {
    void loadDirectory();
  }, [loadDirectory]);

  // Poll pending access request every 3s while awaiting institution approval
  useEffect(() => {
    if (!pendingRequest || pendingRequest.status !== 'pending') return;
    const id = window.setInterval(async () => {
      try {
        const res = await pollAccessRequestStatus(pendingRequest.requestId);
        if (res.status !== 'pending') {
          setPendingRequest(res);
          if (res.status === 'approved' && res.generatedRa) {
            setRaInstQuery(res.institutionRg);
            setRaDigits(res.generatedRa);
            setRaMatchedInfo({
              name: res.name,
              institutionName: res.institutionName,
              institutionRg: res.institutionRg,
            });
            setRaStep('activate');
            setCaptchaRefresh((c) => c + 1);
          }
        }
      } catch {
        // Ignore transient poll errors
      }
    }, 3000);
    return () => window.clearInterval(id);
  }, [pendingRequest]);

  const handleCaptchaChange = useCallback((t: string, a: string) => {
    setCaptchaToken(t);
    setCaptchaAnswer(a);
  }, []);

  const resetFormState = (nextPath: RolePath) => {
    setPath(nextPath);
    setErrorMsg(null);
    setPendingRequest(null);
    setCreatedReceipt(null);
    setRaStep('identify');
    setRaPwd('');
    setRaConfirmPwd('');
    setCaptchaRefresh((c) => c + 1);
    void loadDirectory();
  };

  const handleCreateInstitution = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setBusy(true);
    try {
      const res = await createInstitutionAndLogin({
        institutionName: instName,
        sizeTier: instSize,
        plan: instPlan,
        defaultStudyFormat: instFormat,
        dailyTargetMinutes: Number(instMinutes) || 180,
        welcomeMessage: instWelcome,
        creatorPosition,
        creatorName,
        password: createPwd,
        confirmPassword: createConfirmPwd,
        captchaToken,
        captchaAnswer,
      });
      setCreatedReceipt({
        rg: res.credentials.rg,
        ra: res.credentials.ra,
        session: res.session,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao criar instituição.');
      setCaptchaRefresh((c) => c + 1);
    } finally {
      setBusy(false);
    }
  };

  const handleLoginByRg = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setBusy(true);
    try {
      const res = await loginWithRaOrRg({
        institutionIdOrRg: rgInput,
        ra: rgRaOptional,
        password: rgPwd,
        captchaToken,
        captchaAnswer,
      });
      await onAuthenticated(res.session);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Credenciais inválidas.');
      setCaptchaRefresh((c) => c + 1);
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitAccessRequest = async (e: FormEvent) => {
    e.preventDefault();
    if (path !== 'professor' && path !== 'student') return;
    setErrorMsg(null);
    setBusy(true);
    try {
      const res = await submitAccessRequest({
        institutionId: reqInstId,
        role: path,
        name: reqName,
        detail: reqDetail,
        captchaToken,
        captchaAnswer,
      });
      setPendingRequest({
        ...res,
        generatedRa: null,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao enviar solicitação.');
      setCaptchaRefresh((c) => c + 1);
    } finally {
      setBusy(false);
    }
  };

  const handleIdentifyRa = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const digits = raDigits.replace(/\D+/g, '').slice(0, 6);
    if (digits.length !== 6) {
      setErrorMsg('Digite exatamente os 6 dígitos do seu RA acadêmico.');
      return;
    }
    setBusy(true);
    try {
      const res = await checkRaStatus({
        institutionIdOrRg: raInstQuery,
        ra: digits,
      });
      if (!res.found || !res.status) {
        setErrorMsg('RA não encontrado nesta instituição. Solicite aprovação ou confira os 6 dígitos.');
        return;
      }
      setRaMatchedInfo({
        name: res.name,
        institutionName: res.institutionName,
        institutionRg: res.institutionRg,
      });
      setRaStep(res.status === 'approved_pending_password' ? 'activate' : 'password');
      setCaptchaRefresh((c) => c + 1);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Falha ao consultar RA.');
    } finally {
      setBusy(false);
    }
  };

  const handleCompleteRaAuth = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setBusy(true);
    try {
      if (raStep === 'activate') {
        const res = await activateRaPasswordAndLogin({
          institutionIdOrRg: raInstQuery,
          ra: raDigits,
          password: raPwd,
          confirmPassword: raConfirmPwd,
          captchaToken,
          captchaAnswer,
        });
        await onAuthenticated(res.session);
      } else {
        const res = await loginWithRaOrRg({
          institutionIdOrRg: raInstQuery,
          ra: raDigits,
          password: raPwd,
          captchaToken,
          captchaAnswer,
        });
        await onAuthenticated(res.session);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao validar acesso.');
      setCaptchaRefresh((c) => c + 1);
    } finally {
      setBusy(false);
    }
  };

  const handleCopy = async (key: string, val: string) => {
    try {
      await navigator.clipboard.writeText(val);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <div className="min-h-screen bg-[#F5F4EC] dark:bg-[#0E091B] text-[#1B1136] dark:text-[#F6F4EC] transition-colors flex flex-col">
      {/* Clean 3-Zone Header */}
      <header className="border-b border-[#1B1136]/10 dark:border-white/10 bg-[#F5F4EC]/92 dark:bg-[#0E091B]/92 backdrop-blur-md">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-6">
          <div className="inline-flex items-center gap-3 font-display text-lg font-bold tracking-tight whitespace-nowrap shrink-0">
            <DeepLogo size={32} />
            <span>DEEP DEEP DEEP</span>
          </div>

          <div className="hidden sm:flex items-center gap-2 text-xs font-semibold text-[#4C3F6E] dark:text-[#B9B0D8]">
            <ShieldCheck className="w-4 h-4 text-[#00B894] dark:text-[#2EE8C2]" />
            <span>Acesso acadêmico por RG &amp; RA · Criptografia &amp; CAPTCHA</span>
          </div>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Modo claro' : 'Modo escuro'}
            className="p-2.5 rounded-xl bg-white dark:bg-[#18112D] border border-[#1B1136]/12 dark:border-white/12 text-[#1B1136] dark:text-[#D4F842] cursor-pointer shrink-0"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-5 sm:px-8 py-10 sm:py-14 flex flex-col justify-center">
        {/* Initial Role Chooser — First Thing Shown When Logged Out */}
        {path === 'choose' && (
          <div className="space-y-10">
            <div className="max-w-2xl space-y-3">
              <p className="text-xs font-bold uppercase tracking-wider text-[#FF5C35] dark:text-[#FF8566]">
                Acesso operacional · Sem login por e-mail
              </p>
              <h1 className="font-display text-[clamp(2.1rem,4vw,3.4rem)] font-bold leading-[1.06] [text-wrap:balance]">
                Como você quer entrar no{' '}
                <span className="text-[#047857] dark:text-[#2EE8C2]">DEEP DEEP DEEP</span>?
              </h1>
              <p className="text-sm sm:text-base text-[#4C3F6E] dark:text-[#B9B0D8] leading-relaxed">
                Cada instituição recebe seu próprio Registro Geral (RG) e gera um RA único de 6 dígitos para cada aluno ou professor, começando sua rotina, planilhas e JARVIS totalmente zerados.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {/* Option 1: Criar ou Acessar Instituição */}
              <button
                type="button"
                onClick={() => resetFormState('institution')}
                className="group text-left bg-[#1B1136] dark:bg-[#18112D] text-[#F5F4EC] rounded-[2rem] p-8 border border-[#1B1136]/15 dark:border-white/15 flex flex-col justify-between gap-8 transition-transform duration-200 hover:-translate-y-1 cursor-pointer"
              >
                <div className="space-y-4">
                  <div className="w-12 h-12 rounded-2xl bg-[#D4F842] text-[#182400] flex items-center justify-center">
                    <Building2 className="w-6 h-6" />
                  </div>
                  <div>
                    <h2 className="font-display text-2xl font-bold">Criar ou gerir Instituição</h2>
                    <p className="text-sm text-[#B9B0D8] mt-2 leading-relaxed">
                      Defina porte, plano e cargo. Gere o RG institucional e aprove pedidos gerando RAs de 6 dígitos.
                    </p>
                  </div>
                </div>
                <span className="inline-flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[#D4F842]">
                  Criar / Entrar com RG
                  <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
                </span>
              </button>

              {/* Option 2: Professor */}
              <button
                type="button"
                onClick={() => resetFormState('professor')}
                className="group text-left bg-white dark:bg-[#18112D] rounded-[2rem] p-8 border border-[#1B1136]/12 dark:border-white/12 flex flex-col justify-between gap-8 transition-transform duration-200 hover:-translate-y-1 cursor-pointer"
              >
                <div className="space-y-4">
                  <div className="w-12 h-12 rounded-2xl bg-[#FF5C35] text-white flex items-center justify-center">
                    <UserCheck className="w-6 h-6" />
                  </div>
                  <div>
                    <h2 className="font-display text-2xl font-bold">Sou Professor</h2>
                    <p className="text-sm text-[#4C3F6E] dark:text-[#B9B0D8] mt-2 leading-relaxed">
                      Solicite ingresso na instituição para receber seu RA de 6 dígitos ou entre direto com seu RA e senha.
                    </p>
                  </div>
                </div>
                <span className="inline-flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[#C23013] dark:text-[#FF8566]">
                  Acessar como Professor
                  <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
                </span>
              </button>

              {/* Option 3: Aluno */}
              <button
                type="button"
                onClick={() => resetFormState('student')}
                className="group text-left bg-white dark:bg-[#18112D] rounded-[2rem] p-8 border border-[#1B1136]/12 dark:border-white/12 flex flex-col justify-between gap-8 transition-transform duration-200 hover:-translate-y-1 cursor-pointer"
              >
                <div className="space-y-4">
                  <div className="w-12 h-12 rounded-2xl bg-[#00D4AA] text-[#06241D] flex items-center justify-center">
                    <GraduationCap className="w-6 h-6" />
                  </div>
                  <div>
                    <h2 className="font-display text-2xl font-bold">Sou Aluno</h2>
                    <p className="text-sm text-[#4C3F6E] dark:text-[#B9B0D8] mt-2 leading-relaxed">
                      Escolha sua instituição, aguarde aprovação do seu RA único de 6 dígitos, crie sua senha e comece do zero.
                    </p>
                  </div>
                </div>
                <span className="inline-flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[#047857] dark:text-[#2EE8C2]">
                  Acessar como Aluno
                  <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
                </span>
              </button>
            </div>
          </div>
        )}

        {/* Path 1: Institution Creation & RG Login */}
        {path === 'institution' && (
          <div className="max-w-3xl mx-auto w-full space-y-6">
            <button
              type="button"
              onClick={() => resetFormState('choose')}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-[#4C3F6E] dark:text-[#B9B0D8] hover:text-[#1B1136] dark:hover:text-white cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              Voltar às opções iniciais
            </button>

            {createdReceipt ? (
              <div className="bg-white dark:bg-[#18112D] rounded-[2rem] border border-[#00D4AA]/40 p-8 space-y-6">
                <div className="space-y-2">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-[#047857] dark:text-[#2EE8C2]">
                    Instituição ativada com segurança
                  </span>
                  <h2 className="font-display text-2xl sm:text-3xl font-bold">
                    Guarde seu RG Institucional e seu RA
                  </h2>
                  <p className="text-sm text-[#4C3F6E] dark:text-[#B9B0D8]">
                    Divulgue o RG para alunos e professores encontrarem sua instituição e utilizem suas senhas particulares.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="p-5 rounded-2xl bg-[#1B1136] text-[#F5F4EC] space-y-2">
                    <span className="text-[11px] font-bold uppercase text-[#D4F842]">
                      RG da Instituição
                    </span>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-3xl font-bold tracking-widest tabular-nums">
                        {createdReceipt.rg}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleCopy('rg', createdReceipt.rg)}
                        className="px-3 py-1.5 rounded-xl bg-white/10 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        {copiedKey === 'rg' ? <Check className="w-3.5 h-3.5 text-[#D4F842]" /> : <Copy className="w-3.5 h-3.5" />}
                        {copiedKey === 'rg' ? 'Copiado' : 'Copiar'}
                      </button>
                    </div>
                  </div>

                  <div className="p-5 rounded-2xl bg-[#E2FBF4] dark:bg-[#0D382E] text-[#06241D] dark:text-[#F6F4EC] space-y-2">
                    <span className="text-[11px] font-bold uppercase text-[#047857] dark:text-[#2EE8C2]">
                      Seu RA de Gestor (6 dígitos)
                    </span>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-3xl font-bold tracking-widest tabular-nums">
                        {createdReceipt.ra}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleCopy('ra', createdReceipt.ra)}
                        className="px-3 py-1.5 rounded-xl bg-black/10 dark:bg-white/10 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        {copiedKey === 'ra' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        {copiedKey === 'ra' ? 'Copiado' : 'Copiar'}
                      </button>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => void onAuthenticated(createdReceipt.session)}
                  className="w-full py-3.5 rounded-2xl bg-[#00D4AA] text-[#06241D] text-sm font-bold inline-flex items-center justify-center gap-2 hover:bg-[#2EE8C2] cursor-pointer"
                >
                  Entrar no painel completo da instituição
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <div className="bg-white dark:bg-[#18112D] rounded-[2rem] border border-[#1B1136]/12 dark:border-white/12 p-7 sm:p-9 space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#1B1136]/10 dark:border-white/10 pb-5">
                  <div>
                    <h2 className="font-display text-2xl font-bold">Portal da Instituição</h2>
                    <p className="text-xs text-[#4C3F6E] dark:text-[#B9B0D8]">
                      Crie sua instituição (gera RG exclusivo) ou acesse pelo RG já existente.
                    </p>
                  </div>
                  <div className="flex gap-1.5 p-1 rounded-xl bg-[#F5F4EC] dark:bg-[#231A40]">
                    <button
                      type="button"
                      onClick={() => {
                        setInstTab('create');
                        setErrorMsg(null);
                      }}
                      className={`px-3.5 py-2 rounded-lg text-xs font-bold cursor-pointer whitespace-nowrap ${
                        instTab === 'create'
                          ? 'bg-[#1B1136] dark:bg-[#D4F842] text-white dark:text-[#182400]'
                          : 'text-[#4C3F6E] dark:text-[#B9B0D8]'
                      }`}
                    >
                      Criar Instituição
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setInstTab('login_rg');
                        setErrorMsg(null);
                      }}
                      className={`px-3.5 py-2 rounded-lg text-xs font-bold cursor-pointer whitespace-nowrap ${
                        instTab === 'login_rg'
                          ? 'bg-[#1B1136] dark:bg-[#D4F842] text-white dark:text-[#182400]'
                          : 'text-[#4C3F6E] dark:text-[#B9B0D8]'
                      }`}
                    >
                      Entrar com RG
                    </button>
                  </div>
                </div>

                {errorMsg && (
                  <div className="p-3.5 rounded-xl bg-[#FFF0EB] dark:bg-[#3A1914] text-[#C23013] dark:text-[#FF8566] text-xs font-bold">
                    {errorMsg}
                  </div>
                )}

                {instTab === 'create' ? (
                  <form onSubmit={handleCreateInstitution} className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <label className="block space-y-1">
                        <span className="text-xs font-bold text-[#4C3F6E] dark:text-[#B9B0D8]">
                          Nome da instituição
                        </span>
                        <input
                          type="text"
                          required
                          placeholder="Ex: Colégio Horizonte / FEEC"
                          value={instName}
                          onChange={(e) => setInstName(e.target.value)}
                          className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F4EC] dark:bg-[#231A40] text-sm"
                        />
                      </label>

                      <label className="block space-y-1">
                        <span className="text-xs font-bold text-[#4C3F6E] dark:text-[#B9B0D8]">
                          Tamanho da instituição
                        </span>
                        <select
                          value={instSize}
                          onChange={(e) => setInstSize(e.target.value)}
                          className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F4EC] dark:bg-[#231A40] text-sm"
                        >
                          {SIZE_TIERS.map((s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <label className="block space-y-1">
                        <span className="text-xs font-bold text-[#4C3F6E] dark:text-[#B9B0D8]">
                          Seu nome completo
                        </span>
                        <input
                          type="text"
                          required
                          placeholder="Ex: Maria Eduarda Silva"
                          value={creatorName}
                          onChange={(e) => setCreatorName(e.target.value)}
                          className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F4EC] dark:bg-[#231A40] text-sm"
                        />
                      </label>

                      <label className="block space-y-1">
                        <span className="text-xs font-bold text-[#4C3F6E] dark:text-[#B9B0D8]">
                          Seu cargo na instituição
                        </span>
                        <input
                          type="text"
                          required
                          placeholder="Ex: Diretor, Coordenador, Reitor"
                          value={creatorPosition}
                          onChange={(e) => setCreatorPosition(e.target.value)}
                          className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F4EC] dark:bg-[#231A40] text-sm"
                        />
                      </label>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <label className="block space-y-1">
                        <span className="text-xs font-bold text-[#4C3F6E] dark:text-[#B9B0D8]">
                          Plano operacional
                        </span>
                        <select
                          value={instPlan}
                          onChange={(e) => setInstPlan(e.target.value as InstitutionalPlan)}
                          className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F4EC] dark:bg-[#231A40] text-sm"
                        >
                          {PLANS.map((p) => (
                            <option key={p} value={p}>
                              {p}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="block space-y-1">
                        <span className="text-xs font-bold text-[#4C3F6E] dark:text-[#B9B0D8]">
                          Formato de estudo padrão
                        </span>
                        <select
                          value={instFormat}
                          onChange={(e) => setInstFormat(e.target.value as AdaptiveStudyFormat)}
                          className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F4EC] dark:bg-[#231A40] text-sm"
                        >
                          {STUDY_FORMATS.map((f) => (
                            <option key={f} value={f}>
                              {f}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="block space-y-1">
                        <span className="text-xs font-bold text-[#4C3F6E] dark:text-[#B9B0D8]">
                          Meta diária (min)
                        </span>
                        <input
                          type="number"
                          min={30}
                          max={720}
                          value={instMinutes}
                          onChange={(e) => setInstMinutes(e.target.value)}
                          className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F4EC] dark:bg-[#231A40] font-mono tabular-nums text-sm"
                        />
                      </label>
                    </div>

                    <label className="block space-y-1">
                      <span className="text-xs font-bold text-[#4C3F6E] dark:text-[#B9B0D8]">
                        Boas-vindas para alunos e professores (opcional)
                      </span>
                      <input
                        type="text"
                        placeholder="Ex: Bem-vindos! Solicitem seu RA para acessar rotinas e simulados."
                        value={instWelcome}
                        onChange={(e) => setInstWelcome(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F4EC] dark:bg-[#231A40] text-sm"
                      />
                    </label>

                    <PasswordPairFields
                      password={createPwd}
                      confirmPassword={createConfirmPwd}
                      onPasswordChange={setCreatePwd}
                      onConfirmChange={setCreateConfirmPwd}
                    />

                    <CaptchaField onChange={handleCaptchaChange} refreshSignal={captchaRefresh} />

                    <button
                      type="submit"
                      disabled={busy}
                      className="w-full py-3.5 rounded-2xl bg-[#D4F842] text-[#182400] text-sm font-bold inline-flex items-center justify-center gap-2 hover:bg-[#C3EB2B] cursor-pointer disabled:opacity-50"
                    >
                      {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                      Criar Instituição e gerar RG exclusivo
                    </button>
                  </form>
                ) : (
                  <form onSubmit={handleLoginByRg} className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <label className="block space-y-1">
                        <span className="text-xs font-bold text-[#4C3F6E] dark:text-[#B9B0D8]">
                          RG da Instituição (6 dígitos)
                        </span>
                        <input
                          type="text"
                          required
                          maxLength={6}
                          placeholder="000000"
                          value={rgInput}
                          onChange={(e) => setRgInput(e.target.value.replace(/\D+/g, '').slice(0, 6))}
                          className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F4EC] dark:bg-[#231A40] font-mono text-base font-bold tracking-[0.2em]"
                        />
                      </label>

                      <label className="block space-y-1">
                        <span className="text-xs font-bold text-[#4C3F6E] dark:text-[#B9B0D8]">
                          RA (opcional para fundador)
                        </span>
                        <input
                          type="text"
                          maxLength={6}
                          placeholder="6 dígitos (se possuir)"
                          value={rgRaOptional}
                          onChange={(e) =>
                            setRgRaOptional(e.target.value.replace(/\D+/g, '').slice(0, 6))
                          }
                          className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F4EC] dark:bg-[#231A40] font-mono text-base font-bold tracking-[0.2em]"
                        />
                      </label>
                    </div>

                    <label className="block space-y-1">
                      <span className="text-xs font-bold text-[#4C3F6E] dark:text-[#B9B0D8]">
                        Senha particular
                      </span>
                      <input
                        type="password"
                        required
                        autoComplete="current-password"
                        value={rgPwd}
                        onChange={(e) => setRgPwd(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F4EC] dark:bg-[#231A40] text-sm"
                      />
                    </label>

                    <CaptchaField onChange={handleCaptchaChange} refreshSignal={captchaRefresh} />

                    <button
                      type="submit"
                      disabled={busy}
                      className="w-full py-3.5 rounded-2xl bg-[#1B1136] dark:bg-[#00D4AA] text-white dark:text-[#06241D] text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                    >
                      {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                      Entrar na Instituição
                    </button>
                  </form>
                )}
              </div>
            )}
          </div>
        )}

        {/* Path 2 & 3: Professor or Student */}
        {(path === 'professor' || path === 'student') && (
          <div className="max-w-3xl mx-auto w-full space-y-6">
            <button
              type="button"
              onClick={() => resetFormState('choose')}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-[#4C3F6E] dark:text-[#B9B0D8] hover:text-[#1B1136] dark:hover:text-white cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              Trocar perfil (Instituição / Professor / Aluno)
            </button>

            <div className="bg-white dark:bg-[#18112D] rounded-[2rem] border border-[#1B1136]/12 dark:border-white/12 p-7 sm:p-9 space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#1B1136]/10 dark:border-white/10 pb-5">
                <div>
                  <span
                    className={`text-xs font-extrabold uppercase tracking-wider ${
                      path === 'professor'
                        ? 'text-[#C23013] dark:text-[#FF8566]'
                        : 'text-[#047857] dark:text-[#2EE8C2]'
                    }`}
                  >
                    {path === 'professor' ? 'Acesso Docente · Professor' : 'Acesso Discente · Aluno'}
                  </span>
                  <h2 className="font-display text-2xl font-bold mt-0.5">
                    {memberTab === 'login_ra'
                      ? 'Entrar ou ativar meu RA de 6 dígitos'
                      : 'Solicitar ingresso a uma Instituição'}
                  </h2>
                </div>

                <div className="flex gap-1.5 p-1 rounded-xl bg-[#F5F4EC] dark:bg-[#231A40]">
                  <button
                    type="button"
                    onClick={() => {
                      setMemberTab('login_ra');
                      setErrorMsg(null);
                    }}
                    className={`px-3.5 py-2 rounded-lg text-xs font-bold cursor-pointer whitespace-nowrap ${
                      memberTab === 'login_ra'
                        ? 'bg-[#1B1136] dark:bg-[#D4F842] text-white dark:text-[#182400]'
                        : 'text-[#4C3F6E] dark:text-[#B9B0D8]'
                    }`}
                  >
                    Já tenho RA
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMemberTab('request');
                      setErrorMsg(null);
                      setCaptchaRefresh((c) => c + 1);
                    }}
                    className={`px-3.5 py-2 rounded-lg text-xs font-bold cursor-pointer whitespace-nowrap ${
                      memberTab === 'request'
                        ? 'bg-[#1B1136] dark:bg-[#D4F842] text-white dark:text-[#182400]'
                        : 'text-[#4C3F6E] dark:text-[#B9B0D8]'
                    }`}
                  >
                    Solicitar RA
                  </button>
                </div>
              </div>

              {errorMsg && (
                <div className="p-3.5 rounded-xl bg-[#FFF0EB] dark:bg-[#3A1914] text-[#C23013] dark:text-[#FF8566] text-xs font-bold">
                  {errorMsg}
                </div>
              )}

              {/* Pending request live screen */}
              {memberTab === 'request' && pendingRequest ? (
                <div className="p-6 rounded-2xl bg-[#F5F4EC] dark:bg-[#231A40] space-y-5">
                  {pendingRequest.status === 'pending' && (
                    <>
                      <div className="flex items-start gap-3">
                        <Clock className="w-6 h-6 text-[#FF5C35] shrink-0 mt-0.5" />
                        <div>
                          <h3 className="font-display text-xl font-bold">
                            Solicitação enviada para {pendingRequest.institutionName}
                          </h3>
                          <p className="text-xs text-[#4C3F6E] dark:text-[#B9B0D8] mt-1 leading-relaxed">
                            RG da instituição: <strong className="font-mono">{pendingRequest.institutionRg}</strong>. Assim que a coordenação aprovar, esta tela mostrará automaticamente seu RA de 6 dígitos para você criar sua senha.
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await pollAccessRequestStatus(pendingRequest.requestId);
                          setPendingRequest(res);
                          if (res.status === 'approved' && res.generatedRa) {
                            setRaInstQuery(res.institutionRg);
                            setRaDigits(res.generatedRa);
                            setRaMatchedInfo({
                              name: res.name,
                              institutionName: res.institutionName,
                              institutionRg: res.institutionRg,
                            });
                            setMemberTab('login_ra');
                            setRaStep('activate');
                          }
                        }}
                        className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#1B1136] dark:bg-[#00D4AA] text-white dark:text-[#06241D] text-xs font-bold cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        Verificar aprovação agora
                      </button>
                    </>
                  )}

                  {pendingRequest.status === 'approved' && pendingRequest.generatedRa && (
                    <div className="space-y-4">
                      <p className="text-xs font-extrabold uppercase text-[#047857] dark:text-[#2EE8C2]">
                        Aprovado pela instituição!
                      </p>
                      <h3 className="font-display text-2xl font-bold">
                        Seu RA único de 6 dígitos: <span className="font-mono text-[#FF5C35]">{pendingRequest.generatedRa}</span>
                      </h3>
                      <button
                        type="button"
                        onClick={() => {
                          setMemberTab('login_ra');
                          setRaInstQuery(pendingRequest.institutionRg);
                          setRaDigits(pendingRequest.generatedRa ?? '');
                          setRaStep('activate');
                          setCaptchaRefresh((c) => c + 1);
                        }}
                        className="px-5 py-3 rounded-xl bg-[#00D4AA] text-[#06241D] text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
                      >
                        Definir minha senha e entrar
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    </div>
                  )}

                  {pendingRequest.status === 'rejected' && (
                    <div className="space-y-3">
                      <p className="text-sm font-bold text-[#C23013] dark:text-[#FF8566]">
                        Esta solicitação foi recusada pela coordenação da instituição.
                      </p>
                      <button
                        type="button"
                        onClick={() => setPendingRequest(null)}
                        className="px-4 py-2 rounded-xl bg-white dark:bg-[#18112D] text-xs font-bold cursor-pointer"
                      >
                        Enviar nova solicitação
                      </button>
                    </div>
                  )}
                </div>
              ) : memberTab === 'request' ? (
                <form onSubmit={handleSubmitAccessRequest} className="space-y-4">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#4C3F6E] dark:text-[#B9B0D8]">
                        Escolha sua instituição
                      </span>
                      <button
                        type="button"
                        onClick={() => void loadDirectory()}
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-[#047857] dark:text-[#2EE8C2] cursor-pointer"
                      >
                        <RefreshCw className={`w-3 h-3 ${loadingDir ? 'animate-spin' : ''}`} />
                        Atualizar lista
                      </button>
                    </div>
                    {directory.length === 0 ? (
                      <div className="p-4 rounded-xl bg-[#FFF0EB] dark:bg-[#3A1914] text-xs text-[#C23013] dark:text-[#FF8566] font-semibold">
                        Nenhuma instituição criada ainda. Volte e clique em &ldquo;Criar ou gerir Instituição&rdquo; primeiro.
                      </div>
                    ) : (
                      <select
                        required
                        value={reqInstId}
                        onChange={(e) => setReqInstId(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F4EC] dark:bg-[#231A40] text-sm"
                      >
                        {directory.map((inst) => (
                          <option key={inst.id} value={inst.id}>
                            {inst.name} — RG {inst.rg} ({inst.sizeTier})
                          </option>
                        ))}
                      </select>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <label className="block space-y-1">
                      <span className="text-xs font-bold text-[#4C3F6E] dark:text-[#B9B0D8]">
                        Seu nome completo
                      </span>
                      <input
                        type="text"
                        required
                        placeholder={path === 'professor' ? 'Prof. Carlos Mendes' : 'Ana Beatriz Souza'}
                        value={reqName}
                        onChange={(e) => setReqName(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F4EC] dark:bg-[#231A40] text-sm"
                      />
                    </label>

                    <label className="block space-y-1">
                      <span className="text-xs font-bold text-[#4C3F6E] dark:text-[#B9B0D8]">
                        {path === 'professor' ? 'Disciplina / Área' : 'Turma / Semestre'}
                      </span>
                      <input
                        type="text"
                        required
                        placeholder={path === 'professor' ? 'Ex: Eletromagnetismo' : 'Ex: Turma 2026-A'}
                        value={reqDetail}
                        onChange={(e) => setReqDetail(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F4EC] dark:bg-[#231A40] text-sm"
                      />
                    </label>
                  </div>

                  <CaptchaField onChange={handleCaptchaChange} refreshSignal={captchaRefresh} />

                  <button
                    type="submit"
                    disabled={busy || directory.length === 0}
                    className="w-full py-3.5 rounded-2xl bg-[#FF5C35] text-white text-sm font-bold inline-flex items-center justify-center gap-2 hover:bg-[#E64924] cursor-pointer disabled:opacity-50"
                  >
                    {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                    Enviar solicitação para a instituição
                  </button>
                </form>
              ) : (
                /* Already have 6-digit RA flow */
                <>
                  {raStep === 'identify' ? (
                    <form onSubmit={handleIdentifyRa} className="space-y-4">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <label className="block space-y-1">
                          <span className="text-xs font-bold text-[#4C3F6E] dark:text-[#B9B0D8]">
                            RG da Instituição (6 dígitos) ou seleção
                          </span>
                          {directory.length > 0 ? (
                            <select
                              value={raInstQuery}
                              onChange={(e) => setRaInstQuery(e.target.value)}
                              className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F4EC] dark:bg-[#231A40] text-sm"
                            >
                              {directory.map((inst) => (
                                <option key={inst.id} value={inst.rg}>
                                  {inst.name} — RG {inst.rg}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <input
                              type="text"
                              required
                              maxLength={6}
                              placeholder="RG de 6 dígitos"
                              value={raInstQuery}
                              onChange={(e) =>
                                setRaInstQuery(e.target.value.replace(/\D+/g, '').slice(0, 6))
                              }
                              className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F4EC] dark:bg-[#231A40] font-mono text-base font-bold"
                            />
                          )}
                        </label>

                        <label className="block space-y-1">
                          <span className="text-xs font-bold text-[#4C3F6E] dark:text-[#B9B0D8]">
                            Seu RA acadêmico (6 dígitos)
                          </span>
                          <input
                            type="text"
                            required
                            maxLength={6}
                            placeholder="000000"
                            value={raDigits}
                            onChange={(e) =>
                              setRaDigits(e.target.value.replace(/\D+/g, '').slice(0, 6))
                            }
                            className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F4EC] dark:bg-[#231A40] font-mono text-base font-bold tracking-[0.2em]"
                          />
                        </label>
                      </div>

                      <button
                        type="submit"
                        disabled={busy}
                        className="w-full py-3.5 rounded-2xl bg-[#1B1136] dark:bg-[#00D4AA] text-white dark:text-[#06241D] text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                      >
                        {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                        <KeyRound className="w-4 h-4" />
                        Validar meu RA
                      </button>
                    </form>
                  ) : (
                    <form onSubmit={handleCompleteRaAuth} className="space-y-4">
                      <div className="p-4 rounded-2xl bg-[#E2FBF4] dark:bg-[#0D382E] flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <p className="text-xs font-bold text-[#047857] dark:text-[#2EE8C2]">
                            {raStep === 'activate'
                              ? 'Primeiro acesso — escolha sua senha particular'
                              : 'RA verificado — digite sua senha para entrar'}
                          </p>
                          <p className="text-sm font-bold mt-0.5">
                            {raMatchedInfo?.name || 'Membro'} · RA <span className="font-mono">{raDigits}</span> ·{' '}
                            {raMatchedInfo?.institutionName || `RG ${raInstQuery}`}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setRaStep('identify');
                            setRaPwd('');
                            setRaConfirmPwd('');
                          }}
                          className="text-xs font-bold underline cursor-pointer"
                        >
                          Alterar RA
                        </button>
                      </div>

                      {raStep === 'activate' ? (
                        <PasswordPairFields
                          password={raPwd}
                          confirmPassword={raConfirmPwd}
                          onPasswordChange={setRaPwd}
                          onConfirmChange={setRaConfirmPwd}
                        />
                      ) : (
                        <label className="block space-y-1">
                          <span className="text-xs font-bold text-[#4C3F6E] dark:text-[#B9B0D8]">
                            Sua senha particular
                          </span>
                          <input
                            type="password"
                            required
                            autoComplete="current-password"
                            value={raPwd}
                            onChange={(e) => setRaPwd(e.target.value)}
                            className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F4EC] dark:bg-[#231A40] text-sm"
                          />
                        </label>
                      )}

                      <CaptchaField onChange={handleCaptchaChange} refreshSignal={captchaRefresh} />

                      <button
                        type="submit"
                        disabled={busy}
                        className="w-full py-3.5 rounded-2xl bg-[#00D4AA] text-[#06241D] text-sm font-bold inline-flex items-center justify-center gap-2 hover:bg-[#2EE8C2] cursor-pointer disabled:opacity-50"
                      >
                        {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                        <Lock className="w-4 h-4" />
                        {raStep === 'activate'
                          ? 'Salvar senha e entrar na plataforma'
                          : 'Entrar com RA e senha'}
                      </button>
                    </form>
                  )}
                </>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
