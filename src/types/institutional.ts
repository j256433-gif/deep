import type { RoutineBlock, WeekDay } from './study';

export type InstitutionalRole = 'institution_admin' | 'professor' | 'student';
export type InstitutionalPlan = 'Starter' | 'Turma Pro' | 'Campus Full';
export type AdaptiveStudyFormat =
  | 'Simulados Ativos'
  | 'Flashcards & Revisão'
  | 'Resumos & Mapas'
  | 'Blocos Pomodoro';
export type QuestionDifficulty = 'Fácil' | 'Média' | 'Difícil';

export interface PublicInstitutionDirectoryItem {
  id: string;
  rg: string;
  name: string;
  sizeTier: string;
  plan: InstitutionalPlan;
  memberCount: number;
}

export interface AuthSessionUser {
  accountId: string;
  institutionId: string;
  institutionName: string;
  institutionRg: string;
  sizeTier: string;
  plan: InstitutionalPlan;
  ra: string;
  role: InstitutionalRole;
  creatorPosition: string;
  name: string;
  subjectArea: string;
  cohort: string;
  adaptiveFormat: AdaptiveStudyFormat;
  dailyTargetMinutes: number;
  restrictSimuladoScores: boolean;
}

export interface InstitutionProfile {
  id: string;
  rg: string;
  name: string;
  sizeTier: string;
  plan: InstitutionalPlan;
  defaultStudyFormat: AdaptiveStudyFormat;
  dailyTargetMinutes: number;
  welcomeMessage: string;
  ownerAccountId: string;
}

export interface InstitutionMember {
  id: string;
  institutionId: string;
  ra: string;
  role: InstitutionalRole;
  creatorPosition: string;
  name: string;
  subjectArea: string;
  cohort: string;
  status: string;
  adaptiveFormat: AdaptiveStudyFormat;
  dailyTargetMinutes: number;
  restrictSimuladoScores: boolean;
}

export interface AccessRequestItem {
  id: string;
  role: 'professor' | 'student';
  name: string;
  detail: string;
  status: 'pending' | 'approved' | 'rejected';
  generatedRa: string | null;
  createdAt: string;
}

export interface ProposedRoutineItem {
  id: string;
  institutionId: string;
  authorId: string;
  authorName: string;
  targetScope: string;
  targetLabel: string;
  title: string;
  subject: string;
  day: WeekDay;
  startTime: string;
  durationMin: number;
  notes: string;
  isTask: boolean;
  completedByIds: string[];
}

export interface BankQuestionItem {
  id: string;
  institutionId: string;
  authorId: string;
  authorName: string;
  subject: string;
  topic: string;
  difficulty: QuestionDifficulty;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  generatedByJarvis: boolean;
}

export interface InstitutionalGradeRecord {
  id: string;
  institutionId: string;
  studentId: string;
  studentName: string;
  authorId: string;
  authorName: string;
  kind: 'nota' | 'simulado';
  title: string;
  subject: string;
  score: number;
  maxScore: number;
  notes: string;
}

export interface ForumReplyItem {
  id: string;
  postId: string;
  authorId: string;
  authorName: string;
  authorRole: InstitutionalRole;
  body: string;
  createdAt: string;
}

export interface ForumPostItem {
  id: string;
  institutionId: string;
  authorId: string;
  authorName: string;
  authorRole: InstitutionalRole;
  subject: string;
  title: string;
  body: string;
  createdAt: string;
  replies: ForumReplyItem[];
}

export interface InstitutionalDashboardPayload {
  institution: InstitutionProfile;
  currentMember: InstitutionMember;
  members: InstitutionMember[];
  accessRequests: AccessRequestItem[];
  routines: ProposedRoutineItem[];
  questions: BankQuestionItem[];
  grades: InstitutionalGradeRecord[];
  forumPosts: ForumPostItem[];
}

export interface StudentSearchResult {
  id: string;
  ra: string;
  name: string;
  cohort: string;
  adaptiveFormat: AdaptiveStudyFormat;
  dailyTargetMinutes: number;
  status: string;
}

export interface StudentRoutineInspectionPayload {
  student: StudentSearchResult;
  focusGoal: string;
  personalRoutines: RoutineBlock[];
  assignedRoutines: Array<{
    id: string;
    title: string;
    subject: string;
    day: WeekDay;
    startTime: string;
    durationMin: number;
    notes: string;
    isTask: boolean;
    targetLabel: string;
    authorName: string;
    completedByStudent: boolean;
  }>;
}

