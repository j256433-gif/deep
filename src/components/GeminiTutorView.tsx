import { useEffect, useRef, useState } from 'react';
import {
  AlignLeft,
  BookOpen,
  Check,
  CheckCircle2,
  FileText,
  FlipHorizontal2,
  Image as ImageIcon,
  Loader2,
  MessageSquare,
  Pencil,
  Plus,
  Send,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { ACCENT_KEYS, ACCENT_THEMES, normalizeAccent } from '../lib/accentTheme';
import type {
  FlashcardItem,
  JarvisChatMessage,
  JarvisChatSession,
  QuizQuestion,
  RoutineBlock,
  StudyNote,
  StudySource,
} from '../types/study';

interface GeminiTutorViewProps {
  initialTopic?: string;
  routines: RoutineBlock[];
  sources: StudySource[];
  onSaveSource: (source: StudySource) => Promise<void> | void;
  onDeleteSource: (id: string) => Promise<void> | void;
  flashcards: FlashcardItem[];
  notes: StudyNote[];
  chats: JarvisChatSession[];
  onSaveChat: (chat: JarvisChatSession) => Promise<void> | void;
  onAppendChatMessage: (
    chatId: string,
    message: JarvisChatMessage,
    nextTitle?: string,
    nextTopic?: string
  ) => Promise<void> | void;
  onDeleteChat: (id: string) => Promise<void> | void;
  onSaveFlashcard: (card: FlashcardItem) => Promise<void> | void;
  onAddFlashcardsBatch: (cards: FlashcardItem[]) => Promise<void> | void;
  onDeleteFlashcard: (id: string) => Promise<void> | void;
  onSaveNote: (note: StudyNote) => Promise<void> | void;
  onDeleteNote: (id: string) => Promise<void> | void;
}

type TutorMode = 'chat' | 'explain' | 'flashcards' | 'quiz';

const DRAFTS_STORAGE_KEY = 'deep_deep_deep_jarvis_drafts_v1';
const ACTIVE_CHAT_STORAGE_KEY = 'deep_deep_deep_active_chat_v1';

interface JarvisDrafts {
  mode: TutorMode;
  topic: string;
  explainStyle: 'explain' | 'summary';
  explainOutput: string;
  quizQuestions: QuizQuestion[];
  selectedAnswers: Record<number, number>;
}

function readDrafts(): Partial<JarvisDrafts> {
  try {
    const raw = localStorage.getItem(DRAFTS_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Partial<JarvisDrafts>) : {};
  } catch {
    return {};
  }
}

async function createCompactImagePreview(dataUrl: string, maxWidth = 220): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxWidth / Math.max(1, img.width));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve('');
        return;
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL('image/jpeg', 0.65));
    };
    img.onerror = () => resolve('');
    img.src = dataUrl;
  });
}

export function GeminiTutorView({
  initialTopic,
  routines,
  sources,
  onSaveSource,
  onDeleteSource,
  flashcards,
  notes,
  chats,
  onSaveChat,
  onAppendChatMessage,
  onDeleteChat,
  onSaveFlashcard,
  onAddFlashcardsBatch,
  onDeleteFlashcard,
  onSaveNote,
  onDeleteNote,
}: GeminiTutorViewProps) {
  const initialDrafts = readDrafts();

  const [mode, setMode] = useState<TutorMode>(initialDrafts.mode ?? 'chat');
  const [topic, setTopic] = useState(initialTopic ?? initialDrafts.topic ?? '');
  const [promptInput, setPromptInput] = useState('');
  const [attachRoutineContext, setAttachRoutineContext] = useState(true);
  const [loading, setLoading] = useState(false);
  const [loadingChats, setLoadingChats] = useState<Record<string, boolean>>({});
  const [error, setError] = useState<string | null>(null);

  const [activeChatId, setActiveChatId] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(ACTIVE_CHAT_STORAGE_KEY);
      if (saved && chats.some((c) => c.id === saved)) return saved;
    } catch {
      // Ignore storage errors
    }
    return chats[0]?.id ?? '';
  });
  const [renamingChatId, setRenamingChatId] = useState<string | null>(null);
  const [renameChatValue, setRenameChatValue] = useState('');

  useEffect(() => {
    if (!chats.some((c) => c.id === activeChatId) && chats[0]) {
      setActiveChatId(chats[0].id);
    }
  }, [chats, activeChatId]);

  useEffect(() => {
    try {
      if (activeChatId) {
        localStorage.setItem(ACTIVE_CHAT_STORAGE_KEY, activeChatId);
      }
    } catch {
      // Ignore storage errors
    }
  }, [activeChatId]);

  const activeChat = chats.find((c) => c.id === activeChatId) ?? chats[0];
  const isCurrentChatLoading = activeChat ? Boolean(loadingChats[activeChat.id]) : false;

  const pdfInputRef = useRef<HTMLInputElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const [ingestingSource, setIngestingSource] = useState(false);
  const [sourceError, setSourceError] = useState<string | null>(null);
  const [showTextSourceModal, setShowTextSourceModal] = useState(false);
  const [textSourceTitle, setTextSourceTitle] = useState('');
  const [textSourceBody, setTextSourceBody] = useState('');
  const [expandedSourceId, setExpandedSourceId] = useState<string | null>(null);

  const [explainStyle, setExplainStyle] = useState<'explain' | 'summary'>(
    initialDrafts.explainStyle ?? 'explain'
  );
  const [explainOutput, setExplainOutput] = useState<string>(initialDrafts.explainOutput ?? '');

  const [flippedIds, setFlippedIds] = useState<Record<string, boolean>>({});
  const [editingCardId, setEditingCardId] = useState<string | null>(null);
  const [newCardFront, setNewCardFront] = useState('');
  const [newCardBack, setNewCardBack] = useState('');
  const [newCardSubject, setNewCardSubject] = useState('');
  const [showManualCard, setShowManualCard] = useState(false);

  const [quizQuestions, setQuizQuestions] = useState<QuizQuestion[]>(
    Array.isArray(initialDrafts.quizQuestions) ? initialDrafts.quizQuestions : []
  );
  const [selectedAnswers, setSelectedAnswers] = useState<Record<number, number>>(
    initialDrafts.selectedAnswers ?? {}
  );

  useEffect(() => {
    try {
      const payload: JarvisDrafts = {
        mode,
        topic,
        explainStyle,
        explainOutput,
        quizQuestions,
        selectedAnswers,
      };
      localStorage.setItem(DRAFTS_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota errors
    }
  }, [mode, topic, explainStyle, explainOutput, quizQuestions, selectedAnswers]);

  const [activeNoteId, setActiveNoteId] = useState<string | null>(notes[0]?.id ?? null);
  const notesSectionRef = useRef<HTMLElement>(null);
  const chatScrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (initialTopic) {
      setTopic(initialTopic);
      setPromptInput(`Me ajude a estudar e revisar: ${initialTopic}`);
    }
  }, [initialTopic]);

  useEffect(() => {
    if (chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [activeChat?.messages.length, isCurrentChatLoading]);

  const activeSources = sources.filter((s) => s.selected);

  const routineContextText = attachRoutineContext
    ? routines
        .slice(0, 6)
        .map((r) => `${r.day} ${r.startTime}: ${r.subject} (${r.title})`)
        .join('; ')
    : '';

  const buildSourcesPayload = () =>
    activeSources.map((s) => ({
      title: s.title,
      type: s.type,
      extractedContent: s.extractedContent,
    }));

  const handleCreateNewChat = async () => {
    const newId = `chat-${Date.now()}`;
    const newChat: JarvisChatSession = {
      id: newId,
      title: 'Novo chat',
      topic: topic.trim() || 'Estudo Geral',
      messages: [
        {
          id: `msg-${Date.now()}`,
          role: 'model',
          text: 'Novo chat iniciado! Mande sua dúvida.',
          createdAt: new Date().toISOString(),
        },
      ],
      updatedAt: new Date().toISOString().slice(0, 10),
    };
    setActiveChatId(newId);
    setError(null);
    await onSaveChat(newChat);
  };

  const handleConfirmRenameChat = async (chat: JarvisChatSession) => {
    const trimmed = renameChatValue.trim();
    if (trimmed) {
      await onSaveChat({ ...chat, title: trimmed });
    }
    setRenamingChatId(null);
  };

  const handleFileUpload = async (file: File, kind: 'pdf' | 'image') => {
    if (file.size > 10 * 1024 * 1024) {
      setSourceError('Máximo 10 MB.');
      return;
    }

    setIngestingSource(true);
    setSourceError(null);

    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result ?? ''));
        reader.onerror = () => reject(new Error('Falha ao ler arquivo.'));
        reader.readAsDataURL(file);
      });

      const base64Data = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
      const mimeType = file.type || (kind === 'pdf' ? 'application/pdf' : 'image/jpeg');
      const title = file.name.replace(/\.[^/.]+$/, '').slice(0, 120) || 'Fonte';

      const res = await fetch('/api/jarvis/ingest-source', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          type: kind,
          mimeType,
          base64Data,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao processar fonte.');

      const previewDataUrl = kind === 'image' ? await createCompactImagePreview(dataUrl) : undefined;

      await onSaveSource({
        id: `src-${Date.now()}`,
        title,
        type: kind,
        mimeType,
        summary: String(data.summary || 'Fonte processada.'),
        extractedContent: String(data.extractedContent || ''),
        previewDataUrl,
        selected: true,
        updatedAt: new Date().toISOString().slice(0, 10),
      });
    } catch (err) {
      setSourceError(err instanceof Error ? err.message : 'Erro ao adicionar fonte.');
    } finally {
      setIngestingSource(false);
    }
  };

  const handleAddTextSource = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!textSourceTitle.trim() || !textSourceBody.trim() || ingestingSource) return;

    setIngestingSource(true);
    setSourceError(null);

    try {
      const res = await fetch('/api/jarvis/ingest-source', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: textSourceTitle.trim(),
          type: 'text',
          rawText: textSourceBody.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao resumir texto.');

      await onSaveSource({
        id: `src-${Date.now()}`,
        title: textSourceTitle.trim(),
        type: 'text',
        mimeType: 'text/plain',
        summary: String(data.summary || textSourceBody.trim().slice(0, 140)),
        extractedContent: String(data.extractedContent || textSourceBody.trim()),
        selected: true,
        updatedAt: new Date().toISOString().slice(0, 10),
      });

      setTextSourceTitle('');
      setTextSourceBody('');
      setShowTextSourceModal(false);
    } catch (err) {
      setSourceError(err instanceof Error ? err.message : 'Falha ao salvar texto.');
    } finally {
      setIngestingSource(false);
    }
  };

  const handleChatSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const message = promptInput.trim();
    if (!message || isCurrentChatLoading) return;

    const currentChat = activeChat;
    const targetChatId = currentChat ? currentChat.id : `chat-${Date.now()}`;
    if (!currentChat) {
      setActiveChatId(targetChatId);
    }

    const isFirstUserPrompt = !currentChat || !currentChat.messages.some((m) => m.role === 'user');
    const isDefaultTitle =
      !currentChat ||
      currentChat.title === 'Novo chat' ||
      currentChat.title === 'Conversa inicial com JARVIS';
    const autoTitle =
      isFirstUserPrompt && isDefaultTitle
        ? message.slice(0, 46) + (message.length > 46 ? '…' : '')
        : undefined;

    const userMessage: JarvisChatMessage = {
      id: `msg-u-${Date.now()}`,
      role: 'user',
      text: message,
      createdAt: new Date().toISOString(),
    };

    const historyBeforePrompt = currentChat
      ? currentChat.messages.map((m) => ({
          role: m.role,
          text: m.text,
        }))
      : [];

    setPromptInput('');
    setError(null);
    setLoadingChats((prev) => ({ ...prev, [targetChatId]: true }));

    await onAppendChatMessage(
      targetChatId,
      userMessage,
      autoTitle,
      topic.trim() || currentChat?.topic || 'Estudo Geral'
    );

    try {
      const res = await fetch('/api/jarvis/study', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'chat',
          topic: topic || currentChat?.topic || 'Estudo Geral',
          prompt: message,
          context: routineContextText,
          history: historyBeforePrompt,
          sources: buildSourcesPayload(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao conversar com o JARVIS.');

      const modelMessage: JarvisChatMessage = {
        id: `msg-m-${Date.now()}`,
        role: 'model',
        text: data.text || '',
        createdAt: new Date().toISOString(),
      };

      await onAppendChatMessage(targetChatId, modelMessage);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao consultar o JARVIS.');
    } finally {
      setLoadingChats((prev) => ({ ...prev, [targetChatId]: false }));
    }
  };

  const handleExplainSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if ((!topic.trim() && !promptInput.trim() && activeSources.length === 0) || loading) return;
    setLoading(true);
    setError(null);

    try {
      const res = await fetch('/api/jarvis/study', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: explainStyle,
          topic: topic || promptInput || activeSources[0]?.title || 'Fontes Selecionadas',
          prompt:
            promptInput ||
            (topic
              ? `Explique de forma completa o tema: ${topic}`
              : 'Crie um guia estruturado integrando as fontes selecionadas.'),
          context: routineContextText,
          sources: buildSourcesPayload(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao gerar explicação.');
      setExplainOutput(data.text || '');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao consultar o JARVIS.');
    } finally {
      setLoading(false);
    }
  };

  const handleSaveExplainAsNote = async () => {
    if (!explainOutput.trim()) return;
    const id = `note-${Date.now()}`;
    await onSaveNote({
      id,
      title: topic.trim() || 'Resumo JARVIS',
      subject: topic.trim() || 'Estudo Geral',
      content: explainOutput,
      accent: 'violet',
      updatedAt: new Date().toISOString().slice(0, 10),
    });
    setActiveNoteId(id);
    notesSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };

  const handleGenerateFlashcards = async (e: React.FormEvent) => {
    e.preventDefault();
    if ((!topic.trim() && !promptInput.trim() && activeSources.length === 0) || loading) return;
    setLoading(true);
    setError(null);

    try {
      const res = await fetch('/api/jarvis/study', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'flashcards',
          topic: topic || promptInput || activeSources[0]?.title || 'Fontes Ativas',
          prompt:
            promptInput || topic || 'Gere flashcards de revisão com base nas fontes selecionadas.',
          context: routineContextText,
          sources: buildSourcesPayload(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao gerar flashcards.');

      const generated: FlashcardItem[] = (Array.isArray(data.cards) ? data.cards : []).map(
        (c: { front?: string; back?: string; hint?: string }, idx: number) => ({
          id: `fc-ai-${Date.now()}-${idx}`,
          subject: topic.trim() || activeSources[0]?.title || 'Revisão JARVIS',
          front: String(c.front ?? ''),
          back: String(c.back ?? ''),
          hint: String(c.hint ?? ''),
          accent: ACCENT_KEYS[idx % ACCENT_KEYS.length],
          mastered: false,
        })
      );

      await onAddFlashcardsBatch(generated);
      setPromptInput('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao gerar flashcards.');
    } finally {
      setLoading(false);
    }
  };

  const handleCreateManualCard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCardFront.trim() || !newCardBack.trim()) return;
    await onSaveFlashcard({
      id: `fc-${Date.now()}`,
      subject: newCardSubject.trim() || 'Estudo Geral',
      front: newCardFront.trim(),
      back: newCardBack.trim(),
      hint: '',
      accent: 'cobalt',
      mastered: false,
    });
    setNewCardFront('');
    setNewCardBack('');
    setNewCardSubject('');
    setShowManualCard(false);
  };

  const handleGenerateQuiz = async (e: React.FormEvent) => {
    e.preventDefault();
    if ((!topic.trim() && !promptInput.trim() && activeSources.length === 0) || loading) return;
    setLoading(true);
    setError(null);
    setSelectedAnswers({});

    try {
      const res = await fetch('/api/jarvis/study', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'quiz',
          topic: topic || promptInput || activeSources[0]?.title || 'Fontes Ativas',
          prompt:
            promptInput || topic || 'Crie um simulado baseado nas fontes selecionadas.',
          context: routineContextText,
          sources: buildSourcesPayload(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao gerar simulado.');
      setQuizQuestions(Array.isArray(data.questions) ? data.questions : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao gerar simulado.');
    } finally {
      setLoading(false);
    }
  };

  const activeNote = notes.find((n) => n.id === activeNoteId) ?? notes[0];

  return (
    <div className="space-y-9">
      {/* Header & Mode Switcher */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-[#6D28D9] dark:text-[#B794F4]">
            JARVIS · NotebookLM
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#1B1136] dark:text-[#F6F4EC] mt-1">
            Estúdio JARVIS
          </h1>
          <p className="text-sm text-[#4C3F6E] dark:text-[#B9B0D8] mt-1">
            Fontes, chats salvos, flashcards e simulados.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-white dark:bg-[#18112D] rounded-xl border border-[#1B1136]/10 dark:border-white/10 overflow-x-auto">
          {(
            [
              { id: 'chat', label: 'Chat' },
              { id: 'explain', label: 'Explicação' },
              { id: 'flashcards', label: 'Flashcards' },
              { id: 'quiz', label: 'Simulado' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setMode(tab.id);
                setError(null);
              }}
              className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                mode === tab.id
                  ? 'bg-[#7C3AED] text-white'
                  : 'text-[#4C3F6E] dark:text-[#B9B0D8] hover:text-[#1B1136] dark:hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* NotebookLM 2-Column Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* LEFT PANEL: NotebookLM */}
        <aside className="lg:col-span-4 bg-white dark:bg-[#18112D] rounded-3xl border border-[#1B1136]/10 dark:border-white/10 p-7 space-y-6">
          <div>
            <h2 className="font-display text-2xl font-bold tracking-tight text-[#1B1136] dark:text-[#F6F4EC]">
              NotebookLM
            </h2>
            <p className="text-xs text-[#4C3F6E] dark:text-[#B9B0D8] mt-1 tabular-nums">
              {activeSources.length} de {sources.length} ativas
            </p>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <input
              ref={pdfInputRef}
              type="file"
              accept="application/pdf"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleFileUpload(f, 'pdf');
                e.target.value = '';
              }}
            />
            <input
              ref={imageInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleFileUpload(f, 'image');
                e.target.value = '';
              }}
            />

            <button
              type="button"
              disabled={ingestingSource}
              onClick={() => pdfInputRef.current?.click()}
              className="flex flex-col items-center justify-center gap-1.5 py-3 px-2 rounded-2xl bg-[#E2FBF4] dark:bg-[#0D382E] text-[#047857] dark:text-[#2EE8C2] text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              <FileText className="w-4 h-4" />
              <span>PDF</span>
            </button>

            <button
              type="button"
              disabled={ingestingSource}
              onClick={() => imageInputRef.current?.click()}
              className="flex flex-col items-center justify-center gap-1.5 py-3 px-2 rounded-2xl bg-[#FFF0EB] dark:bg-[#3A1914] text-[#C23013] dark:text-[#FF8566] text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              <ImageIcon className="w-4 h-4" />
              <span>Foto</span>
            </button>

            <button
              type="button"
              disabled={ingestingSource}
              onClick={() => setShowTextSourceModal((v) => !v)}
              className="flex flex-col items-center justify-center gap-1.5 py-3 px-2 rounded-2xl bg-[#F1EBFF] dark:bg-[#2A1B4E] text-[#6D28D9] dark:text-[#B794F4] text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              <AlignLeft className="w-4 h-4" />
              <span>Texto</span>
            </button>
          </div>

          {ingestingSource && (
            <div className="flex items-center gap-2.5 p-3 rounded-2xl bg-[#F4FCE0] dark:bg-[#232D0D] text-xs font-bold text-[#3F6212] dark:text-[#D4F842]">
              <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              <span>Lendo fonte...</span>
            </div>
          )}

          {sourceError && (
            <div className="p-3 rounded-2xl bg-[#FFF0EB] dark:bg-[#3A1914] text-xs font-bold text-[#C23013] dark:text-[#FF8566]">
              {sourceError}
            </div>
          )}

          {showTextSourceModal && (
            <form
              onSubmit={handleAddTextSource}
              className="p-4 rounded-2xl bg-[#F5F4EC] dark:bg-[#231A40] border border-[#1B1136]/10 dark:border-white/10 space-y-3"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#1B1136] dark:text-[#F6F4EC]">Nova fonte</span>
                <button
                  type="button"
                  onClick={() => setShowTextSourceModal(false)}
                  aria-label="Fechar"
                  className="text-[#4C3F6E] dark:text-[#B9B0D8] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <input
                type="text"
                required
                value={textSourceTitle}
                onChange={(e) => setTextSourceTitle(e.target.value)}
                placeholder="Título"
                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#18112D] border border-[#1B1136]/10 dark:border-white/10 text-xs text-[#1B1136] dark:text-[#F6F4EC]"
              />
              <textarea
                rows={4}
                required
                value={textSourceBody}
                onChange={(e) => setTextSourceBody(e.target.value)}
                placeholder="Cole o texto..."
                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#18112D] border border-[#1B1136]/10 dark:border-white/10 text-xs text-[#1B1136] dark:text-[#F6F4EC]"
              />
              <button
                type="submit"
                disabled={ingestingSource}
                className="w-full py-2 rounded-xl bg-[#7C3AED] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                Adicionar
              </button>
            </form>
          )}

          <div className="space-y-2.5 max-h-[540px] overflow-y-auto pr-0.5">
            {sources.length === 0 ? (
              <div className="py-8 px-4 text-center rounded-2xl bg-[#F5F4EC] dark:bg-[#231A40] text-xs text-[#4C3F6E] dark:text-[#B9B0D8]">
                Adicione PDFs, fotos ou textos.
              </div>
            ) : (
              sources.map((src) => {
                const isExpanded = expandedSourceId === src.id;
                return (
                  <div
                    key={src.id}
                    className={`rounded-2xl border p-3.5 transition-colors ${
                      src.selected
                        ? 'bg-[#F5F4EC] dark:bg-[#231A40] border-[#7C3AED]/35'
                        : 'bg-white dark:bg-[#18112D] border-[#1B1136]/10 dark:border-white/10 opacity-75'
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      <input
                        type="checkbox"
                        checked={src.selected}
                        aria-label={`Selecionar fonte ${src.title}`}
                        onChange={() => void onSaveSource({ ...src, selected: !src.selected })}
                        className="mt-1 rounded accent-[#7C3AED] cursor-pointer shrink-0"
                      />

                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => setExpandedSourceId(isExpanded ? null : src.id)}
                            className="flex items-center gap-1.5 text-left min-w-0 cursor-pointer"
                          >
                            {src.type === 'pdf' && (
                              <FileText className="w-3.5 h-3.5 text-[#00B894] shrink-0" />
                            )}
                            {src.type === 'image' && (
                              <ImageIcon className="w-3.5 h-3.5 text-[#FF5C35] shrink-0" />
                            )}
                            {src.type === 'text' && (
                              <AlignLeft className="w-3.5 h-3.5 text-[#7C3AED] shrink-0" />
                            )}
                            <span className="text-xs font-bold text-[#1B1136] dark:text-[#F6F4EC] truncate">
                              {src.title}
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() => void onDeleteSource(src.id)}
                            aria-label={`Remover fonte ${src.title}`}
                            className="p-1 rounded-lg text-[#7E70A0] hover:text-[#C23013] cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        {src.previewDataUrl && (
                          <img
                            src={src.previewDataUrl}
                            alt={src.title}
                            className="mt-2 w-full h-24 object-cover rounded-xl border border-[#1B1136]/10 dark:border-white/10"
                          />
                        )}

                        <p className="text-[11px] text-[#4C3F6E] dark:text-[#B9B0D8] leading-relaxed mt-1.5">
                          {src.summary}
                        </p>

                        {isExpanded && src.extractedContent && (
                          <div className="mt-2.5 p-2.5 rounded-xl bg-white dark:bg-[#18112D] border border-[#1B1136]/10 dark:border-white/10 text-[11px] text-[#1B1136] dark:text-[#F6F4EC] max-h-40 overflow-y-auto whitespace-pre-wrap leading-relaxed">
                            {src.extractedContent}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </aside>

        {/* RIGHT MAIN COLUMN */}
        <div className="lg:col-span-8 space-y-8">
          <div className="bg-white dark:bg-[#18112D] rounded-3xl border border-[#1B1136]/10 dark:border-white/10 p-7 sm:p-9 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#1B1136]/10 dark:border-white/10">
              <input
                type="text"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="Tema ou disciplina (ex: Circuitos I, Cálculo II)"
                className="flex-1 px-3.5 py-2.5 rounded-xl bg-[#F5F4EC] dark:bg-[#231A40] border border-[#1B1136]/10 dark:border-white/10 text-sm text-[#1B1136] dark:text-[#F6F4EC] focus:outline-none focus:ring-2 focus:ring-[#7C3AED]"
              />
              <label className="inline-flex items-center gap-2 text-xs font-bold text-[#4C3F6E] dark:text-[#B9B0D8] cursor-pointer shrink-0">
                <input
                  type="checkbox"
                  checked={attachRoutineContext}
                  onChange={(e) => setAttachRoutineContext(e.target.checked)}
                  className="rounded accent-[#7C3AED]"
                />
                Usar rotina
              </label>
            </div>

            {activeSources.length > 0 && (
              <div className="flex items-center justify-between gap-3 px-4 py-2.5 rounded-2xl bg-[#F1EBFF] dark:bg-[#2A1B4E] text-xs text-[#1B1136] dark:text-[#F6F4EC]">
                <span>
                  <strong className="font-bold text-[#6D28D9] dark:text-[#B794F4] tabular-nums">
                    {activeSources.length} {activeSources.length === 1 ? 'fonte ativa' : 'fontes ativas'}
                  </strong>
                  : {activeSources.map((s) => s.title).slice(0, 3).join(', ')}
                </span>
              </div>
            )}

            {error && (
              <div className="p-4 rounded-2xl bg-[#FFF0EB] dark:bg-[#3A1914] text-xs font-bold text-[#C23013] dark:text-[#FF8566]">
                {error}
              </div>
            )}

            {/* MODE: CHAT JARVIS */}
            {mode === 'chat' && (
              <div className="space-y-4">
                <div className="flex items-center gap-2 pb-3 border-b border-[#1B1136]/10 dark:border-white/10 overflow-x-auto">
                  <button
                    type="button"
                    onClick={() => void handleCreateNewChat()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#D4F842] text-[#182400] text-xs font-bold hover:bg-[#C3EB2B] whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Novo chat
                  </button>

                  {chats.map((ch) => {
                    const isSelected = activeChat?.id === ch.id;
                    const isRenaming = renamingChatId === ch.id;
                    const isBusy = Boolean(loadingChats[ch.id]);

                    return (
                      <div
                        key={ch.id}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs shrink-0 border ${
                          isSelected
                            ? 'bg-[#1B1136] dark:bg-[#00D4AA] text-[#F5F4EC] dark:text-[#06241D] border-transparent'
                            : 'bg-[#F5F4EC] dark:bg-[#231A40] text-[#1B1136] dark:text-[#F6F4EC] border-[#1B1136]/10 dark:border-white/10'
                        }`}
                      >
                        {isRenaming ? (
                          <div className="inline-flex items-center gap-1">
                            <input
                              type="text"
                              autoFocus
                              value={renameChatValue}
                              onChange={(e) => setRenameChatValue(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') void handleConfirmRenameChat(ch);
                                if (e.key === 'Escape') setRenamingChatId(null);
                              }}
                              className="w-28 px-1.5 py-0.5 rounded bg-white text-[#1B1136] text-xs focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => void handleConfirmRenameChat(ch)}
                              aria-label="Salvar título"
                              className="cursor-pointer"
                            >
                              <Check className="w-3 h-3" />
                            </button>
                          </div>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => setActiveChatId(ch.id)}
                              className="inline-flex items-center gap-1.5 max-w-[160px] cursor-pointer"
                            >
                              {isBusy && <Loader2 className="w-3 h-3 animate-spin shrink-0" />}
                              <span className="truncate font-bold">{ch.title}</span>
                            </button>

                            {isSelected && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setRenamingChatId(ch.id);
                                    setRenameChatValue(ch.title);
                                  }}
                                  aria-label="Renomear"
                                  className="opacity-75 hover:opacity-100 cursor-pointer"
                                >
                                  <Pencil className="w-3 h-3" />
                                </button>
                                {chats.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() => void onDeleteChat(ch.id)}
                                    aria-label="Excluir"
                                    className="opacity-75 hover:opacity-100 cursor-pointer"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                  </button>
                                )}
                              </>
                            )}
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>

                <div
                  ref={chatScrollRef}
                  className="space-y-4 max-h-[420px] overflow-y-auto pr-1"
                >
                  {(activeChat?.messages ?? []).map((msg) => (
                    <div
                      key={msg.id}
                      className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                    >
                      <div
                        className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                          msg.role === 'user'
                            ? 'bg-[#1B1136] dark:bg-[#00D4AA] text-[#F5F4EC] dark:text-[#06241D] font-semibold'
                            : 'bg-[#F5F4EC] dark:bg-[#231A40] text-[#1B1136] dark:text-[#F6F4EC]'
                        }`}
                      >
                        {msg.text}
                      </div>
                    </div>
                  ))}
                  {isCurrentChatLoading && (
                    <div className="flex items-center gap-2 text-xs font-bold text-[#6D28D9] dark:text-[#B794F4] px-2">
                      <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                      JARVIS pensando...
                    </div>
                  )}
                </div>

                <form onSubmit={handleChatSubmit} className="flex gap-3 pt-2">
                  <input
                    type="text"
                    value={promptInput}
                    onChange={(e) => setPromptInput(e.target.value)}
                    placeholder="Pergunte ao JARVIS..."
                    className="flex-1 px-4 py-3 rounded-xl bg-[#F5F4EC] dark:bg-[#231A40] border border-[#1B1136]/12 dark:border-white/12 text-sm text-[#1B1136] dark:text-[#F6F4EC] focus:outline-none focus:ring-2 focus:ring-[#7C3AED]"
                  />
                  <button
                    type="submit"
                    disabled={isCurrentChatLoading || !promptInput.trim()}
                    className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#7C3AED] text-white text-xs font-bold hover:bg-[#6D28D9] disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Send className="w-4 h-4" />
                    Enviar
                  </button>
                </form>
              </div>
            )}

            {/* MODE: EXPLAIN */}
            {mode === 'explain' && (
              <div className="space-y-5">
                <form onSubmit={handleExplainSubmit} className="space-y-4">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setExplainStyle('explain')}
                      className={`px-3.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                        explainStyle === 'explain'
                          ? 'bg-[#00D4AA] text-[#06241D]'
                          : 'bg-[#EAE8DC] dark:bg-[#231A40] text-[#4C3F6E] dark:text-[#B9B0D8]'
                      }`}
                    >
                      Passo a Passo
                    </button>
                    <button
                      type="button"
                      onClick={() => setExplainStyle('summary')}
                      className={`px-3.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                        explainStyle === 'summary'
                          ? 'bg-[#FF5C35] text-white'
                          : 'bg-[#EAE8DC] dark:bg-[#231A40] text-[#4C3F6E] dark:text-[#B9B0D8]'
                      }`}
                    >
                      Resumo
                    </button>
                  </div>

                  <div className="flex flex-col sm:flex-row gap-3">
                    <input
                      type="text"
                      value={promptInput}
                      onChange={(e) => setPromptInput(e.target.value)}
                      placeholder="Tema ou pedido..."
                      className="flex-1 px-4 py-2.5 rounded-xl bg-[#F5F4EC] dark:bg-[#231A40] border border-[#1B1136]/12 dark:border-white/12 text-sm text-[#1B1136] dark:text-[#F6F4EC]"
                    />
                    <button
                      type="submit"
                      disabled={loading}
                      className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#1B1136] dark:bg-[#D4F842] text-[#F5F4EC] dark:text-[#182400] text-xs font-bold disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                      Gerar
                    </button>
                  </div>
                </form>

                {explainOutput && (
                  <div className="bg-[#F5F4EC] dark:bg-[#231A40] rounded-2xl p-5 space-y-4">
                    <div className="flex items-center justify-between gap-4">
                      <span className="text-xs font-bold text-[#1B1136] dark:text-[#F6F4EC]">
                        Resultado
                      </span>
                      <button
                        type="button"
                        onClick={handleSaveExplainAsNote}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#7C3AED] text-white text-xs font-bold cursor-pointer"
                      >
                        <BookOpen className="w-3.5 h-3.5" />
                        Salvar no Caderno
                      </button>
                    </div>
                    <textarea
                      rows={10}
                      value={explainOutput}
                      onChange={(e) => setExplainOutput(e.target.value)}
                      className="w-full p-4 rounded-xl bg-white dark:bg-[#18112D] border border-[#1B1136]/10 dark:border-white/10 text-sm text-[#1B1136] dark:text-[#F6F4EC] leading-relaxed"
                    />
                  </div>
                )}
              </div>
            )}

            {/* MODE: FLASHCARDS */}
            {mode === 'flashcards' && (
              <div className="space-y-6">
                <form onSubmit={handleGenerateFlashcards} className="flex flex-col sm:flex-row gap-3">
                  <input
                    type="text"
                    value={promptInput}
                    onChange={(e) => setPromptInput(e.target.value)}
                    placeholder="Tema para 5 flashcards..."
                    className="flex-1 px-4 py-2.5 rounded-xl bg-[#F5F4EC] dark:bg-[#231A40] border border-[#1B1136]/12 dark:border-white/12 text-sm text-[#1B1136] dark:text-[#F6F4EC]"
                  />
                  <button
                    type="submit"
                    disabled={loading}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#FF5C35] text-white text-xs font-bold disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                    Gerar 5 cards
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowManualCard((v) => !v)}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#EAE8DC] dark:bg-[#231A40] text-[#1B1136] dark:text-[#F6F4EC] text-xs font-bold cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-4 h-4" />
                    Manual
                  </button>
                </form>

                {showManualCard && (
                  <form
                    onSubmit={handleCreateManualCard}
                    className="p-5 rounded-2xl bg-[#F5F4EC] dark:bg-[#231A40] border border-[#1B1136]/10 dark:border-white/10 space-y-3"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <input
                        type="text"
                        placeholder="Matéria"
                        value={newCardSubject}
                        onChange={(e) => setNewCardSubject(e.target.value)}
                        className="px-3.5 py-2 rounded-xl bg-white dark:bg-[#18112D] border border-[#1B1136]/10 dark:border-white/10 text-sm text-[#1B1136] dark:text-[#F6F4EC]"
                      />
                      <input
                        type="text"
                        required
                        placeholder="Pergunta"
                        value={newCardFront}
                        onChange={(e) => setNewCardFront(e.target.value)}
                        className="px-3.5 py-2 rounded-xl bg-white dark:bg-[#18112D] border border-[#1B1136]/10 dark:border-white/10 text-sm text-[#1B1136] dark:text-[#F6F4EC]"
                      />
                    </div>
                    <textarea
                      rows={2}
                      required
                      placeholder="Resposta"
                      value={newCardBack}
                      onChange={(e) => setNewCardBack(e.target.value)}
                      className="w-full px-3.5 py-2 rounded-xl bg-white dark:bg-[#18112D] border border-[#1B1136]/10 dark:border-white/10 text-sm text-[#1B1136] dark:text-[#F6F4EC]"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setShowManualCard(false)}
                        className="px-3 py-1.5 text-xs font-bold text-[#4C3F6E] dark:text-[#B9B0D8] cursor-pointer"
                      >
                        Cancelar
                      </button>
                      <button
                        type="submit"
                        className="px-4 py-1.5 rounded-lg bg-[#00D4AA] text-[#06241D] text-xs font-bold cursor-pointer"
                      >
                        Salvar
                      </button>
                    </div>
                  </form>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {flashcards.map((card) => {
                    const flipped = Boolean(flippedIds[card.id]);
                    const editing = editingCardId === card.id;
                    const theme = ACCENT_THEMES[normalizeAccent(card.accent)];

                    return (
                      <div
                        key={card.id}
                        className="rounded-2xl border border-[#1B1136]/10 dark:border-white/10 bg-[#F5F4EC] dark:bg-[#231A40] p-5 flex flex-col justify-between gap-4"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className={`text-xs font-extrabold uppercase tracking-wide ${theme.textAccent}`}>
                            {card.subject}
                          </span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                void onSaveFlashcard({ ...card, mastered: !card.mastered })
                              }
                              className={`px-2 py-1 rounded-md text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer ${
                                card.mastered
                                  ? 'bg-[#D4F842] text-[#182400]'
                                  : 'bg-white dark:bg-[#18112D] text-[#4C3F6E] dark:text-[#B9B0D8]'
                              }`}
                            >
                              <Check className="w-3 h-3" />
                              {card.mastered ? 'Dominado' : 'Estudando'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingCardId(editing ? null : card.id)}
                              aria-label="Editar flashcard"
                              className="p-1.5 rounded-md text-[#4C3F6E] dark:text-[#B9B0D8] cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void onDeleteFlashcard(card.id)}
                              aria-label="Excluir flashcard"
                              className="p-1.5 rounded-md text-[#4C3F6E] dark:text-[#B9B0D8] hover:text-[#C23013] cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        {editing ? (
                          <div className="space-y-2">
                            <input
                              type="text"
                              value={card.front}
                              onChange={(e) =>
                                void onSaveFlashcard({ ...card, front: e.target.value })
                              }
                              className="w-full px-3 py-1.5 rounded-lg bg-white dark:bg-[#18112D] text-xs font-bold text-[#1B1136] dark:text-[#F6F4EC]"
                            />
                            <textarea
                              rows={3}
                              value={card.back}
                              onChange={(e) =>
                                void onSaveFlashcard({ ...card, back: e.target.value })
                              }
                              className="w-full px-3 py-1.5 rounded-lg bg-white dark:bg-[#18112D] text-xs text-[#1B1136] dark:text-[#F6F4EC]"
                            />
                          </div>
                        ) : (
                          <div
                            onClick={() =>
                              setFlippedIds((prev) => ({ ...prev, [card.id]: !prev[card.id] }))
                            }
                            className="cursor-pointer min-h-[92px] flex flex-col justify-center"
                          >
                            <p className="text-[11px] font-bold uppercase tracking-wide text-[#7E70A0] dark:text-[#8E82B5] mb-1">
                              {flipped ? 'Resposta' : 'Pergunta'}
                            </p>
                            <p className="text-sm font-semibold text-[#1B1136] dark:text-[#F6F4EC] leading-relaxed">
                              {flipped ? card.back : card.front}
                            </p>
                            {!flipped && card.hint && (
                              <p className="text-xs text-[#4C3F6E] dark:text-[#B9B0D8] mt-2">
                                Dica: {card.hint}
                              </p>
                            )}
                          </div>
                        )}

                        <button
                          type="button"
                          onClick={() =>
                            setFlippedIds((prev) => ({ ...prev, [card.id]: !prev[card.id] }))
                          }
                          className="inline-flex items-center gap-1.5 text-xs font-bold text-[#047857] dark:text-[#2EE8C2] cursor-pointer"
                        >
                          <FlipHorizontal2 className="w-3.5 h-3.5" />
                          {flipped ? 'Ver pergunta' : 'Virar'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* MODE: QUIZ */}
            {mode === 'quiz' && (
              <div className="space-y-6">
                <form onSubmit={handleGenerateQuiz} className="flex flex-col sm:flex-row gap-3">
                  <input
                    type="text"
                    value={promptInput}
                    onChange={(e) => setPromptInput(e.target.value)}
                    placeholder="Tema para simulado..."
                    className="flex-1 px-4 py-2.5 rounded-xl bg-[#F5F4EC] dark:bg-[#231A40] border border-[#1B1136]/12 dark:border-white/12 text-sm text-[#1B1136] dark:text-[#F6F4EC]"
                  />
                  <button
                    type="submit"
                    disabled={loading}
                    className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#EC2B7E] text-white text-xs font-bold disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                    Criar simulado
                  </button>
                </form>

                {quizQuestions.length === 0 ? (
                  <div className="py-10 text-center text-sm text-[#4C3F6E] dark:text-[#B9B0D8]">
                    Informe um tema ou marque suas fontes.
                  </div>
                ) : (
                  <div className="space-y-5">
                    {quizQuestions.map((q, qIdx) => {
                      const chosen = selectedAnswers[qIdx];
                      const answered = chosen !== undefined;
                      return (
                        <div
                          key={qIdx}
                          className="p-5 rounded-2xl bg-[#F5F4EC] dark:bg-[#231A40] border border-[#1B1136]/10 dark:border-white/10 space-y-3"
                        >
                          <p className="text-sm font-bold text-[#1B1136] dark:text-[#F6F4EC]">
                            {qIdx + 1}. {q.question}
                          </p>
                          <div className="grid grid-cols-1 gap-2">
                            {q.options.map((opt, oIdx) => {
                              const isSelected = chosen === oIdx;
                              const isRight = q.correctIndex === oIdx;
                              let style =
                                'bg-white dark:bg-[#18112D] border-[#1B1136]/10 dark:border-white/10 text-[#1B1136] dark:text-[#F6F4EC]';
                              if (answered) {
                                if (isRight) {
                                  style = 'bg-[#D4F842] border-[#65A30D] text-[#182400] font-bold';
                                } else if (isSelected) {
                                  style = 'bg-[#FFF0EB] dark:bg-[#3A1914] border-[#FF5C35] text-[#C23013] dark:text-[#FF8566]';
                                }
                              }
                              return (
                                <button
                                  key={oIdx}
                                  type="button"
                                  onClick={() =>
                                    setSelectedAnswers((prev) => ({ ...prev, [qIdx]: oIdx }))
                                  }
                                  className={`text-left px-4 py-2.5 rounded-xl border text-xs transition-colors cursor-pointer flex items-center justify-between gap-2 ${style}`}
                                >
                                  <span>{opt}</span>
                                  {answered && isRight && (
                                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                                  )}
                                </button>
                              );
                            })}
                          </div>
                          {answered && (
                            <p className="text-xs text-[#4C3F6E] dark:text-[#D5CEE8] bg-white dark:bg-[#18112D] rounded-xl p-3 border border-[#1B1136]/10 dark:border-white/10">
                              <span className="font-bold text-[#1B1136] dark:text-[#F6F4EC]">Comentário: </span>
                              {q.explanation}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Editable Study Notes Notebook */}
          <section
            ref={notesSectionRef}
            className="bg-white dark:bg-[#18112D] rounded-3xl border border-[#1B1136]/10 dark:border-white/10 p-6 sm:p-7 space-y-5"
          >
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-bold uppercase tracking-wide text-[#047857] dark:text-[#2EE8C2]">
                  Caderno
                </p>
                <h2 className="font-display text-xl font-bold tracking-tight text-[#1B1136] dark:text-[#F6F4EC]">
                  Anotações
                </h2>
              </div>
              <button
                type="button"
                onClick={() => {
                  const id = `note-${Date.now()}`;
                  void onSaveNote({
                    id,
                    title: 'Nova Anotação',
                    subject: topic.trim() || 'Estudo Geral',
                    content: '',
                    accent: 'cobalt',
                    updatedAt: new Date().toISOString().slice(0, 10),
                  });
                  setActiveNoteId(id);
                }}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#00D4AA] text-[#06241D] text-xs font-bold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Nova nota
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {notes.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => setActiveNoteId(n.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold truncate max-w-[180px] cursor-pointer ${
                    activeNote?.id === n.id
                      ? 'bg-[#1B1136] dark:bg-[#D4F842] text-[#F5F4EC] dark:text-[#182400]'
                      : 'bg-[#EAE8DC] dark:bg-[#231A40] text-[#4C3F6E] dark:text-[#B9B0D8]'
                  }`}
                >
                  {n.title || 'Sem título'}
                </button>
              ))}
            </div>

            {activeNote ? (
              <div className="space-y-3 pt-2 border-t border-[#1B1136]/10 dark:border-white/10">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    value={activeNote.title}
                    onChange={(e) => void onSaveNote({ ...activeNote, title: e.target.value })}
                    placeholder="Título"
                    className="w-full px-3.5 py-2 rounded-xl bg-[#F5F4EC] dark:bg-[#231A40] text-sm font-bold text-[#1B1136] dark:text-[#F6F4EC]"
                  />
                  <input
                    type="text"
                    value={activeNote.subject}
                    onChange={(e) => void onSaveNote({ ...activeNote, subject: e.target.value })}
                    placeholder="Disciplina"
                    className="w-full px-3.5 py-2 rounded-xl bg-[#F5F4EC] dark:bg-[#231A40] text-xs font-semibold text-[#4C3F6E] dark:text-[#B9B0D8]"
                  />
                </div>
                <textarea
                  rows={6}
                  value={activeNote.content}
                  onChange={(e) => void onSaveNote({ ...activeNote, content: e.target.value })}
                  placeholder="Suas anotações..."
                  className="w-full p-3.5 rounded-xl bg-[#F5F4EC] dark:bg-[#231A40] text-sm text-[#1B1136] dark:text-[#F6F4EC] leading-relaxed"
                />
                <div className="flex items-center justify-between text-xs text-[#4C3F6E] dark:text-[#B9B0D8]">
                  <span>Atualizado em {activeNote.updatedAt}</span>
                  {notes.length > 1 && (
                    <button
                      type="button"
                      onClick={() => void onDeleteNote(activeNote.id)}
                      className="font-bold text-[#C23013] dark:text-[#FF8566] hover:underline cursor-pointer"
                    >
                      Excluir nota
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="py-6 text-center text-xs text-[#4C3F6E] dark:text-[#B9B0D8]">
                <MessageSquare className="w-5 h-5 mx-auto mb-2 opacity-60" />
                Crie uma nota para começar.
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
