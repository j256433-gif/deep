import type {
  FlashcardItem,
  JarvisChatSession,
  RoutineBlock,
  StudyNote,
  StudySource,
  StudySpreadsheet,
  StudyWorkspaceSettings,
} from '../types/study';

export const DEFAULT_SETTINGS: StudyWorkspaceSettings = {
  studentName: 'Estudante',
  focusGoal: 'Cadência e autonomia nos estudos',
  dailyTargetMinutes: 180,
  heroAccent: 'cobalt',
  homeAddress: '',
};

export const DEFAULT_ROUTINES: RoutineBlock[] = [];
export const DEFAULT_SPREADSHEETS: StudySpreadsheet[] = [];
export const DEFAULT_SOURCES: StudySource[] = [];
export const DEFAULT_FLASHCARDS: FlashcardItem[] = [];
export const DEFAULT_NOTES: StudyNote[] = [];
export const DEFAULT_CHATS: JarvisChatSession[] = [];
