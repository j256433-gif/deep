import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Award,
  BookOpen,
  Building2,
  CalendarPlus,
  Check,
  ClipboardCheck,
  Clock,
  Copy,
  Eye,
  EyeOff,
  HelpCircle,
  Loader2,
  Lock,
  MapPin,
  MessageSquare,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  UserCheck,
  UserX,
  Users,
  X,
} from 'lucide-react';
import {
  addInstQuestionsApi,
  createForumPostApi,
  createForumReplyApi,
  createInstRoutineApi,
  fetchInstitutionalDashboard,
  fetchStudentRoutineApi,
  reviewAccessRequestApi,
  saveInstGradeApi,
  searchInstitutionStudentsApi,
  toggleInstRoutineApi,
  updateInstitutionSettingsApi,
  updateMemberPreferencesApi,
} from '../services/authClient';
import type {
  AdaptiveStudyFormat,
  AuthSessionUser,
  ForumPostItem,
  InstitutionalDashboardPayload,
  InstitutionalPlan,
  InstitutionalRole,
  QuestionDifficulty,
  StudentRoutineInspectionPayload,
  StudentSearchResult,
} from '../types/institutional';
import type { RoutineBlock } from '../types/study';
import { WEEK_DAYS } from '../types/study';

interface InstitutionalViewProps {
  session: AuthSessionUser;
  onAdoptRoutineBlock: (block: Omit<RoutineBlock, 'id'>) => void;
}

type InstSubTab = 'overview' | 'routines' | 'questions' | 'grades' | 'forum';

const ADAPTIVE_FORMATS: Array<{ id: AdaptiveStudyFormat; tip: string }> = [
  {
    id: 'Simulados Ativos',
    tip: 'Prioriza listas cronometradas e questões do Banco JARVIS antes da revisão teórica.',
  },
  {
    id: 'Flashcards & Revisão',
    tip: 'Quebra os blocos em recordação ativa espaçada e checagem rápida de conceitos.',
  },
  {
    id: 'Resumos & Mapas',
    tip: 'Reserva os primeiros minutos para síntese visual e conexões entre fórmulas.',
  },
  {
    id: 'Blocos Pomodoro',
    tip: 'Cadencia em turnos de 25m/50m com pausas curtas e metas objetivas por tarefa.',
  },
];

const PLANS: InstitutionalPlan[] = ['Starter', 'Turma Pro', 'Campus Full'];
const DIFFICULTIES: QuestionDifficulty[] = ['Fácil', 'Média', 'Difícil'];

function roleLabel(role: InstitutionalRole, creatorPosition?: string): string {
  if (role === 'institution_admin') return creatorPosition || 'Gestão Institucional';
  if (role === 'professor') return 'Professor';
  return 'Aluno';
}

function ForumPostCard({
  post,
  onReply,
}: {
  post: ForumPostItem;
  onReply: (postId: string, body: string) => Promise<void>;
}) {
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);

  const handleReply = async () => {
    const body = draft.trim();
    if (!body || sending) return;
    setSending(true);
    try {
      await onReply(post.id, body);
      setDraft('');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="bg-white dark:bg-[#18112D] rounded-3xl border border-[#1B1136]/12 dark:border-white/10 p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold">
        <span className="text-[#FF5C35] dark:text-[#FF8566]">{post.subject}</span>
        <span className="text-[#4C3F6E] dark:text-[#B9B0D8]">
          {post.authorName} · {roleLabel(post.authorRole)}
        </span>
      </div>
      <div>
        <h3 className="font-display text-lg font-bold text-[#1B1136] dark:text-[#F6F4EC]">
          {post.title}
        </h3>
        <p className="text-sm text-[#4C3F6E] dark:text-[#B9B0D8] mt-1.5 leading-relaxed whitespace-pre-wrap">
          {post.body}
        </p>
      </div>

      {post.replies.length > 0 && (
        <div className="space-y-2.5 pl-4 border-l-2 border-[#00D4AA]">
          {post.replies.map((rep) => (
            <div key={rep.id} className="p-3 rounded-2xl bg-[#F5F4EC] dark:bg-[#231A40] space-y-1">
              <p className="text-[11px] font-bold text-[#047857] dark:text-[#2EE8C2]">
                {rep.authorName} ({roleLabel(rep.authorRole)})
              </p>
              <p className="text-xs text-[#1B1136] dark:text-[#F6F4EC] whitespace-pre-wrap">
                {rep.body}
              </p>
            </div>
          ))}
        </div>
      )}

      <div className="flex gap-2 pt-2">
        <input
          type="text"
          placeholder="Responder neste tópico..."
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              void handleReply();
            }
          }}
          className="flex-1 px-3.5 py-2 rounded-xl bg-[#F5F4EC] dark:bg-[#231A40] text-xs text-[#1B1136] dark:text-[#F6F4EC]"
        />
        <button
          type="button"
          disabled={sending}
          onClick={() => void handleReply()}
          className="px-4 py-2 rounded-xl bg-[#1B1136] dark:bg-[#D4F842] text-white dark:text-[#182400] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          <Send className="w-3.5 h-3.5" />
          Responder
        </button>
      </div>
    </div>
  );
}

function formatTotalMinutes(totalMin: number): string {
  const hours = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  if (hours === 0) return `${mins}m`;
  if (mins === 0) return `${hours}h`;
  return `${hours}h ${mins}m`;
}

function StudentRoutineInspectorModal({
  open,
  loading,
  error,
  data,
  onClose,
  onRefresh,
}: {
  open: boolean;
  loading: boolean;
  error: string | null;
  data: StudentRoutineInspectionPayload | null;
  onClose: () => void;
  onRefresh: () => void;
}) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const personal = data?.personalRoutines ?? [];
  const assigned = data?.assignedRoutines ?? [];
  const totalMinutes = personal.reduce((sum, b) => sum + (Number(b.durationMin) || 0), 0);
  const completedPersonal = personal.filter((b) => b.completed).length;
  const completedAssigned = assigned.filter((r) => r.completedByStudent).length;

  const daysWithBlocks = WEEK_DAYS.map((day) => ({
    day,
    blocks: personal
      .filter((b) => b.day === day)
      .sort((a, b) => a.startTime.localeCompare(b.startTime)),
  })).filter((entry) => entry.blocks.length > 0);

  return (
    <div
      className="fixed inset-0 z-50 bg-[#120A27]/65 backdrop-blur-sm flex items-center justify-center p-4 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Rotina do aluno"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-4xl max-h-[88vh] overflow-y-auto bg-white dark:bg-[#18112D] rounded-[2rem] border border-[#1B1136]/15 dark:border-white/15 shadow-2xl p-6 sm:p-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b border-[#1B1136]/10 dark:border-white/10">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-extrabold uppercase tracking-wider">
              <span className="text-[#047857] dark:text-[#2EE8C2]">
                Visualização da Gestão · Somente Leitura
              </span>
              {data?.student && (
                <span className="font-mono text-[#6D28D9] dark:text-[#B794F4]">
                  · RA {data.student.ra}
                </span>
              )}
              {data?.student.cohort && (
                <span className="text-[#4C3F6E] dark:text-[#B9B0D8]">
                  · {data.student.cohort}
                </span>
              )}
            </div>
            <h2 className="font-display text-2xl font-bold text-[#1B1136] dark:text-[#F6F4EC]">
              {data?.student ? `Rotina de ${data.student.name}` : 'Carregando rotina do aluno...'}
            </h2>
            {data?.student && (
              <p className="text-xs text-[#4C3F6E] dark:text-[#B9B0D8]">
                Modo adaptável: <strong>{data.student.adaptiveFormat}</strong> · Meta diária:{' '}
                <strong className="font-mono">{data.student.dailyTargetMinutes} min/dia</strong>
                {data.focusGoal ? ` · Foco: ${data.focusGoal}` : ''}
              </p>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={loading}
              onClick={onRefresh}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#F5F4EC] dark:bg-[#231A40] text-xs font-bold text-[#1B1136] dark:text-[#F6F4EC] cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Atualizar
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar rotina do aluno"
              className="p-2 rounded-xl bg-[#F5F4EC] dark:bg-[#231A40] text-[#1B1136] dark:text-[#F6F4EC] hover:bg-[#E7E4D8] dark:hover:bg-[#2E2352] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {loading && !data ? (
          <div className="py-14 flex items-center justify-center gap-3 text-sm font-bold text-[#4C3F6E] dark:text-[#B9B0D8]">
            <Loader2 className="w-5 h-5 animate-spin text-[#00B894]" />
            Carregando rotina do aluno...
          </div>
        ) : error ? (
          <div className="p-5 rounded-2xl bg-[#FFF0EB] dark:bg-[#3A1914] border border-[#FF5C35]/30 text-xs font-bold text-[#C23013] dark:text-[#FF8566]">
            {error}
          </div>
        ) : data ? (
          <div className="space-y-6">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-4 rounded-2xl bg-[#F5F4EC] dark:bg-[#231A40]">
                <p className="text-[11px] font-bold text-[#4C3F6E] dark:text-[#B9B0D8]">
                  Blocos Pessoais
                </p>
                <p className="font-display text-2xl font-bold text-[#1B1136] dark:text-[#F6F4EC] mt-1">
                  {personal.length}
                </p>
              </div>
              <div className="p-4 rounded-2xl bg-[#F5F4EC] dark:bg-[#231A40]">
                <p className="text-[11px] font-bold text-[#4C3F6E] dark:text-[#B9B0D8]">
                  Carga Semanal
                </p>
                <p className="font-display text-2xl font-bold font-mono text-[#1B1136] dark:text-[#F6F4EC] mt-1">
                  {formatTotalMinutes(totalMinutes)}
                </p>
              </div>
              <div className="p-4 rounded-2xl bg-[#E2FBF4] dark:bg-[#0D382E]">
                <p className="text-[11px] font-bold text-[#047857] dark:text-[#2EE8C2]">
                  Blocos Concluídos
                </p>
                <p className="font-display text-2xl font-bold font-mono text-[#047857] dark:text-[#2EE8C2] mt-1">
                  {completedPersonal}/{personal.length}
                </p>
              </div>
              <div className="p-4 rounded-2xl bg-[#F3EEFF] dark:bg-[#261A4D]">
                <p className="text-[11px] font-bold text-[#6D28D9] dark:text-[#B794F4]">
                  Tarefas da Instituição
                </p>
                <p className="font-display text-2xl font-bold font-mono text-[#6D28D9] dark:text-[#B794F4] mt-1">
                  {completedAssigned}/{assigned.length}
                </p>
              </div>
            </div>

            <div className="space-y-3">
              <h3 className="font-display text-lg font-bold text-[#1B1136] dark:text-[#F6F4EC]">
                Rotina Pessoal Semanal do Aluno
              </h3>
              {daysWithBlocks.length === 0 ? (
                <div className="p-6 rounded-2xl bg-[#F5F4EC] dark:bg-[#231A40] text-xs text-[#4C3F6E] dark:text-[#B9B0D8]">
                  Este aluno ainda não cadastrou blocos em sua rotina pessoal.
                </div>
              ) : (
                <div className="space-y-4">
                  {daysWithBlocks.map(({ day, blocks }) => (
                    <div
                      key={day}
                      className="rounded-2xl border border-[#1B1136]/10 dark:border-white/10 p-4 space-y-2.5"
                    >
                      <div className="flex items-center justify-between">
                        <p className="font-display text-sm font-bold text-[#1B1136] dark:text-[#F6F4EC]">
                          {day}
                        </p>
                        <span className="text-[11px] font-mono font-bold text-[#4C3F6E] dark:text-[#B9B0D8]">
                          {formatTotalMinutes(
                            blocks.reduce((sum, item) => sum + (Number(item.durationMin) || 0), 0)
                          )}
                        </span>
                      </div>
                      <div className="space-y-2">
                        {blocks.map((block) => (
                          <div
                            key={block.id}
                            className="p-3 rounded-xl bg-[#F5F4EC] dark:bg-[#231A40] flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                          >
                            <div className="space-y-0.5">
                              <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
                                <span className="inline-flex items-center gap-1 font-mono text-[#6D28D9] dark:text-[#B794F4]">
                                  <Clock className="w-3 h-3" />
                                  {block.startTime} · {block.durationMin}m
                                </span>
                                <span className="text-[#C23013] dark:text-[#FF8566]">
                                  {block.subject}
                                </span>
                                {block.locationName && (
                                  <span className="inline-flex items-center gap-1 text-[#4C3F6E] dark:text-[#B9B0D8]">
                                    <MapPin className="w-3 h-3" />
                                    {block.locationName}
                                  </span>
                                )}
                              </div>
                              <p className="text-sm font-bold text-[#1B1136] dark:text-[#F6F4EC]">
                                {block.title}
                              </p>
                              {block.notes && (
                                <p className="text-xs text-[#4C3F6E] dark:text-[#B9B0D8]">
                                  {block.notes}
                                </p>
                              )}
                            </div>
                            <span
                              className={`shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold ${
                                block.completed
                                  ? 'bg-[#E2FBF4] dark:bg-[#0D382E] text-[#047857] dark:text-[#2EE8C2]'
                                  : 'bg-white dark:bg-[#18112D] text-[#4C3F6E] dark:text-[#B9B0D8]'
                              }`}
                            >
                              {block.completed && <Check className="w-3 h-3" />}
                              {block.completed ? 'Concluído' : 'Pendente'}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {assigned.length > 0 && (
              <div className="space-y-3 pt-2 border-t border-[#1B1136]/10 dark:border-white/10">
                <h3 className="font-display text-lg font-bold text-[#1B1136] dark:text-[#F6F4EC]">
                  Rotinas &amp; Tarefas Institucionais Recebidas ({assigned.length})
                </h3>
                <div className="space-y-2">
                  {assigned.map((item) => (
                    <div
                      key={item.id}
                      className="p-3.5 rounded-2xl bg-[#F5F4EC] dark:bg-[#231A40] flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div className="space-y-0.5">
                        <p className="text-[11px] font-bold text-[#C23013] dark:text-[#FF8566]">
                          {item.subject} · {item.day} · {item.startTime} ({item.durationMin}m) ·{' '}
                          {item.targetLabel}
                        </p>
                        <p className="text-sm font-bold text-[#1B1136] dark:text-[#F6F4EC]">
                          {item.title}
                        </p>
                        {item.notes && (
                          <p className="text-xs text-[#4C3F6E] dark:text-[#B9B0D8]">
                            {item.notes}
                          </p>
                        )}
                      </div>
                      <span
                        className={`shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold ${
                          item.completedByStudent
                            ? 'bg-[#E2FBF4] dark:bg-[#0D382E] text-[#047857] dark:text-[#2EE8C2]'
                            : 'bg-white dark:bg-[#18112D] text-[#4C3F6E] dark:text-[#B9B0D8]'
                        }`}
                      >
                        {item.completedByStudent && <Check className="w-3 h-3" />}
                        {item.completedByStudent ? 'Concluída' : 'Pendente'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function InstitutionalView({ session, onAdoptRoutineBlock }: InstitutionalViewProps) {
  const [dashboard, setDashboard] = useState<InstitutionalDashboardPayload | null>(null);
  const [loadingDash, setLoadingDash] = useState(true);
  const [subTab, setSubTab] = useState<InstSubTab>('overview');
  const [busy, setBusy] = useState(false);
  const [bannerMsg, setBannerMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Routine form
  const [rTitle, setRTitle] = useState('');
  const [rSubject, setRSubject] = useState('');
  const [rDay, setRDay] = useState<RoutineBlock['day']>('Segunda');
  const [rTime, setRTime] = useState('14:00');
  const [rDuration, setRDuration] = useState('50');
  const [rScope, setRScope] = useState('all');
  const [rNotes, setRNotes] = useState('');
  const [rIsTask, setRIsTask] = useState(true);

  // Question Bank form
  const [qMode, setQMode] = useState<'jarvis' | 'manual'>('jarvis');
  const [qSubject, setQSubject] = useState('');
  const [qTopic, setQTopic] = useState('');
  const [qDiff, setQDiff] = useState<QuestionDifficulty>('Média');
  const [qJarvisCount, setQJarvisCount] = useState('3');
  const [qText, setQText] = useState('');
  const [qOptA, setQOptA] = useState('');
  const [qOptB, setQOptB] = useState('');
  const [qOptC, setQOptC] = useState('');
  const [qOptD, setQOptD] = useState('');
  const [qCorrect, setQCorrect] = useState(0);
  const [qExplanation, setQExplanation] = useState('');
  const [selectedAnswers, setSelectedAnswers] = useState<Record<string, number>>({});

  // Grades form
  const [gStudentId, setGStudentId] = useState('');
  const [gTitle, setGTitle] = useState('');
  const [gSubject, setGSubject] = useState('');
  const [gKind, setGKind] = useState<'nota' | 'simulado'>('nota');
  const [gScore, setGScore] = useState('8.5');
  const [gMaxScore, setGMaxScore] = useState('10');
  const [gNotes, setGNotes] = useState('');
  const [gradeFilter, setGradeFilter] = useState<'all' | 'nota' | 'simulado'>('all');

  // Forum form
  const [fSubject, setFSubject] = useState('');
  const [fTitle, setFTitle] = useState('');
  const [fBody, setFBody] = useState('');

  // Staff student routine lookup & inspector
  const [studentQuery, setStudentQuery] = useState('');
  const [studentSearchResults, setStudentSearchResults] = useState<StudentSearchResult[]>([]);
  const [searchingStudents, setSearchingStudents] = useState(false);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [inspectedStudentId, setInspectedStudentId] = useState<string | null>(null);
  const [inspectedStudentData, setInspectedStudentData] =
    useState<StudentRoutineInspectionPayload | null>(null);
  const [loadingStudentRoutine, setLoadingStudentRoutine] = useState(false);
  const [inspectorError, setInspectorError] = useState<string | null>(null);

  const refreshDashboard = useCallback(async (silent = false) => {
    if (!silent) setLoadingDash(true);
    try {
      const data = await fetchInstitutionalDashboard();
      setDashboard(data);
    } catch (err) {
      if (!silent) {
        setErrorMsg(err instanceof Error ? err.message : 'Erro ao carregar área institucional.');
      }
    } finally {
      if (!silent) setLoadingDash(false);
    }
  }, []);

  useEffect(() => {
    void refreshDashboard(false);
    const id = window.setInterval(() => {
      void refreshDashboard(true);
    }, 5000);
    return () => window.clearInterval(id);
  }, [refreshDashboard, session.accountId]);

  const students = (dashboard?.members ?? []).filter((m) => m.role === 'student');
  const currentIsStaff =
    dashboard?.currentMember.role === 'institution_admin' ||
    dashboard?.currentMember.role === 'professor';

  useEffect(() => {
    if (!gStudentId && students.length > 0) {
      setGStudentId(students[0].id);
    }
  }, [gStudentId, students]);

  useEffect(() => {
    if (!currentIsStaff) return;
    let active = true;
    const timer = window.setTimeout(() => {
      setSearchingStudents(true);
      void searchInstitutionStudentsApi(studentQuery)
        .then((res) => {
          if (active) setStudentSearchResults(res.students);
        })
        .catch(() => {
          // Local students list remains available as fallback
        })
        .finally(() => {
          if (active) setSearchingStudents(false);
        });
    }, 180);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [currentIsStaff, studentQuery, students.length]);

  const openStudentRoutineInspector = useCallback(
    async (studentId: string) => {
      if (!currentIsStaff) return;
      setInspectedStudentId(studentId);
      setInspectorOpen(true);
      setLoadingStudentRoutine(true);
      setInspectorError(null);
      try {
        const res = await fetchStudentRoutineApi(studentId);
        setInspectedStudentData(res);
      } catch (err) {
        setInspectorError(
          err instanceof Error ? err.message : 'Não foi possível carregar a rotina do aluno.'
        );
      } finally {
        setLoadingStudentRoutine(false);
      }
    },
    [currentIsStaff]
  );

  if (loadingDash && !dashboard) {
    return (
      <div className="bg-white dark:bg-[#18112D] rounded-[2rem] border border-[#1B1136]/12 dark:border-white/10 p-12 flex items-center justify-center gap-3 text-sm font-bold text-[#4C3F6E] dark:text-[#B9B0D8]">
        <Loader2 className="w-5 h-5 animate-spin text-[#00B894]" />
        Carregando dados institucionais...
      </div>
    );
  }

  if (!dashboard) {
    return (
      <div className="bg-white dark:bg-[#18112D] rounded-[2rem] border border-[#FF5C35]/30 p-8 text-sm font-bold text-[#C23013] dark:text-[#FF8566]">
        {errorMsg || 'Não foi possível carregar os dados institucionais.'}
      </div>
    );
  }

  const {
    institution,
    currentMember,
    members,
    accessRequests,
    routines,
    questions,
    grades,
    forumPosts,
  } = dashboard;

  const isStaff =
    currentMember.role === 'institution_admin' || currentMember.role === 'professor';
  const isAdmin = currentMember.role === 'institution_admin';
  const pendingRequests = accessRequests.filter((r) => r.status === 'pending');
  const recentReviewedRequests = accessRequests.filter((r) => r.status !== 'pending').slice(0, 6);
  const restrictedStudents = students.filter((s) => s.restrictSimuladoScores);
  const filteredGrades = grades.filter((g) => gradeFilter === 'all' || g.kind === gradeFilter);

  const visibleRoutines = isStaff
    ? routines
    : routines.filter((r) => r.targetScope === 'all' || r.targetScope === currentMember.id);

  const relevantStudents = isStaff ? students : [currentMember];
  const development = relevantStudents.map((stu) => {
    const assigned = routines.filter(
      (r) => r.targetScope === 'all' || r.targetScope === stu.id
    );
    const completed = assigned.filter((r) => r.completedByIds.includes(stu.id)).length;
    const stuNotas = grades.filter((g) => g.studentId === stu.id && g.kind === 'nota');
    const avgNota =
      stuNotas.length > 0
        ? Number(
            (
              stuNotas.reduce((s, g) => s + (g.score / g.maxScore) * 10, 0) / stuNotas.length
            ).toFixed(1)
          )
        : null;
    const restrictedForMe = isStaff && stu.restrictSimuladoScores;
    const stuSims = grades.filter((g) => g.studentId === stu.id && g.kind === 'simulado');
    const avgSim =
      !restrictedForMe && stuSims.length > 0
        ? Number(
            (stuSims.reduce((s, g) => s + (g.score / g.maxScore) * 10, 0) / stuSims.length).toFixed(
              1
            )
          )
        : null;
    return {
      studentId: stu.id,
      studentName: stu.name,
      ra: stu.ra,
      adaptiveFormat: stu.adaptiveFormat,
      completedTasks: completed,
      totalAssignedTasks: assigned.length,
      averageNota: avgNota,
      averageSimulado: avgSim,
      simuladoRestricted: restrictedForMe,
    };
  });

  const copyValue = async (key: string, value: string, msg: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setBannerMsg(msg);
      window.setTimeout(() => setCopiedKey(null), 2200);
    } catch {
      setErrorMsg('Não foi possível copiar automaticamente.');
    }
  };

  const runAction = async (fn: () => Promise<void>, okMessage?: string) => {
    setBusy(true);
    setErrorMsg(null);
    setBannerMsg(null);
    try {
      await fn();
      await refreshDashboard(true);
      if (okMessage) setBannerMsg(okMessage);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Operação não concluída.');
    } finally {
      setBusy(false);
    }
  };

  const handleReviewRequest = (requestId: string, name: string, approve: boolean) => {
    void runAction(async () => {
      const res = await reviewAccessRequestApi(requestId, approve);
      if (approve && res.generatedRa) {
        setBannerMsg(
          `Aprovado! RA único gerado para ${name}: ${res.generatedRa} (RG ${institution.rg}).`
        );
      } else {
        setBannerMsg(`Solicitação de ${name} recusada.`);
      }
    });
  };

  const handleCreateRoutine = (e: FormEvent) => {
    e.preventDefault();
    const stu = students.find((s) => s.id === rScope);
    void runAction(async () => {
      await createInstRoutineApi({
        targetScope: rScope === 'all' ? 'all' : stu?.id || 'all',
        targetLabel: rScope === 'all' ? 'Toda a turma' : stu?.name || 'Aluno',
        title: rTitle,
        subject: rSubject,
        day: rDay,
        startTime: rTime,
        durationMin: Number(rDuration) || 50,
        notes: rNotes,
        isTask: rIsTask,
      });
      setRTitle('');
      setRSubject('');
      setRNotes('');
    }, 'Rotina publicada para os alunos.');
  };

  const handleGenerateJarvisQuestions = (e: FormEvent) => {
    e.preventDefault();
    void runAction(async () => {
      const res = await fetch('/api/jarvis/institutional-questions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subject: qSubject,
          topic: qTopic,
          difficulty: qDiff,
          count: Number(qJarvisCount) || 3,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao gerar questões com JARVIS.');
      const items = (data.questions || []) as Array<{
        question: string;
        options: string[];
        correctIndex: number;
        explanation: string;
      }>;
      await addInstQuestionsApi(
        items.map((item) => ({
          subject: qSubject,
          topic: qTopic,
          difficulty: qDiff,
          question: item.question,
          options: item.options,
          correctIndex: item.correctIndex,
          explanation: item.explanation,
          generatedByJarvis: true,
        }))
      );
      setQTopic('');
    }, 'Questões do JARVIS gravadas no banco da instituição.');
  };

  const handleManualQuestion = (e: FormEvent) => {
    e.preventDefault();
    void runAction(async () => {
      await addInstQuestionsApi([
        {
          subject: qSubject,
          topic: qTopic,
          difficulty: qDiff,
          question: qText,
          options: [qOptA, qOptB, qOptC, qOptD],
          correctIndex: qCorrect,
          explanation: qExplanation,
          generatedByJarvis: false,
        },
      ]);
      setQText('');
      setQOptA('');
      setQOptB('');
      setQOptC('');
      setQOptD('');
      setQExplanation('');
    }, 'Questão publicada no banco da instituição.');
  };

  const handleSubmitSimuladoAttempt = () => {
    const answered = questions.filter((q) => typeof selectedAnswers[q.id] === 'number');
    if (answered.length === 0) {
      setErrorMsg('Marque pelo menos 1 alternativa antes de registrar seu simulado.');
      return;
    }
    const correct = answered.filter((q) => selectedAnswers[q.id] === q.correctIndex).length;
    void runAction(async () => {
      await saveInstGradeApi({
        kind: 'simulado',
        studentId: currentMember.id,
        title: `Simulado (${answered.length} questões)`,
        subject: answered[0].subject || 'Multidisciplinar',
        score: correct,
        maxScore: answered.length,
        notes: `Formato: ${currentMember.adaptiveFormat}`,
      });
    }, `Simulado salvo no banco: ${correct}/${answered.length} acertos.`);
  };

  const handleLaunchGrade = (e: FormEvent) => {
    e.preventDefault();
    const stu = students.find((s) => s.id === gStudentId) || students[0];
    if (!stu) {
      setErrorMsg('Aprove ao menos 1 aluno com RA antes de lançar notas.');
      return;
    }
    void runAction(async () => {
      await saveInstGradeApi({
        kind: gKind,
        studentId: stu.id,
        title: gTitle,
        subject: gSubject,
        score: Number(gScore),
        maxScore: Number(gMaxScore) || 10,
        notes: gNotes,
      });
      setGTitle('');
      setGNotes('');
    }, 'Nota gravada no boletim.');
  };

  const handleCreatePost = (e: FormEvent) => {
    e.preventDefault();
    void runAction(async () => {
      await createForumPostApi({
        subject: fSubject,
        title: fTitle,
        body: fBody,
      });
      setFTitle('');
      setFBody('');
    }, 'Tópico publicado no fórum.');
  };

  return (
    <div className="space-y-7">
      {/* Operational Institutional Header */}
      <section className="bg-white dark:bg-[#18112D] rounded-[2rem] border border-[#1B1136]/12 dark:border-white/10 p-6 sm:p-8">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2.5 text-xs font-extrabold uppercase tracking-wider">
              <span className="inline-flex items-center gap-1 text-[#FF5C35] dark:text-[#FF8566]">
                <Building2 className="w-3.5 h-3.5" />
                RG {institution.rg}
              </span>
              <span className="text-[#4C3F6E] dark:text-[#B9B0D8]">
                · {institution.sizeTier} · Plano {institution.plan}
              </span>
              <span className="text-[#047857] dark:text-[#2EE8C2]">
                · {roleLabel(currentMember.role, currentMember.creatorPosition)} · RA {currentMember.ra}
              </span>
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#1B1136] dark:text-[#F6F4EC]">
              {institution.name}
            </h1>
            {institution.welcomeMessage && (
              <p className="text-xs text-[#4C3F6E] dark:text-[#B9B0D8]">
                {institution.welcomeMessage}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() =>
                void copyValue('rg', institution.rg, `RG ${institution.rg} copiado!`)
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#F5F4EC] dark:bg-[#231A40] text-xs font-bold font-mono cursor-pointer"
            >
              {copiedKey === 'rg' ? <Check className="w-3.5 h-3.5 text-[#047857]" /> : <Copy className="w-3.5 h-3.5" />}
              RG {institution.rg}
            </button>

            <button
              type="button"
              onClick={() =>
                void copyValue('ra', currentMember.ra, `Seu RA ${currentMember.ra} copiado!`)
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#E2FBF4] dark:bg-[#0D382E] text-[#047857] dark:text-[#2EE8C2] text-xs font-bold font-mono cursor-pointer"
            >
              {copiedKey === 'ra' ? <Check className="w-3.5 h-3.5" /> : <ShieldCheck className="w-3.5 h-3.5" />}
              RA {currentMember.ra}
            </button>

            {currentMember.role === 'student' && (
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void runAction(
                    () =>
                      updateMemberPreferencesApi({
                        restrictSimuladoScores: !currentMember.restrictSimuladoScores,
                      }),
                    !currentMember.restrictSimuladoScores
                      ? 'Privacidade ativada: seus simulados ficam visíveis apenas para você.'
                      : 'Privacidade aberta: professores agora podem ver seus simulados.'
                  )
                }
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                  currentMember.restrictSimuladoScores
                    ? 'bg-[#1B1136] dark:bg-[#D4F842] text-[#F5F4EC] dark:text-[#182400]'
                    : 'bg-[#E2FBF4] dark:bg-[#0D382E] text-[#047857] dark:text-[#2EE8C2]'
                }`}
              >
                {currentMember.restrictSimuladoScores ? (
                  <>
                    <EyeOff className="w-3.5 h-3.5" />
                    Simulados Restritos
                  </>
                ) : (
                  <>
                    <Eye className="w-3.5 h-3.5" />
                    Simulados Visíveis ao Prof.
                  </>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={() => void refreshDashboard(false)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#F5F4EC] dark:bg-[#231A40] text-xs font-bold cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingDash ? 'animate-spin' : ''}`} />
              Atualizar
            </button>
          </div>
        </div>

        {/* Sub-navigation Tabs */}
        <div className="flex flex-wrap gap-2 mt-6 pt-5 border-t border-[#1B1136]/10 dark:border-white/10">
          {(
            [
              {
                id: 'overview',
                label:
                  isAdmin && pendingRequests.length > 0
                    ? `Visão Geral & RAs (${pendingRequests.length} pendentes)`
                    : 'Visão Geral & RAs',
                icon: Users,
              },
              { id: 'routines', label: `Rotinas (${visibleRoutines.length})`, icon: ClipboardCheck },
              { id: 'questions', label: `Banco de Questões (${questions.length})`, icon: HelpCircle },
              { id: 'grades', label: `Notas & Simulados (${grades.length})`, icon: Award },
              { id: 'forum', label: `Fórum (${forumPosts.length})`, icon: MessageSquare },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = subTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSubTab(tab.id)}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[#1B1136] dark:bg-[#D4F842] text-[#F5F4EC] dark:text-[#182400]'
                    : 'bg-[#F5F4EC] dark:bg-[#231A40] text-[#4C3F6E] dark:text-[#B9B0D8] hover:text-[#1B1136] dark:hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </section>

      {bannerMsg && (
        <div className="bg-[#E2FBF4] dark:bg-[#0D382E] border border-[#00D4AA]/30 text-[#047857] dark:text-[#2EE8C2] rounded-2xl px-5 py-3 text-xs font-bold">
          {bannerMsg}
        </div>
      )}
      {errorMsg && (
        <div className="bg-[#FFF0EB] dark:bg-[#3A1914] border border-[#FF5C35]/30 text-[#C23013] dark:text-[#FF8566] rounded-2xl px-5 py-3 text-xs font-bold">
          {errorMsg}
        </div>
      )}

      {/* SUBTAB 1: APPROVALS + ADAPTIVE FORMAT + MEMBERS + DEVELOPMENT */}
      {subTab === 'overview' && (
        <div className="space-y-7">
          {isAdmin && (
            <section className="bg-[#1B1136] dark:bg-[#231A40] text-[#F5F4EC] rounded-3xl p-6 sm:p-8 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <p className="text-xs font-extrabold uppercase tracking-wider text-[#D4F842]">
                    Solicitações de Ingresso · Geração de RA (6 dígitos)
                  </p>
                  <h2 className="font-display text-xl sm:text-2xl font-bold mt-1">
                    {pendingRequests.length > 0
                      ? `${pendingRequests.length} solicitação(ões) aguardando sua aprovação`
                      : 'Nenhuma solicitação pendente no momento'}
                  </h2>
                  <p className="text-xs text-[#B9B0D8] mt-1">
                    Informe o RG <strong className="font-mono text-[#D4F842]">{institution.rg}</strong> para que professores e alunos solicitem entrada. Ao aprovar, o sistema gera um RA único de 6 dígitos.
                  </p>
                </div>
              </div>

              {pendingRequests.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {pendingRequests.map((req) => (
                    <div
                      key={req.id}
                      className="p-4 rounded-2xl bg-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                    >
                      <div className="space-y-1">
                        <span
                          className={`text-[11px] font-extrabold uppercase tracking-wider ${
                            req.role === 'professor' ? 'text-[#FF8566]' : 'text-[#00D4AA]'
                          }`}
                        >
                          {req.role === 'professor' ? 'Professor' : 'Aluno'}
                        </span>
                        <p className="font-display text-base font-bold">{req.name}</p>
                        {req.detail && (
                          <p className="text-xs text-[#B9B0D8]">{req.detail}</p>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleReviewRequest(req.id, req.name, true)}
                          className="px-3.5 py-2 rounded-xl bg-[#00D4AA] text-[#06241D] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          <UserCheck className="w-3.5 h-3.5" />
                          Aprovar e Gerar RA
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleReviewRequest(req.id, req.name, false)}
                          className="px-3 py-2 rounded-xl bg-white/15 text-xs font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <UserX className="w-3.5 h-3.5" />
                          Recusar
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {recentReviewedRequests.length > 0 && (
                <div className="pt-3 border-t border-white/10">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#B9B0D8] mb-2">
                    Histórico recente de solicitações
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {recentReviewedRequests.map((r) => (
                      <div
                        key={r.id}
                        className="px-3 py-1.5 rounded-xl bg-white/8 text-xs flex items-center gap-2"
                      >
                        <span className="font-bold">{r.name}</span>
                        <span className="text-[#B9B0D8]">
                          ({r.role === 'professor' ? 'Prof.' : 'Aluno'})
                        </span>
                        {r.status === 'approved' && r.generatedRa ? (
                          <span className="font-mono font-bold text-[#D4F842]">
                            RA {r.generatedRa}
                          </span>
                        ) : (
                          <span className="text-[#FF8566]">Recusado</span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-7">
            {/* Adaptive Study Format */}
            <div className="lg:col-span-6 bg-white dark:bg-[#18112D] rounded-3xl border border-[#1B1136]/12 dark:border-white/10 p-6 sm:p-7 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-xl font-bold text-[#1B1136] dark:text-[#F6F4EC]">
                    Preferência de Estudo Adaptável
                  </h2>
                  <p className="text-xs text-[#4C3F6E] dark:text-[#B9B0D8] mt-1">
                    Padrão da instituição: <strong>{institution.defaultStudyFormat}</strong> · Seu
                    perfil: <strong>{currentMember.adaptiveFormat}</strong>
                  </p>
                </div>
                <BookOpen className="w-5 h-5 text-[#7C3AED] shrink-0" />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {ADAPTIVE_FORMATS.map((fmt) => {
                  const selected = currentMember.adaptiveFormat === fmt.id;
                  return (
                    <button
                      key={fmt.id}
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void runAction(
                          () => updateMemberPreferencesApi({ adaptiveFormat: fmt.id }),
                          `Modo adaptado para: ${fmt.id}`
                        )
                      }
                      className={`p-4 rounded-2xl text-left border-2 transition-colors cursor-pointer ${
                        selected
                          ? 'border-[#00D4AA] bg-[#E2FBF4] dark:bg-[#0D382E]'
                          : 'border-[#1B1136]/10 dark:border-white/10 bg-[#F5F4EC] dark:bg-[#231A40]'
                      }`}
                    >
                      <p className="font-display text-sm font-bold text-[#1B1136] dark:text-[#F6F4EC]">
                        {fmt.id}
                      </p>
                      <p className="text-[11px] text-[#4C3F6E] dark:text-[#B9B0D8] mt-1 leading-snug">
                        {fmt.tip}
                      </p>
                    </button>
                  );
                })}
              </div>

              {isAdmin && (
                <div className="pt-3 border-t border-[#1B1136]/10 dark:border-white/10 flex flex-wrap items-center gap-2">
                  <span className="text-xs font-bold text-[#4C3F6E] dark:text-[#B9B0D8] mr-1">
                    Plano:
                  </span>
                  {PLANS.map((pl) => (
                    <button
                      key={pl}
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void runAction(
                          () => updateInstitutionSettingsApi({ plan: pl }),
                          `Plano atualizado para ${pl}.`
                        )
                      }
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                        institution.plan === pl
                          ? 'bg-[#FF5C35] text-white'
                          : 'bg-[#F5F4EC] dark:bg-[#231A40] text-[#4C3F6E] dark:text-[#B9B0D8]'
                      }`}
                    >
                      {pl}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Active Institution Members */}
            <div className="lg:col-span-6 bg-white dark:bg-[#18112D] rounded-3xl border border-[#1B1136]/12 dark:border-white/10 p-6 sm:p-7 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-xl font-bold text-[#1B1136] dark:text-[#F6F4EC]">
                  Membros &amp; RAs ({members.length})
                </h2>
                <span className="text-xs font-bold text-[#047857] dark:text-[#2EE8C2]">
                  RG {institution.rg}
                </span>
              </div>

              <div className="divide-y divide-[#1B1136]/8 dark:divide-white/10 max-h-64 overflow-y-auto">
                {members.map((m) => (
                  <div key={m.id} className="py-3 flex items-center justify-between gap-3 text-xs">
                    <div>
                      <p className="font-bold text-[#1B1136] dark:text-[#F6F4EC]">
                        {m.name}{' '}
                        <span className="font-mono font-semibold text-[#047857] dark:text-[#2EE8C2]">
                          · RA {m.ra}
                        </span>
                      </p>
                      <p className="text-[11px] text-[#4C3F6E] dark:text-[#B9B0D8]">
                        {m.adaptiveFormat}
                        {m.cohort ? ` · ${m.cohort}` : ''}
                        {m.subjectArea && m.role === 'professor' ? ` · ${m.subjectArea}` : ''}
                        {m.status === 'approved_pending_password' ? ' · Aguardando criar senha' : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {isStaff && m.role === 'student' && (
                        <button
                          type="button"
                          onClick={() => void openStudentRoutineInspector(m.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#F5F4EC] dark:bg-[#231A40] text-[11px] font-bold text-[#1B1136] dark:text-[#F6F4EC] hover:bg-[#E2FBF4] dark:hover:bg-[#0D382E] cursor-pointer"
                        >
                          <Eye className="w-3 h-3" />
                          Ver Rotina
                        </button>
                      )}
                      <span className="text-[11px] font-bold text-[#6D28D9] dark:text-[#B794F4]">
                        {roleLabel(m.role, m.creatorPosition)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Student Development Tracking */}
          <section className="bg-white dark:bg-[#18112D] rounded-3xl border border-[#1B1136]/12 dark:border-white/10 p-6 sm:p-7 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h2 className="font-display text-xl font-bold text-[#1B1136] dark:text-[#F6F4EC]">
                Desenvolvimento &amp; Privacidade dos Alunos
              </h2>
              {isStaff && students.length > 0 && (
                <div className="relative w-full sm:w-72">
                  <Search className="w-3.5 h-3.5 text-[#4C3F6E] dark:text-[#B9B0D8] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={studentQuery}
                    onChange={(e) => setStudentQuery(e.target.value)}
                    placeholder="Buscar aluno por nome ou RA..."
                    className="w-full pl-8 pr-8 py-2 rounded-xl bg-[#F5F4EC] dark:bg-[#231A40] text-xs text-[#1B1136] dark:text-[#F6F4EC]"
                  />
                  {studentQuery && (
                    <button
                      type="button"
                      aria-label="Limpar busca de aluno"
                      onClick={() => setStudentQuery('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#4C3F6E] dark:text-[#B9B0D8] cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              )}
            </div>
            {development.length === 0 ? (
              <p className="text-xs text-[#4C3F6E] dark:text-[#B9B0D8] py-4">
                Nenhum aluno aprovado ainda nesta instituição. Quando alunos solicitarem entrada pelo RG {institution.rg} e receberem RA, aparecerão aqui.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#1B1136]/12 dark:border-white/10 text-[#4C3F6E] dark:text-[#B9B0D8]">
                      <th className="pb-2.5 pr-4 font-bold">Aluno</th>
                      <th className="pb-2.5 pr-4 font-bold">Modo de Estudo</th>
                      <th className="pb-2.5 pr-4 font-bold">Tarefas</th>
                      <th className="pb-2.5 pr-4 font-bold">Média Notas</th>
                      <th className="pb-2.5 pr-4 font-bold">Média Simulados</th>
                      {isStaff && <th className="pb-2.5 font-bold">Rotina Pessoal</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1B1136]/8 dark:divide-white/10">
                    {development
                      .filter((row) => {
                        if (!isStaff || !studentQuery.trim()) return true;
                        const needle = studentQuery.trim().toLowerCase();
                        return (
                          row.studentName.toLowerCase().includes(needle) ||
                          row.ra.toLowerCase().includes(needle)
                        );
                      })
                      .map((row) => (
                        <tr key={row.studentId}>
                          <td className="py-3 pr-4 font-bold text-[#1B1136] dark:text-[#F6F4EC]">
                            {row.studentName}{' '}
                            <span className="font-mono font-normal text-[#4C3F6E] dark:text-[#B9B0D8]">
                              (RA {row.ra})
                            </span>
                          </td>
                          <td className="py-3 pr-4 text-[#4C3F6E] dark:text-[#B9B0D8]">
                            {row.adaptiveFormat}
                          </td>
                          <td className="py-3 pr-4 font-mono tabular-nums font-bold text-[#047857] dark:text-[#2EE8C2]">
                            {row.completedTasks} / {row.totalAssignedTasks}
                          </td>
                          <td className="py-3 pr-4 font-mono tabular-nums font-bold">
                            {row.averageNota !== null ? row.averageNota.toFixed(1) : '—'}
                          </td>
                          <td className="py-3 pr-4 font-mono tabular-nums font-bold">
                            {row.simuladoRestricted ? (
                              <span className="inline-flex items-center gap-1 font-sans text-[#C23013] dark:text-[#FF8566]">
                                <Lock className="w-3.5 h-3.5" />
                                Restrito pelo aluno
                              </span>
                            ) : row.averageSimulado !== null ? (
                              row.averageSimulado.toFixed(1)
                            ) : (
                              '—'
                            )}
                          </td>
                          {isStaff && (
                            <td className="py-3">
                              <button
                                type="button"
                                onClick={() => void openStudentRoutineInspector(row.studentId)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#1B1136] dark:bg-[#D4F842] text-white dark:text-[#182400] text-[11px] font-bold cursor-pointer"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                Ver Rotina
                              </button>
                            </td>
                          )}
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {/* SUBTAB 2: PROPOSED ROUTINES */}
      {subTab === 'routines' && (
        <div className="space-y-7">
          {isStaff && (
            <section className="bg-white dark:bg-[#18112D] rounded-3xl border border-[#1B1136]/12 dark:border-white/10 p-6 sm:p-7 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-xl font-bold text-[#1B1136] dark:text-[#F6F4EC]">
                    Consultar Rotina do Aluno (por Nome ou RA)
                  </h2>
                  <p className="text-xs text-[#4C3F6E] dark:text-[#B9B0D8] mt-0.5">
                    Pesquise qualquer aluno da instituição pelo nome ou RA de 6 dígitos para abrir sua rotina pessoal e tarefas atribuídas.
                  </p>
                </div>
                {searchingStudents && (
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#047857] dark:text-[#2EE8C2]">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Buscando...
                  </span>
                )}
              </div>

              <div className="relative">
                <Search className="w-4 h-4 text-[#4C3F6E] dark:text-[#B9B0D8] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={studentQuery}
                  onChange={(e) => setStudentQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      const firstMatch =
                        studentSearchResults[0] ||
                        students.find((s) => {
                          const needle = studentQuery.trim().toLowerCase();
                          return (
                            !needle ||
                            s.name.toLowerCase().includes(needle) ||
                            s.ra.toLowerCase().includes(needle)
                          );
                        });
                      if (firstMatch) {
                        void openStudentRoutineInspector(firstMatch.id);
                      }
                    }
                  }}
                  placeholder="Digite o nome do aluno ou o RA de 6 dígitos..."
                  className="w-full pl-10 pr-10 py-3 rounded-2xl bg-[#F5F4EC] dark:bg-[#231A40] text-xs font-medium text-[#1B1136] dark:text-[#F6F4EC]"
                />
                {studentQuery && (
                  <button
                    type="button"
                    aria-label="Limpar busca"
                    onClick={() => setStudentQuery('')}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[#4C3F6E] dark:text-[#B9B0D8] cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              {(() => {
                const needle = studentQuery.trim().toLowerCase();
                const displayStudents =
                  studentSearchResults.length > 0 || needle
                    ? studentSearchResults
                    : students.map((s) => ({
                        id: s.id,
                        ra: s.ra,
                        name: s.name,
                        cohort: s.cohort,
                        adaptiveFormat: s.adaptiveFormat,
                        dailyTargetMinutes: s.dailyTargetMinutes,
                        status: s.status,
                      }));

                if (displayStudents.length === 0) {
                  return (
                    <p className="text-xs text-[#4C3F6E] dark:text-[#B9B0D8] py-2">
                      {needle
                        ? `Nenhum aluno encontrado para "${studentQuery.trim()}".`
                        : 'Nenhum aluno aprovado ainda nesta instituição.'}
                    </p>
                  );
                }

                return (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 max-h-60 overflow-y-auto pr-1">
                    {displayStudents.map((stu) => (
                      <div
                        key={stu.id}
                        className="p-3.5 rounded-2xl bg-[#F5F4EC] dark:bg-[#231A40] flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <p className="font-display text-sm font-bold text-[#1B1136] dark:text-[#F6F4EC] truncate">
                            {stu.name}
                          </p>
                          <p className="text-[11px] font-mono font-semibold text-[#047857] dark:text-[#2EE8C2]">
                            RA {stu.ra}
                            {stu.cohort ? ` · ${stu.cohort}` : ''}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void openStudentRoutineInspector(stu.id)}
                          className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#1B1136] dark:bg-[#D4F842] text-white dark:text-[#182400] text-xs font-bold cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          Abrir
                        </button>
                      </div>
                    ))}
                  </div>
                );
              })()}
            </section>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-7">
          {isStaff && (
            <form
              onSubmit={handleCreateRoutine}
              className="lg:col-span-5 bg-white dark:bg-[#18112D] rounded-3xl border border-[#1B1136]/12 dark:border-white/10 p-6 sm:p-7 space-y-4 h-fit"
            >
              <h2 className="font-display text-xl font-bold text-[#1B1136] dark:text-[#F6F4EC]">
                Propor Rotina ou Tarefa
              </h2>
              <div className="space-y-3">
                <input
                  type="text"
                  required
                  placeholder="Título da atividade"
                  value={rTitle}
                  onChange={(e) => setRTitle(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F4EC] dark:bg-[#231A40] text-xs"
                />
                <div className="grid grid-cols-2 gap-3">
                  <input
                    type="text"
                    required
                    placeholder="Disciplina"
                    value={rSubject}
                    onChange={(e) => setRSubject(e.target.value)}
                    className="px-3.5 py-2.5 rounded-xl bg-[#F5F4EC] dark:bg-[#231A40] text-xs"
                  />
                  <select
                    value={rScope}
                    onChange={(e) => setRScope(e.target.value)}
                    className="px-3.5 py-2.5 rounded-xl bg-[#F5F4EC] dark:bg-[#231A40] text-xs"
                  >
                    <option value="all">Toda a turma</option>
                    {students.map((s) => (
                      <option key={s.id} value={s.id}>
                        Aluno: {s.name} (RA {s.ra})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-3 gap-3">
                  <select
                    value={rDay}
                    onChange={(e) => setRDay(e.target.value as RoutineBlock['day'])}
                    className="px-3 py-2.5 rounded-xl bg-[#F5F4EC] dark:bg-[#231A40] text-xs"
                  >
                    {WEEK_DAYS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                  <input
                    type="time"
                    value={rTime}
                    onChange={(e) => setRTime(e.target.value)}
                    className="px-3 py-2.5 rounded-xl bg-[#F5F4EC] dark:bg-[#231A40] text-xs font-mono"
                  />
                  <input
                    type="number"
                    min={15}
                    max={360}
                    value={rDuration}
                    onChange={(e) => setRDuration(e.target.value)}
                    className="px-3 py-2.5 rounded-xl bg-[#F5F4EC] dark:bg-[#231A40] text-xs font-mono"
                  />
                </div>
                <textarea
                  rows={3}
                  placeholder="Orientações para o aluno..."
                  value={rNotes}
                  onChange={(e) => setRNotes(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F4EC] dark:bg-[#231A40] text-xs"
                />
                <label className="inline-flex items-center gap-2 text-xs font-bold text-[#4C3F6E] dark:text-[#B9B0D8] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rIsTask}
                    onChange={(e) => setRIsTask(e.target.checked)}
                  />
                  Contabilizar conclusão no desenvolvimento
                </label>
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full py-2.5 rounded-xl bg-[#FF5C35] hover:bg-[#E64924] text-white text-xs font-bold cursor-pointer"
              >
                Publicar Rotina
              </button>
            </form>
          )}

          <div
            className={`${
              isStaff ? 'lg:col-span-7' : 'lg:col-span-12'
            } bg-white dark:bg-[#18112D] rounded-3xl border border-[#1B1136]/12 dark:border-white/10 p-6 sm:p-7 space-y-4`}
          >
            <h2 className="font-display text-xl font-bold text-[#1B1136] dark:text-[#F6F4EC]">
              Rotinas &amp; Tarefas Propostas ({visibleRoutines.length})
            </h2>
            {visibleRoutines.length === 0 ? (
              <p className="text-xs text-[#4C3F6E] dark:text-[#B9B0D8] py-8 text-center">
                Nenhuma rotina proposta ainda.
              </p>
            ) : (
              <div className="space-y-3">
                {visibleRoutines.map((item) => {
                  const doneByMe = item.completedByIds.includes(currentMember.id);
                  return (
                    <div
                      key={item.id}
                      className="p-4 rounded-2xl bg-[#F5F4EC] dark:bg-[#231A40] flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                    >
                      <div className="space-y-1">
                        <p className="text-[11px] font-bold text-[#C23013] dark:text-[#FF8566]">
                          {item.subject} · {item.day} · {item.startTime} ({item.durationMin}m) ·{' '}
                          {item.targetLabel}
                        </p>
                        <p className="font-display text-base font-bold text-[#1B1136] dark:text-[#F6F4EC]">
                          {item.title}
                        </p>
                        {item.notes && (
                          <p className="text-xs text-[#4C3F6E] dark:text-[#B9B0D8]">{item.notes}</p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            onAdoptRoutineBlock({
                              day: item.day,
                              startTime: item.startTime,
                              durationMin: item.durationMin,
                              subject: item.subject,
                              title: `[${institution.name}] ${item.title}`,
                              notes: item.notes,
                              accent: 'violet',
                              completed: false,
                            });
                            setBannerMsg(`"${item.title}" adicionada à sua aba Rotinas.`);
                          }}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white dark:bg-[#18112D] border border-[#1B1136]/12 dark:border-white/12 text-xs font-bold cursor-pointer"
                        >
                          <CalendarPlus className="w-3.5 h-3.5" />
                          Adotar na Rotina
                        </button>

                        {currentMember.role === 'student' && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void runAction(() => toggleInstRoutineApi(item.id))}
                            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer ${
                              doneByMe ? 'bg-[#00D4AA] text-[#06241D]' : 'bg-[#1B1136] text-white'
                            }`}
                          >
                            <Check className="w-3.5 h-3.5" />
                            {doneByMe ? 'Concluída' : 'Concluir'}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
          </div>
        </div>
      )}

      {/* SUBTAB 3: QUESTION BANK */}
      {subTab === 'questions' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-7">
          {isStaff && (
            <div className="lg:col-span-5 bg-white dark:bg-[#18112D] rounded-3xl border border-[#1B1136]/12 dark:border-white/10 p-6 sm:p-7 space-y-4 h-fit">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-xl font-bold text-[#1B1136] dark:text-[#F6F4EC]">
                  Banco de Questões
                </h2>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => setQMode('jarvis')}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                      qMode === 'jarvis'
                        ? 'bg-[#7C3AED] text-white'
                        : 'bg-[#F5F4EC] dark:bg-[#231A40]'
                    }`}
                  >
                    Via JARVIS
                  </button>
                  <button
                    type="button"
                    onClick={() => setQMode('manual')}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                      qMode === 'manual'
                        ? 'bg-[#1B1136] dark:bg-[#D4F842] text-white dark:text-[#182400]'
                        : 'bg-[#F5F4EC] dark:bg-[#231A40]'
                    }`}
                  >
                    Manual
                  </button>
                </div>
              </div>

              {qMode === 'jarvis' ? (
                <form onSubmit={handleGenerateJarvisQuestions} className="space-y-3">
                  <input
                    type="text"
                    required
                    placeholder="Disciplina"
                    value={qSubject}
                    onChange={(e) => setQSubject(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F4EC] dark:bg-[#231A40] text-xs"
                  />
                  <input
                    type="text"
                    required
                    placeholder="Tópico"
                    value={qTopic}
                    onChange={(e) => setQTopic(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F4EC] dark:bg-[#231A40] text-xs"
                  />
                  <div className="grid grid-cols-2 gap-3">
                    <select
                      value={qDiff}
                      onChange={(e) => setQDiff(e.target.value as QuestionDifficulty)}
                      className="px-3.5 py-2.5 rounded-xl bg-[#F5F4EC] dark:bg-[#231A40] text-xs"
                    >
                      {DIFFICULTIES.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                    <select
                      value={qJarvisCount}
                      onChange={(e) => setQJarvisCount(e.target.value)}
                      className="px-3.5 py-2.5 rounded-xl bg-[#F5F4EC] dark:bg-[#231A40] text-xs"
                    >
                      {[1, 2, 3, 4, 5].map((n) => (
                        <option key={n} value={n}>
                          {n} questões
                        </option>
                      ))}
                    </select>
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full py-2.5 rounded-xl bg-[#7C3AED] text-white text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                  >
                    {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                    Gerar &amp; Salvar no Banco
                  </button>
                </form>
              ) : (
                <form onSubmit={handleManualQuestion} className="space-y-3">
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      required
                      placeholder="Disciplina"
                      value={qSubject}
                      onChange={(e) => setQSubject(e.target.value)}
                      className="px-3 py-2 rounded-xl bg-[#F5F4EC] dark:bg-[#231A40] text-xs"
                    />
                    <input
                      type="text"
                      required
                      placeholder="Tópico"
                      value={qTopic}
                      onChange={(e) => setQTopic(e.target.value)}
                      className="px-3 py-2 rounded-xl bg-[#F5F4EC] dark:bg-[#231A40] text-xs"
                    />
                  </div>
                  <textarea
                    rows={3}
                    required
                    placeholder="Enunciado..."
                    value={qText}
                    onChange={(e) => setQText(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-[#F5F4EC] dark:bg-[#231A40] text-xs"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      required
                      placeholder="Alt A"
                      value={qOptA}
                      onChange={(e) => setQOptA(e.target.value)}
                      className="px-3 py-2 rounded-xl bg-[#F5F4EC] dark:bg-[#231A40] text-xs"
                    />
                    <input
                      type="text"
                      required
                      placeholder="Alt B"
                      value={qOptB}
                      onChange={(e) => setQOptB(e.target.value)}
                      className="px-3 py-2 rounded-xl bg-[#F5F4EC] dark:bg-[#231A40] text-xs"
                    />
                    <input
                      type="text"
                      required
                      placeholder="Alt C"
                      value={qOptC}
                      onChange={(e) => setQOptC(e.target.value)}
                      className="px-3 py-2 rounded-xl bg-[#F5F4EC] dark:bg-[#231A40] text-xs"
                    />
                    <input
                      type="text"
                      required
                      placeholder="Alt D"
                      value={qOptD}
                      onChange={(e) => setQOptD(e.target.value)}
                      className="px-3 py-2 rounded-xl bg-[#F5F4EC] dark:bg-[#231A40] text-xs"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={qCorrect}
                      onChange={(e) => setQCorrect(Number(e.target.value))}
                      className="px-3 py-2 rounded-xl bg-[#F5F4EC] dark:bg-[#231A40] text-xs"
                    >
                      <option value={0}>Correta: A</option>
                      <option value={1}>Correta: B</option>
                      <option value={2}>Correta: C</option>
                      <option value={3}>Correta: D</option>
                    </select>
                    <select
                      value={qDiff}
                      onChange={(e) => setQDiff(e.target.value as QuestionDifficulty)}
                      className="px-3 py-2 rounded-xl bg-[#F5F4EC] dark:bg-[#231A40] text-xs"
                    >
                      {DIFFICULTIES.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </div>
                  <input
                    type="text"
                    placeholder="Explicação"
                    value={qExplanation}
                    onChange={(e) => setQExplanation(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-[#F5F4EC] dark:bg-[#231A40] text-xs"
                  />
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full py-2.5 rounded-xl bg-[#00D4AA] text-[#06241D] text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    Publicar Questão
                  </button>
                </form>
              )}
            </div>
          )}

          <div
            className={`${
              isStaff ? 'lg:col-span-7' : 'lg:col-span-12'
            } bg-white dark:bg-[#18112D] rounded-3xl border border-[#1B1136]/12 dark:border-white/10 p-6 sm:p-7 space-y-4`}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display text-xl font-bold text-[#1B1136] dark:text-[#F6F4EC]">
                Questões do Banco ({questions.length})
              </h2>
              {currentMember.role === 'student' && questions.length > 0 && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleSubmitSimuladoAttempt}
                  className="px-4 py-2 rounded-xl bg-[#00D4AA] text-[#06241D] text-xs font-bold cursor-pointer"
                >
                  Registrar Simulado nas Notas
                </button>
              )}
            </div>

            {questions.length === 0 ? (
              <p className="text-xs text-[#4C3F6E] dark:text-[#B9B0D8] py-8 text-center">
                Nenhuma questão publicada ainda.
              </p>
            ) : (
              <div className="space-y-4">
                {questions.map((q, idx) => {
                  const chosen = selectedAnswers[q.id];
                  const answered = typeof chosen === 'number';
                  return (
                    <div
                      key={q.id}
                      className="p-5 rounded-2xl bg-[#F5F4EC] dark:bg-[#231A40] space-y-3"
                    >
                      <div className="flex flex-wrap justify-between gap-2 text-[11px] font-bold">
                        <span className="text-[#6D28D9] dark:text-[#B794F4]">
                          #{idx + 1} · {q.subject} · {q.topic} ({q.difficulty})
                        </span>
                        <span className="text-[#4C3F6E] dark:text-[#B9B0D8]">
                          {q.generatedByJarvis ? 'JARVIS' : `Prof. ${q.authorName}`}
                        </span>
                      </div>
                      <p className="text-sm font-bold text-[#1B1136] dark:text-[#F6F4EC]">
                        {q.question}
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {q.options.map((opt, optIdx) => {
                          let cls =
                            'bg-white dark:bg-[#18112D] border-[#1B1136]/10 dark:border-white/10';
                          if (answered) {
                            if (q.correctIndex === optIdx) {
                              cls =
                                'bg-[#E2FBF4] dark:bg-[#0D382E] border-[#00D4AA] text-[#047857] dark:text-[#2EE8C2]';
                            } else if (chosen === optIdx) {
                              cls =
                                'bg-[#FFF0EB] dark:bg-[#3A1914] border-[#FF5C35] text-[#C23013] dark:text-[#FF8566]';
                            }
                          }
                          return (
                            <button
                              key={optIdx}
                              type="button"
                              onClick={() =>
                                setSelectedAnswers((prev) => ({ ...prev, [q.id]: optIdx }))
                              }
                              className={`p-3 rounded-xl border text-left text-xs font-semibold cursor-pointer ${cls}`}
                            >
                              <span className="font-mono font-bold mr-2">
                                {String.fromCharCode(65 + optIdx)})
                              </span>
                              {opt}
                            </button>
                          );
                        })}
                      </div>
                      {answered && q.explanation && (
                        <p className="text-xs text-[#4C3F6E] dark:text-[#B9B0D8] pt-1">
                          <strong>Explicação:</strong> {q.explanation}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUBTAB 4: GRADES & SIMULADOS */}
      {subTab === 'grades' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-7">
          {isStaff && (
            <form
              onSubmit={handleLaunchGrade}
              className="lg:col-span-4 bg-white dark:bg-[#18112D] rounded-3xl border border-[#1B1136]/12 dark:border-white/10 p-6 sm:p-7 space-y-3.5 h-fit"
            >
              <h2 className="font-display text-xl font-bold text-[#1B1136] dark:text-[#F6F4EC]">
                Lançar Nota ou Simulado
              </h2>
              <select
                value={gStudentId}
                onChange={(e) => setGStudentId(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F4EC] dark:bg-[#231A40] text-xs"
              >
                {students.length === 0 && <option value="">Nenhum aluno aprovado ainda...</option>}
                {students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} (RA {s.ra})
                  </option>
                ))}
              </select>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setGKind('nota')}
                  className={`flex-1 py-2 rounded-xl text-xs font-bold cursor-pointer ${
                    gKind === 'nota'
                      ? 'bg-[#1B1136] dark:bg-[#D4F842] text-white dark:text-[#182400]'
                      : 'bg-[#F5F4EC] dark:bg-[#231A40]'
                  }`}
                >
                  Nota Oficial
                </button>
                <button
                  type="button"
                  onClick={() => setGKind('simulado')}
                  className={`flex-1 py-2 rounded-xl text-xs font-bold cursor-pointer ${
                    gKind === 'simulado'
                      ? 'bg-[#7C3AED] text-white'
                      : 'bg-[#F5F4EC] dark:bg-[#231A40]'
                  }`}
                >
                  Simulado
                </button>
              </div>
              <input
                type="text"
                required
                placeholder="Avaliação"
                value={gTitle}
                onChange={(e) => setGTitle(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F4EC] dark:bg-[#231A40] text-xs"
              />
              <input
                type="text"
                required
                placeholder="Disciplina"
                value={gSubject}
                onChange={(e) => setGSubject(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F4EC] dark:bg-[#231A40] text-xs"
              />
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  value={gScore}
                  onChange={(e) => setGScore(e.target.value)}
                  className="px-3 py-2 rounded-xl bg-[#F5F4EC] dark:bg-[#231A40] text-xs font-mono"
                />
                <input
                  type="number"
                  step="0.5"
                  min="1"
                  value={gMaxScore}
                  onChange={(e) => setGMaxScore(e.target.value)}
                  className="px-3 py-2 rounded-xl bg-[#F5F4EC] dark:bg-[#231A40] text-xs font-mono"
                />
              </div>
              <input
                type="text"
                placeholder="Observação"
                value={gNotes}
                onChange={(e) => setGNotes(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F4EC] dark:bg-[#231A40] text-xs"
              />
              <button
                type="submit"
                disabled={busy || students.length === 0}
                className="w-full py-2.5 rounded-xl bg-[#00D4AA] text-[#06241D] text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                Lançar no Boletim
              </button>
            </form>
          )}

          <div
            className={`${
              isStaff ? 'lg:col-span-8' : 'lg:col-span-12'
            } bg-white dark:bg-[#18112D] rounded-3xl border border-[#1B1136]/12 dark:border-white/10 p-6 sm:p-7 space-y-4`}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display text-xl font-bold text-[#1B1136] dark:text-[#F6F4EC]">
                Notas &amp; Simulados ({filteredGrades.length})
              </h2>
              <div className="flex gap-1.5">
                {(['all', 'nota', 'simulado'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setGradeFilter(f)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                      gradeFilter === f
                        ? 'bg-[#1B1136] dark:bg-[#D4F842] text-white dark:text-[#182400]'
                        : 'bg-[#F5F4EC] dark:bg-[#231A40]'
                    }`}
                  >
                    {f === 'all' ? 'Todos' : f === 'nota' ? 'Notas' : 'Simulados'}
                  </button>
                ))}
              </div>
            </div>

            {isStaff && restrictedStudents.length > 0 && (
              <div className="p-3.5 rounded-2xl bg-[#FFF0EB] dark:bg-[#3A1914] text-xs text-[#C23013] dark:text-[#FF8566] flex items-center gap-2 font-semibold">
                <Lock className="w-4 h-4 shrink-0" />
                <span>
                  Privacidade ativa: {restrictedStudents.map((s) => s.name).join(', ')} restringiu a
                  leitura de simulados.
                </span>
              </div>
            )}

            {filteredGrades.length === 0 ? (
              <p className="text-xs text-[#4C3F6E] dark:text-[#B9B0D8] py-8 text-center">
                Nenhuma nota lançada ainda.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#1B1136]/12 dark:border-white/10 text-[#4C3F6E] dark:text-[#B9B0D8]">
                      <th className="pb-2.5 pr-4 font-bold">Aluno</th>
                      <th className="pb-2.5 pr-4 font-bold">Avaliação</th>
                      <th className="pb-2.5 pr-4 font-bold">Tipo</th>
                      <th className="pb-2.5 pr-4 font-bold">Nota</th>
                      <th className="pb-2.5 font-bold">Responsável</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1B1136]/8 dark:divide-white/10">
                    {filteredGrades.map((g) => (
                      <tr key={g.id}>
                        <td className="py-3 pr-4 font-bold text-[#1B1136] dark:text-[#F6F4EC]">
                          {g.studentName}
                        </td>
                        <td className="py-3 pr-4">
                          <p className="font-semibold">{g.title}</p>
                          <p className="text-[11px] text-[#4C3F6E] dark:text-[#B9B0D8]">
                            {g.subject}
                            {g.notes ? ` · ${g.notes}` : ''}
                          </p>
                        </td>
                        <td className="py-3 pr-4 font-bold uppercase text-[11px]">{g.kind}</td>
                        <td className="py-3 pr-4 font-mono tabular-nums font-bold">
                          {g.score} / {g.maxScore}
                        </td>
                        <td className="py-3 text-[#4C3F6E] dark:text-[#B9B0D8]">{g.authorName}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUBTAB 5: STUDENT–PROFESSOR FORUM */}
      {subTab === 'forum' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-7">
          <form
            onSubmit={handleCreatePost}
            className="lg:col-span-4 bg-white dark:bg-[#18112D] rounded-3xl border border-[#1B1136]/12 dark:border-white/10 p-6 sm:p-7 space-y-3.5 h-fit"
          >
            <h2 className="font-display text-xl font-bold text-[#1B1136] dark:text-[#F6F4EC]">
              Abrir Tópico no Fórum
            </h2>
            <input
              type="text"
              required
              placeholder="Disciplina"
              value={fSubject}
              onChange={(e) => setFSubject(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F4EC] dark:bg-[#231A40] text-xs"
            />
            <input
              type="text"
              required
              placeholder="Título da dúvida ou aviso"
              value={fTitle}
              onChange={(e) => setFTitle(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F4EC] dark:bg-[#231A40] text-xs"
            />
            <textarea
              rows={4}
              required
              placeholder="Mensagem para professor / aluno..."
              value={fBody}
              onChange={(e) => setFBody(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F4EC] dark:bg-[#231A40] text-xs"
            />
            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 rounded-xl bg-[#7C3AED] text-white text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <MessageSquare className="w-4 h-4" />
              Publicar Tópico
            </button>
          </form>

          <div className="lg:col-span-8 space-y-4">
            {forumPosts.length === 0 ? (
              <div className="bg-white dark:bg-[#18112D] rounded-3xl border border-[#1B1136]/12 dark:border-white/10 p-10 text-center text-xs text-[#4C3F6E] dark:text-[#B9B0D8]">
                Nenhum tópico publicado ainda. Abra uma dúvida ou aviso ao lado.
              </div>
            ) : (
              forumPosts.map((post) => (
                <ForumPostCard
                  key={post.id}
                  post={post}
                  onReply={async (postId, body) => {
                    await runAction(() => createForumReplyApi(postId, body));
                  }}
                />
              ))
            )}
          </div>
        </div>
      )}

      {isStaff && (
        <StudentRoutineInspectorModal
          open={inspectorOpen}
          loading={loadingStudentRoutine}
          error={inspectorError}
          data={inspectedStudentData}
          onClose={() => setInspectorOpen(false)}
          onRefresh={() => {
            if (inspectedStudentId) {
              void openStudentRoutineInspector(inspectedStudentId);
            }
          }}
        />
      )}
    </div>
  );
}
