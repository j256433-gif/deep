import { useCallback, useEffect, useRef, useState } from 'react';
import { DEFAULT_SETTINGS } from '../data/defaultData';
import { normalizeAccent } from '../lib/accentTheme';
import {
  fetchWorkspaceApi,
  saveWorkspaceApi,
  setInMemorySessionToken,
} from '../services/authClient';
import type { AuthSessionUser } from '../types/institutional';
import type {
  FlashcardItem,
  JarvisChatMessage,
  JarvisChatSession,
  RoutineBlock,
  StudyNote,
  StudySource,
  StudySpreadsheet,
  StudyWorkspaceSettings,
} from '../types/study';

interface WorkspaceSnapshot {
  settings: StudyWorkspaceSettings;
  routines: RoutineBlock[];
  spreadsheets: StudySpreadsheet[];
  sources: StudySource[];
  flashcards: FlashcardItem[];
  notes: StudyNote[];
  chats: JarvisChatSession[];
}

function emptyWorkspace(name = 'Estudante', dailyTargetMinutes = 180): WorkspaceSnapshot {
  return {
    settings: {
      ...DEFAULT_SETTINGS,
      studentName: name || 'Estudante',
      dailyTargetMinutes,
    },
    routines: [],
    spreadsheets: [],
    sources: [],
    flashcards: [],
    notes: [],
    chats: [],
  };
}

export function useStudyWorkspace() {
  const [session, setSession] = useState<AuthSessionUser | null>(null);
  const [authReady] = useState(true);
  const [loadingCloud, setLoadingCloud] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const initial = emptyWorkspace();
  const [settings, setSettings] = useState<StudyWorkspaceSettings>(initial.settings);
  const [routines, setRoutines] = useState<RoutineBlock[]>(initial.routines);
  const [spreadsheets, setSpreadsheets] = useState<StudySpreadsheet[]>(initial.spreadsheets);
  const [sources, setSources] = useState<StudySource[]>(initial.sources);
  const [flashcards, setFlashcards] = useState<FlashcardItem[]>(initial.flashcards);
  const [notes, setNotes] = useState<StudyNote[]>(initial.notes);
  const [chats, setChats] = useState<JarvisChatSession[]>(initial.chats);

  const stateRef = useRef<WorkspaceSnapshot>(initial);
  useEffect(() => {
    stateRef.current = {
      settings,
      routines,
      spreadsheets,
      sources,
      flashcards,
      notes,
      chats,
    };
  }, [settings, routines, spreadsheets, sources, flashcards, notes, chats]);

  const sessionRef = useRef<AuthSessionUser | null>(session);
  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  const pendingSaveRef = useRef<number | null>(null);

  const persistSnapshotNow = useCallback(async (snapshot: WorkspaceSnapshot) => {
    if (!sessionRef.current) return;
    try {
      await saveWorkspaceApi(snapshot);
      setAuthError(null);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Erro ao sincronizar seus dados.');
    }
  }, []);

  const scheduleSave = useCallback(
    (nextSnapshot: WorkspaceSnapshot) => {
      stateRef.current = nextSnapshot;
      if (!sessionRef.current) return;
      if (pendingSaveRef.current) {
        window.clearTimeout(pendingSaveRef.current);
      }
      pendingSaveRef.current = window.setTimeout(() => {
        pendingSaveRef.current = null;
        void persistSnapshotNow(stateRef.current);
      }, 300);
    },
    [persistSnapshotNow]
  );

  const flushPendingSaves = useCallback(() => {
    if (pendingSaveRef.current) {
      window.clearTimeout(pendingSaveRef.current);
      pendingSaveRef.current = null;
      void persistSnapshotNow(stateRef.current);
    }
  }, [persistSnapshotNow]);

  useEffect(() => {
    window.addEventListener('beforeunload', flushPendingSaves);
    return () => window.removeEventListener('beforeunload', flushPendingSaves);
  }, [flushPendingSaves]);

  const loadAccountWorkspace = useCallback(async (userSession: AuthSessionUser) => {
    setLoadingCloud(true);
    setAuthError(null);
    try {
      const data = await fetchWorkspaceApi<Partial<WorkspaceSnapshot>>();
      const clean: WorkspaceSnapshot = {
        settings: data.settings
          ? {
              ...DEFAULT_SETTINGS,
              ...data.settings,
              heroAccent: normalizeAccent(data.settings.heroAccent),
            }
          : emptyWorkspace(userSession.name, userSession.dailyTargetMinutes).settings,
        routines: Array.isArray(data.routines) ? data.routines : [],
        spreadsheets: Array.isArray(data.spreadsheets) ? data.spreadsheets : [],
        sources: Array.isArray(data.sources) ? data.sources : [],
        flashcards: Array.isArray(data.flashcards) ? data.flashcards : [],
        notes: Array.isArray(data.notes) ? data.notes : [],
        chats: Array.isArray(data.chats) ? data.chats : [],
      };
      stateRef.current = clean;
      setSettings(clean.settings);
      setRoutines(clean.routines);
      setSpreadsheets(clean.spreadsheets);
      setSources(clean.sources);
      setFlashcards(clean.flashcards);
      setNotes(clean.notes);
      setChats(clean.chats);
      setSession(userSession);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Falha ao carregar conta.');
    } finally {
      setLoadingCloud(false);
    }
  }, []);

  const signOut = useCallback(async () => {
    flushPendingSaves();
    setInMemorySessionToken(null);
    setSession(null);
    const blank = emptyWorkspace();
    stateRef.current = blank;
    setSettings(blank.settings);
    setRoutines([]);
    setSpreadsheets([]);
    setSources([]);
    setFlashcards([]);
    setNotes([]);
    setChats([]);
    setAuthError(null);
  }, [flushPendingSaves]);

  const updateSettings = useCallback(
    async (next: StudyWorkspaceSettings) => {
      const clean: StudyWorkspaceSettings = {
        studentName: (next.studentName || 'Estudante').trim().slice(0, 80),
        focusGoal: (next.focusGoal || 'Cadência e autonomia nos estudos').trim().slice(0, 200),
        dailyTargetMinutes: Math.max(15, Math.min(720, Math.round(Number(next.dailyTargetMinutes) || 180))),
        heroAccent: normalizeAccent(next.heroAccent),
        homeAddress: (next.homeAddress ?? '').trim().slice(0, 300),
      };
      setSettings(clean);
      scheduleSave({ ...stateRef.current, settings: clean });
    },
    [scheduleSave]
  );

  const saveRoutineBlock = useCallback(
    async (block: RoutineBlock) => {
      const clean: RoutineBlock = {
        ...block,
        accent: normalizeAccent(block.accent),
        locationName: (block.locationName ?? '').slice(0, 150),
        locationAddress: (block.locationAddress ?? '').slice(0, 300),
        travelMode: block.travelMode === 'walking' ? 'walking' : 'driving',
      };
      const next = stateRef.current.routines.some((r) => r.id === clean.id)
        ? stateRef.current.routines.map((r) => (r.id === clean.id ? clean : r))
        : [...stateRef.current.routines, clean];
      setRoutines(next);
      scheduleSave({ ...stateRef.current, routines: next });
    },
    [scheduleSave]
  );

  const replaceAllRoutines = useCallback(
    async (blocks: RoutineBlock[]) => {
      const sanitized = blocks.map((b) => ({
        ...b,
        accent: normalizeAccent(b.accent),
        locationName: (b.locationName ?? '').slice(0, 150),
        locationAddress: (b.locationAddress ?? '').slice(0, 300),
        travelMode: (b.travelMode === 'walking' ? 'walking' : 'driving') as 'driving' | 'walking',
      }));
      setRoutines(sanitized);
      scheduleSave({ ...stateRef.current, routines: sanitized });
    },
    [scheduleSave]
  );

  const deleteRoutineBlock = useCallback(
    async (id: string) => {
      const next = stateRef.current.routines.filter((r) => r.id !== id);
      setRoutines(next);
      scheduleSave({ ...stateRef.current, routines: next });
    },
    [scheduleSave]
  );

  const saveSpreadsheet = useCallback(
    async (sheet: StudySpreadsheet) => {
      const updated: StudySpreadsheet = {
        ...sheet,
        accent: normalizeAccent(sheet.accent),
        updatedAt: new Date().toISOString().slice(0, 10),
      };
      const next = stateRef.current.spreadsheets.some((s) => s.id === updated.id)
        ? stateRef.current.spreadsheets.map((s) => (s.id === updated.id ? updated : s))
        : [updated, ...stateRef.current.spreadsheets];
      setSpreadsheets(next);
      scheduleSave({ ...stateRef.current, spreadsheets: next });
    },
    [scheduleSave]
  );

  const deleteSpreadsheet = useCallback(
    async (id: string) => {
      const next = stateRef.current.spreadsheets.filter((s) => s.id !== id);
      setSpreadsheets(next);
      scheduleSave({ ...stateRef.current, spreadsheets: next });
    },
    [scheduleSave]
  );

  const saveSource = useCallback(
    async (source: StudySource) => {
      const updated: StudySource = {
        ...source,
        updatedAt: new Date().toISOString().slice(0, 10),
      };
      const next = stateRef.current.sources.some((s) => s.id === updated.id)
        ? stateRef.current.sources.map((s) => (s.id === updated.id ? updated : s))
        : [updated, ...stateRef.current.sources];
      setSources(next);
      scheduleSave({ ...stateRef.current, sources: next });
    },
    [scheduleSave]
  );

  const deleteSource = useCallback(
    async (id: string) => {
      const next = stateRef.current.sources.filter((s) => s.id !== id);
      setSources(next);
      scheduleSave({ ...stateRef.current, sources: next });
    },
    [scheduleSave]
  );

  const saveFlashcard = useCallback(
    async (card: FlashcardItem) => {
      const clean: FlashcardItem = { ...card, accent: normalizeAccent(card.accent) };
      const next = stateRef.current.flashcards.some((c) => c.id === clean.id)
        ? stateRef.current.flashcards.map((c) => (c.id === clean.id ? clean : c))
        : [clean, ...stateRef.current.flashcards];
      setFlashcards(next);
      scheduleSave({ ...stateRef.current, flashcards: next });
    },
    [scheduleSave]
  );

  const addFlashcardsBatch = useCallback(
    async (cards: FlashcardItem[]) => {
      const cleanCards = cards.map((c) => ({ ...c, accent: normalizeAccent(c.accent) }));
      const next = [...cleanCards, ...stateRef.current.flashcards];
      setFlashcards(next);
      scheduleSave({ ...stateRef.current, flashcards: next });
    },
    [scheduleSave]
  );

  const deleteFlashcard = useCallback(
    async (id: string) => {
      const next = stateRef.current.flashcards.filter((c) => c.id !== id);
      setFlashcards(next);
      scheduleSave({ ...stateRef.current, flashcards: next });
    },
    [scheduleSave]
  );

  const saveNote = useCallback(
    async (note: StudyNote) => {
      const updated: StudyNote = {
        ...note,
        accent: normalizeAccent(note.accent),
        updatedAt: new Date().toISOString().slice(0, 10),
      };
      const next = stateRef.current.notes.some((n) => n.id === updated.id)
        ? stateRef.current.notes.map((n) => (n.id === updated.id ? updated : n))
        : [updated, ...stateRef.current.notes];
      setNotes(next);
      scheduleSave({ ...stateRef.current, notes: next });
    },
    [scheduleSave]
  );

  const deleteNote = useCallback(
    async (id: string) => {
      const next = stateRef.current.notes.filter((n) => n.id !== id);
      setNotes(next);
      scheduleSave({ ...stateRef.current, notes: next });
    },
    [scheduleSave]
  );

  const saveChat = useCallback(
    async (chat: JarvisChatSession) => {
      const updated: JarvisChatSession = {
        ...chat,
        updatedAt: new Date().toISOString().slice(0, 10),
      };
      const next = stateRef.current.chats.some((c) => c.id === updated.id)
        ? stateRef.current.chats.map((c) => (c.id === updated.id ? updated : c))
        : [updated, ...stateRef.current.chats];
      setChats(next);
      scheduleSave({ ...stateRef.current, chats: next });
    },
    [scheduleSave]
  );

  const appendChatMessage = useCallback(
    async (
      chatId: string,
      message: JarvisChatMessage,
      newTitle?: string,
      newTopic?: string
    ) => {
      const current = stateRef.current.chats;
      const target = current.find((c) => c.id === chatId);
      const nextChat: JarvisChatSession = target
        ? {
            ...target,
            title: newTitle ?? target.title,
            topic: newTopic ?? target.topic,
            messages: [...target.messages, message].slice(-80),
            updatedAt: new Date().toISOString().slice(0, 10),
          }
        : {
            id: chatId,
            title: newTitle ?? 'Novo chat',
            topic: newTopic ?? 'Estudo Geral',
            messages: [message],
            updatedAt: new Date().toISOString().slice(0, 10),
          };
      const next = target
        ? current.map((c) => (c.id === chatId ? nextChat : c))
        : [nextChat, ...current];
      setChats(next);
      scheduleSave({ ...stateRef.current, chats: next });
    },
    [scheduleSave]
  );

  const deleteChat = useCallback(
    async (id: string) => {
      const next = stateRef.current.chats.filter((c) => c.id !== id);
      setChats(next);
      scheduleSave({ ...stateRef.current, chats: next });
    },
    [scheduleSave]
  );

  return {
    session,
    authReady,
    loadingCloud,
    authError,
    loadAccountWorkspace,
    signOut,
    flushPendingSaves,
    settings,
    updateSettings,
    routines,
    saveRoutineBlock,
    replaceAllRoutines,
    deleteRoutineBlock,
    spreadsheets,
    saveSpreadsheet,
    deleteSpreadsheet,
    sources,
    saveSource,
    deleteSource,
    flashcards,
    saveFlashcard,
    addFlashcardsBatch,
    deleteFlashcard,
    notes,
    saveNote,
    deleteNote,
    chats,
    saveChat,
    appendChatMessage,
    deleteChat,
  };
}
