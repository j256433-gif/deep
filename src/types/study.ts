export type AccentColor = 'navy' | 'pink' | 'cobalt' | 'coral' | 'violet' | 'lime';

export type WeekDay =
  | 'Segunda'
  | 'Terça'
  | 'Quarta'
  | 'Quinta'
  | 'Sexta'
  | 'Sábado'
  | 'Domingo';

export const WEEK_DAYS: WeekDay[] = [
  'Segunda',
  'Terça',
  'Quarta',
  'Quinta',
  'Sexta',
  'Sábado',
  'Domingo',
];

export interface RoutineBlock {
  id: string;
  day: WeekDay;
  startTime: string;
  durationMin: number;
  subject: string;
  title: string;
  notes: string;
  accent: AccentColor;
  completed: boolean;
  locationName?: string;
  locationAddress?: string;
  travelMode?: 'driving' | 'walking';
}

export type ColumnType = 'text' | 'number' | 'status' | 'date' | 'formula';

export interface SheetColumn {
  id: string;
  name: string;
  type: ColumnType;
  width?: number;
}

export type CellNumberFormat = 'auto' | 'number' | 'percent' | 'currency';

export interface SheetCell {
  value: string;
  accent?: AccentColor | 'none';
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  align?: 'left' | 'center' | 'right';
  format?: CellNumberFormat;
  decimals?: number;
  bgColor?: string;
  textColor?: string;
}

export interface SheetRow {
  id: string;
  cells: Record<string, SheetCell>;
}

export interface StudySpreadsheet {
  id: string;
  title: string;
  description: string;
  accent: AccentColor;
  columns: SheetColumn[];
  rows: SheetRow[];
  updatedAt: string;
  googleSheetUrl?: string;
  gradingSummary?: string;
}

export interface StudySource {
  id: string;
  title: string;
  type: 'pdf' | 'image' | 'text';
  mimeType?: string;
  summary: string;
  extractedContent: string;
  previewDataUrl?: string;
  selected: boolean;
  updatedAt: string;
}

export interface FlashcardItem {
  id: string;
  subject: string;
  front: string;
  back: string;
  hint: string;
  accent: AccentColor;
  mastered: boolean;
}

export interface StudyNote {
  id: string;
  title: string;
  subject: string;
  content: string;
  accent: AccentColor;
  updatedAt: string;
}

export interface QuizQuestion {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface StudyWorkspaceSettings {
  studentName: string;
  focusGoal: string;
  dailyTargetMinutes: number;
  heroAccent: AccentColor;
  homeAddress?: string;
}

export interface JarvisChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  createdAt: string;
}

export interface JarvisChatSession {
  id: string;
  title: string;
  topic: string;
  messages: JarvisChatMessage[];
  updatedAt: string;
}
