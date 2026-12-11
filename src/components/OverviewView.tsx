import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CalendarDays,
  Check,
  Clock,
  Pause,
  Pencil,
  Play,
  RotateCcw,
  Sparkles,
  Table2,
} from 'lucide-react';
import { DeepLogo } from './DeepLogo';
import { ACCENT_KEYS, ACCENT_THEMES, normalizeAccent } from '../lib/accentTheme';
import { evaluateCell } from '../lib/formulaEngine';
import type {
  AccentColor,
  FlashcardItem,
  RoutineBlock,
  StudySource,
  StudySpreadsheet,
  StudyWorkspaceSettings,
} from '../types/study';

interface OverviewViewProps {
  settings: StudyWorkspaceSettings;
  onUpdateSettings: (next: StudyWorkspaceSettings) => void;
  routines: RoutineBlock[];
  onToggleRoutine: (block: RoutineBlock) => void;
  spreadsheets: StudySpreadsheet[];
  sources: StudySource[];
  flashcards: FlashcardItem[];
  soundEnabled?: boolean;
  notificationsEnabled?: boolean;
  onNavigate: (
    tab: 'overview' | 'routine' | 'sheets' | 'tutor' | 'institutional',
    topicHint?: string
  ) => void;
}

function playGentleChime() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(528, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(660, ctx.currentTime + 0.25);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.6);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.6);
  } catch {
    // Ignore audio context restrictions
  }
}

export function OverviewView({
  settings,
  onUpdateSettings,
  routines,
  onToggleRoutine,
  spreadsheets,
  sources,
  flashcards,
  soundEnabled = true,
  notificationsEnabled = true,
  onNavigate,
}: OverviewViewProps) {
  const [editingHeader, setEditingHeader] = useState(false);
  const [draftName, setDraftName] = useState(settings.studentName);
  const [draftGoal, setDraftGoal] = useState(settings.focusGoal);
  const [draftTarget, setDraftTarget] = useState(String(settings.dailyTargetMinutes));
  const [draftHome, setDraftHome] = useState(settings.homeAddress ?? '');
  const [draftAccent, setDraftAccent] = useState<AccentColor>(settings.heroAccent);

  const [timerPresetMin, setTimerPresetMin] = useState<number>(25);
  const [secondsLeft, setSecondsLeft] = useState<number>(25 * 60);
  const [timerRunning, setTimerRunning] = useState<boolean>(false);
  const [storyImgFailed, setStoryImgFailed] = useState(false);
  const [matheusImgFailed, setMatheusImgFailed] = useState(false);

  const slideTrackRef = useRef<HTMLDivElement>(null);
  const timerCardRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setDraftName(settings.studentName);
    setDraftGoal(settings.focusGoal);
    setDraftTarget(String(settings.dailyTargetMinutes));
    setDraftHome(settings.homeAddress ?? '');
    setDraftAccent(settings.heroAccent);
  }, [settings]);

  useEffect(() => {
    if (!timerRunning) return;
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setTimerRunning(false);
          if (soundEnabled) playGentleChime();
          if (
            notificationsEnabled &&
            typeof window !== 'undefined' &&
            'Notification' in window &&
            Notification.permission === 'granted'
          ) {
            try {
              new Notification('DEEP DEEP DEEP', {
                body: 'Sessão de foco concluída. Hora da pausa.',
              });
            } catch {
              // Ignore notification failures
            }
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerRunning, soundEnabled, notificationsEnabled]);

  const selectPreset = (mins: number) => {
    setTimerRunning(false);
    setTimerPresetMin(mins);
    setSecondsLeft(mins * 60);
  };

  const formatClock = (totalSec: number) => {
    const m = Math.floor(totalSec / 60);
    const s = totalSec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const scrollSlides = (dir: 'prev' | 'next') => {
    if (!slideTrackRef.current) return;
    const amount = dir === 'next' ? 360 : -360;
    slideTrackRef.current.scrollBy({ left: amount, behavior: 'smooth' });
  };

  const completedRoutines = routines.filter((r) => r.completed).length;
  const totalPlannedMin = routines.reduce((sum, r) => sum + (Number(r.durationMin) || 0), 0);
  const activeSourcesCount = sources.filter((s) => s.selected).length;
  const featuredSheet = spreadsheets[0];

  const handleSaveSettings = () => {
    const mins = Math.max(15, Math.min(720, parseInt(draftTarget, 10) || 180));
    onUpdateSettings({
      studentName: draftName.trim() || 'Estudante',
      focusGoal: draftGoal.trim() || 'Clareza e ritmo nos estudos',
      dailyTargetMinutes: mins,
      heroAccent: draftAccent,
      homeAddress: draftHome.trim(),
    });
    setEditingHeader(false);
  };

  const heroTheme = ACCENT_THEMES[normalizeAccent(settings.heroAccent)];

  const tridentSlides = [
    {
      num: '01',
      tag: 'Rotinas & Mapas',
      title: 'Agenda leve com rotas',
      summary: 'Blocos editáveis e trajetos de carro ou a pé.',
      cta: 'Abrir Rotinas',
      cardBg: 'bg-[#FF5C35] text-white',
      badgeBg: 'bg-[#1B1136] text-[#D4F842]',
      tilt: 'hover:-rotate-1',
      action: () => onNavigate('routine'),
    },
    {
      num: '02',
      tag: 'Planilhas & Notas',
      title: 'Médias no automático',
      summary: 'Suba foto ou PDF e exporte pro Google Sheets.',
      cta: 'Ver Planilhas',
      cardBg: 'bg-[#D4F842] text-[#182400]',
      badgeBg: 'bg-[#1B1136] text-[#F5F4EC]',
      tilt: 'hover:rotate-1',
      action: () => onNavigate('sheets'),
    },
    {
      num: '03',
      tag: 'JARVIS · NotebookLM',
      title: 'Suas fontes no chat',
      summary: 'PDFs, fotos da lousa, simulados e chats salvos.',
      cta: 'Conversar agora',
      cardBg: 'bg-[#EC2B7E] text-white',
      badgeBg: 'bg-[#F5F4EC] text-[#1B1136]',
      tilt: 'hover:-rotate-1',
      action: () => onNavigate('tutor'),
    },
    {
      num: '04',
      tag: 'Cadência 50/10',
      title: 'Foco sem sobrecarga',
      summary: 'Cronômetro limpo para manter o fôlego no dia.',
      cta: 'Ir ao timer',
      cardBg: 'bg-[#00D4AA] text-[#06241D]',
      badgeBg: 'bg-[#1B1136] text-[#00D4AA]',
      tilt: 'hover:rotate-1',
      action: () => timerCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }),
    },
    {
      num: '05',
      tag: 'Modo Institucional',
      title: 'Escolas, Provas & Fórum',
      summary: 'Logins por instituição e professor, simulados e notas.',
      cta: 'Abrir Institucional',
      cardBg: 'bg-[#7C3AED] text-white',
      badgeBg: 'bg-[#D4F842] text-[#182400]',
      tilt: 'hover:-rotate-1',
      action: () => onNavigate('institutional'),
    },
  ];

  return (
    <div className="space-y-12">
      {/* Minimalist Clean Hero — Less text, sharper impact */}
      <section className="bg-white dark:bg-[#18112D] rounded-[2.25rem] border border-[#1B1136]/12 dark:border-white/10 overflow-hidden">
        <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
          <div className="lg:col-span-7 p-8 sm:p-10 lg:p-14 flex flex-col justify-between gap-8">
            <div className="space-y-5">
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <DeepLogo size={28} />
                  <span className="text-xs font-bold uppercase tracking-wider text-[#4C3F6E] dark:text-[#B9B0D8]">
                    DEEP DEEP DEEP
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingHeader((v) => !v)}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-[#1B1136] dark:text-[#F6F4EC] hover:text-[#FF5C35] dark:hover:text-[#D4F842] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  {editingHeader ? 'Fechar' : 'Personalizar'}
                </button>
              </div>

              {editingHeader ? (
                <div className="space-y-4 pt-2 bg-[#F5F4EC] dark:bg-[#231A40] p-5 rounded-2xl border border-[#1B1136]/10 dark:border-white/10">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <label className="block space-y-1.5">
                      <span className="text-xs font-bold text-[#4C3F6E] dark:text-[#B9B0D8]">
                        Seu nome
                      </span>
                      <input
                        type="text"
                        value={draftName}
                        onChange={(e) => setDraftName(e.target.value)}
                        className="w-full px-3.5 py-2 rounded-xl bg-white dark:bg-[#18112D] border border-[#1B1136]/12 dark:border-white/10 text-sm text-[#1B1136] dark:text-[#F6F4EC] focus:outline-none focus:ring-2 focus:ring-[#00D4AA]"
                      />
                    </label>
                    <label className="block space-y-1.5">
                      <span className="text-xs font-bold text-[#4C3F6E] dark:text-[#B9B0D8]">
                        Meta diária (min)
                      </span>
                      <input
                        type="number"
                        min={15}
                        max={720}
                        value={draftTarget}
                        onChange={(e) => setDraftTarget(e.target.value)}
                        className="w-full px-3.5 py-2 rounded-xl bg-white dark:bg-[#18112D] border border-[#1B1136]/12 dark:border-white/10 text-sm text-[#1B1136] dark:text-[#F6F4EC] font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-[#00D4AA]"
                      />
                    </label>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <label className="block space-y-1.5">
                      <span className="text-xs font-bold text-[#4C3F6E] dark:text-[#B9B0D8]">
                        Frase de foco
                      </span>
                      <input
                        type="text"
                        value={draftGoal}
                        onChange={(e) => setDraftGoal(e.target.value)}
                        className="w-full px-3.5 py-2 rounded-xl bg-white dark:bg-[#18112D] border border-[#1B1136]/12 dark:border-white/10 text-sm text-[#1B1136] dark:text-[#F6F4EC] focus:outline-none focus:ring-2 focus:ring-[#00D4AA]"
                      />
                    </label>
                    <label className="block space-y-1.5">
                      <span className="text-xs font-bold text-[#4C3F6E] dark:text-[#B9B0D8]">
                        Endereço base
                      </span>
                      <input
                        type="text"
                        placeholder="Ex: FEEC Unicamp, Campinas"
                        value={draftHome}
                        onChange={(e) => setDraftHome(e.target.value)}
                        className="w-full px-3.5 py-2 rounded-xl bg-white dark:bg-[#18112D] border border-[#1B1136]/12 dark:border-white/10 text-sm text-[#1B1136] dark:text-[#F6F4EC] focus:outline-none focus:ring-2 focus:ring-[#00D4AA]"
                      />
                    </label>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {ACCENT_KEYS.map((colorKey) => (
                        <button
                          key={colorKey}
                          type="button"
                          onClick={() => setDraftAccent(colorKey)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                            draftAccent === colorKey
                              ? ACCENT_THEMES[colorKey].bgSolid
                              : 'bg-white dark:bg-[#18112D] text-[#4C3F6E] dark:text-[#B9B0D8] border border-[#1B1136]/12 dark:border-white/10'
                          }`}
                        >
                          {ACCENT_THEMES[colorKey].label}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={handleSaveSettings}
                      className="px-4 py-2 rounded-xl bg-[#00D4AA] text-[#06241D] text-xs font-bold hover:bg-[#2EE8C2] transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      Salvar
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <h1 className="font-display text-[clamp(2.2rem,4.2vw,3.5rem)] font-bold tracking-[-0.02em] text-[#1B1136] dark:text-[#F6F4EC] leading-[1.06] [text-wrap:balance]">
                    Olá, {settings.studentName}.{' '}
                    <span className={heroTheme.textAccent}>{settings.focusGoal}.</span>
                  </h1>
                  <p className="text-base text-[#4C3F6E] dark:text-[#B9B0D8] max-w-md leading-relaxed">
                    Menos ruído, mais cadência. Rotina, médias e JARVIS no mesmo fluxo.
                  </p>
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => onNavigate('routine')}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-2xl bg-[#FF5C35] text-white text-sm font-bold hover:bg-[#E64924] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Rotinas
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('sheets')}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-2xl bg-[#D4F842] text-[#182400] text-sm font-bold hover:bg-[#C3EB2B] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Planilhas
              </button>
              <button
                type="button"
                onClick={() => onNavigate('tutor')}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-2xl bg-[#00D4AA] text-[#06241D] text-sm font-bold hover:bg-[#2EE8C2] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Sparkles className="w-4 h-4" />
                JARVIS
              </button>
            </div>
          </div>

          <div className="lg:col-span-5 min-h-[260px] bg-[#F5F4EC] dark:bg-[#231A40] flex items-center justify-center p-10">
            <DeepLogo size={172} />
          </div>
        </div>
      </section>

      {/* Trident-Inspired Dynamic Slide & Spread Showcase */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#1B1136] dark:text-[#F6F4EC]">
              Deslize seu dia
            </h2>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => scrollSlides('prev')}
              aria-label="Slide anterior"
              className="p-2.5 rounded-xl bg-white dark:bg-[#18112D] border border-[#1B1136]/12 dark:border-white/12 text-[#1B1136] dark:text-[#F6F4EC] hover:bg-[#D4F842] hover:text-[#182400] transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => scrollSlides('next')}
              aria-label="Próximo slide"
              className="p-2.5 rounded-xl bg-white dark:bg-[#18112D] border border-[#1B1136]/12 dark:border-white/12 text-[#1B1136] dark:text-[#F6F4EC] hover:bg-[#00D4AA] hover:text-[#06241D] transition-colors cursor-pointer"
            >
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div
          ref={slideTrackRef}
          className="flex gap-5 overflow-x-auto snap-x snap-mandatory py-2 -mx-2 px-2"
        >
          {tridentSlides.map((slide) => (
            <button
              key={slide.num}
              type="button"
              onClick={slide.action}
              className={`snap-start min-w-[270px] sm:min-w-[320px] flex-1 rounded-[2rem] p-7 text-left flex flex-col justify-between gap-8 transition-transform duration-200 hover:-translate-y-1.5 ${slide.tilt} ${slide.cardBg} cursor-pointer`}
            >
              <div className="flex items-center justify-between gap-3">
                <span className={`font-mono text-xs font-bold px-3 py-1 rounded-xl ${slide.badgeBg}`}>
                  {slide.num}
                </span>
                <span className="text-xs font-bold uppercase tracking-wider opacity-85">
                  {slide.tag}
                </span>
              </div>

              <div>
                <h3 className="font-display text-2xl font-bold leading-tight">
                  {slide.title}
                </h3>
                <p className="text-sm opacity-90 mt-2 leading-snug">{slide.summary}</p>
              </div>

              <div className="inline-flex items-center gap-2 text-xs font-extrabold uppercase tracking-wide">
                <span>{slide.cta}</span>
                <ArrowRight className="w-4 h-4" />
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Compact 4-Column KPIs */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-[#18112D] rounded-2xl border border-[#1B1136]/10 dark:border-white/10 p-5">
          <div className="w-8 h-1 rounded-full bg-[#00D4AA] mb-3" />
          <p className="text-xs font-semibold text-[#4C3F6E] dark:text-[#B9B0D8]">Concluídos</p>
          <p className="mt-1 font-display text-3xl font-bold text-[#1B1136] dark:text-[#F6F4EC] tabular-nums">
            {completedRoutines}
            <span className="text-base font-semibold text-[#7E70A0] dark:text-[#8E82B5]">
              {' '}
              / {routines.length}
            </span>
          </p>
        </div>

        <div className="bg-white dark:bg-[#18112D] rounded-2xl border border-[#1B1136]/10 dark:border-white/10 p-5">
          <div className="w-8 h-1 rounded-full bg-[#FF5C35] mb-3" />
          <p className="text-xs font-semibold text-[#4C3F6E] dark:text-[#B9B0D8]">Planejado</p>
          <p className="mt-1 font-display text-3xl font-bold text-[#C23013] dark:text-[#FF8566] tabular-nums">
            {(totalPlannedMin / 60).toFixed(1)}h
          </p>
        </div>

        <div className="bg-white dark:bg-[#18112D] rounded-2xl border border-[#1B1136]/10 dark:border-white/10 p-5">
          <div className="w-8 h-1 rounded-full bg-[#EC2B7E] mb-3" />
          <p className="text-xs font-semibold text-[#4C3F6E] dark:text-[#B9B0D8]">Planilhas</p>
          <p className="mt-1 font-display text-3xl font-bold text-[#BE185D] dark:text-[#FF69AA] tabular-nums">
            {spreadsheets.length}
          </p>
        </div>

        <div className="bg-white dark:bg-[#18112D] rounded-2xl border border-[#1B1136]/10 dark:border-white/10 p-5">
          <div className="w-8 h-1 rounded-full bg-[#7C3AED] mb-3" />
          <p className="text-xs font-semibold text-[#4C3F6E] dark:text-[#B9B0D8]">Fontes &amp; Cards</p>
          <p className="mt-1 font-display text-3xl font-bold text-[#6D28D9] dark:text-[#B794F4] tabular-nums">
            {activeSourcesCount} · {flashcards.length}
          </p>
        </div>
      </section>

      {/* Clean 3-Column Bento */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-7">
        {/* Card 1: Próximos Blocos */}
        <div className="bg-white dark:bg-[#18112D] rounded-3xl border border-[#1B1136]/10 dark:border-white/10 p-7 flex flex-col justify-between gap-6">
          <div>
            <div className="flex items-center justify-between gap-3 mb-5">
              <h2 className="font-display text-2xl font-bold text-[#1B1136] dark:text-[#F6F4EC]">
                Hoje na agenda
              </h2>
              <div className="p-2.5 rounded-xl bg-[#FFF0EB] dark:bg-[#3A1914] text-[#C23013] dark:text-[#FF8566] shrink-0">
                <CalendarDays className="w-5 h-5" />
              </div>
            </div>

            {routines.length === 0 ? (
              <p className="text-sm text-[#4C3F6E] dark:text-[#B9B0D8] py-6 text-center">
                Sem blocos ainda.
              </p>
            ) : (
              <div className="divide-y divide-[#1B1136]/8 dark:divide-white/10">
                {routines.slice(0, 4).map((block) => {
                  const theme = ACCENT_THEMES[normalizeAccent(block.accent)];
                  return (
                    <div key={block.id} className="py-3.5 first:pt-0 last:pb-0 flex items-start gap-3">
                      <button
                        type="button"
                        onClick={() => onToggleRoutine(block)}
                        aria-label={`Marcar ${block.title}`}
                        className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                          block.completed
                            ? `${theme.bgSolid} border-transparent`
                            : 'border-[#1B1136]/25 dark:border-white/25 bg-white dark:bg-[#231A40]'
                        }`}
                      >
                        {block.completed && <Check className="w-3.5 h-3.5" />}
                      </button>
                      <div className="min-w-0 flex-1">
                        <p
                          className={`text-sm font-bold truncate ${
                            block.completed
                              ? 'line-through text-[#7E70A0] dark:text-[#8E82B5]'
                              : 'text-[#1B1136] dark:text-[#F6F4EC]'
                          }`}
                        >
                          {block.title}
                        </p>
                        <p className="text-xs text-[#4C3F6E] dark:text-[#B9B0D8] mt-0.5 tabular-nums truncate">
                          {block.day} · {block.startTime} · {block.durationMin}m
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => onNavigate('routine')}
            className="w-full py-2.5 px-4 rounded-xl bg-[#F5F4EC] dark:bg-[#231A40] hover:bg-[#EAE8DC] dark:hover:bg-[#2E2352] text-xs font-bold text-[#1B1136] dark:text-[#F6F4EC] flex items-center justify-between transition-colors cursor-pointer"
          >
            <span>Rotinas e mapas</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        {/* Card 2: Planilha em Destaque */}
        <div className="bg-white dark:bg-[#18112D] rounded-3xl border border-[#1B1136]/10 dark:border-white/10 p-7 flex flex-col justify-between gap-6">
          <div>
            <div className="flex items-center justify-between gap-3 mb-5">
              <h2 className="font-display text-2xl font-bold text-[#1B1136] dark:text-[#F6F4EC] truncate">
                {featuredSheet ? featuredSheet.title : 'Planilhas'}
              </h2>
              <div className="p-2.5 rounded-xl bg-[#E2FBF4] dark:bg-[#0D382E] text-[#047857] dark:text-[#2EE8C2] shrink-0">
                <Table2 className="w-5 h-5" />
              </div>
            </div>

            {featuredSheet ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#1B1136]/10 dark:border-white/10">
                      {featuredSheet.columns.slice(0, 4).map((col) => (
                        <th
                          key={col.id}
                          className="pb-2 pr-3 text-xs font-bold text-[#4C3F6E] dark:text-[#B9B0D8] whitespace-nowrap"
                        >
                          {col.name}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1B1136]/8 dark:divide-white/10">
                    {featuredSheet.rows.slice(0, 4).map((row) => (
                      <tr key={row.id}>
                        {featuredSheet.columns.slice(0, 4).map((col) => {
                          const raw = row.cells[col.id]?.value ?? '';
                          const val = evaluateCell(
                            raw,
                            featuredSheet.columns,
                            featuredSheet.rows
                          );
                          const isNumeric = col.type === 'number' || col.type === 'formula';
                          return (
                            <td
                              key={col.id}
                              className={`py-2.5 pr-3 text-xs text-[#1B1136] dark:text-[#F6F4EC] truncate max-w-[120px] ${
                                isNumeric ? 'font-mono tabular-nums font-medium' : ''
                              }`}
                            >
                              {val || '—'}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-sm text-[#4C3F6E] dark:text-[#B9B0D8] py-6">
                Importe critérios de avaliação direto para sua tabela.
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={() => onNavigate('sheets')}
            className="w-full py-2.5 px-4 rounded-xl bg-[#F5F4EC] dark:bg-[#231A40] hover:bg-[#EAE8DC] dark:hover:bg-[#2E2352] text-xs font-bold text-[#1B1136] dark:text-[#F6F4EC] flex items-center justify-between transition-colors cursor-pointer"
          >
            <span>Abrir planilhas</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        {/* Card 3: Focus Timer */}
        <div
          ref={timerCardRef}
          className="bg-[#1B1136] dark:bg-[#231A40] text-[#F5F4EC] rounded-3xl p-7 flex flex-col justify-between gap-6"
        >
          <div className="space-y-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-wide text-[#00D4AA]">
                  Cadência
                </p>
                <h2 className="font-display text-2xl font-bold mt-0.5">Timer de Foco</h2>
              </div>
              <Clock className="w-5 h-5 text-[#D4F842] shrink-0" />
            </div>

            <div className="py-2">
              <div className="font-mono text-5xl font-medium tracking-tight tabular-nums text-[#F5F4EC]">
                {formatClock(secondsLeft)}
              </div>
              <div className="flex items-center gap-2 mt-5">
                {[25, 50, 15].map((mins) => (
                  <button
                    key={mins}
                    type="button"
                    onClick={() => selectPreset(mins)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold tabular-nums transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      timerPresetMin === mins
                        ? 'bg-[#D4F842] text-[#182400]'
                        : 'bg-white/10 text-[#F5F4EC]/85 hover:bg-white/20'
                    }`}
                  >
                    {mins} min
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setTimerRunning((r) => !r)}
              className="flex-1 py-2.5 px-4 rounded-xl bg-[#00D4AA] hover:bg-[#2EE8C2] text-[#06241D] text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {timerRunning ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
              {timerRunning ? 'Pausar' : 'Iniciar'}
            </button>
            <button
              type="button"
              onClick={() => selectPreset(timerPresetMin)}
              aria-label="Reiniciar cronômetro"
              className="p-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-[#F5F4EC] transition-colors cursor-pointer shrink-0"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          </div>
        </div>
      </section>

      {/* Quick NotebookLM Strip */}
      <section className="bg-white dark:bg-[#18112D] rounded-3xl border border-[#1B1136]/10 dark:border-white/10 p-6 sm:p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
        <div className="flex items-center gap-4">
          <div className="p-3 rounded-2xl bg-[#F1EBFF] dark:bg-[#2A1B4E] text-[#6D28D9] dark:text-[#B794F4] shrink-0">
            <BookOpen className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-display text-lg font-bold text-[#1B1136] dark:text-[#F6F4EC]">
              NotebookLM + JARVIS
            </h3>
            <p className="text-xs text-[#4C3F6E] dark:text-[#B9B0D8]">
              PDFs, fotos de lousa e conversas salvas no mesmo painel.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('tutor')}
          className="px-5 py-2.5 rounded-xl bg-[#7C3AED] text-white text-xs font-bold hover:bg-[#6D28D9] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          Abrir JARVIS
        </button>
      </section>

      {/* Origin Story & Group Photo — Unicamp Electrical Engineering 2026 */}
      <section className="bg-white dark:bg-[#18112D] rounded-[2.25rem] border border-[#1B1136]/12 dark:border-white/10 overflow-hidden">
        <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
          <div className="lg:col-span-5 relative min-h-[290px] bg-[#1B1136]">
            {!storyImgFailed ? (
              <img
                src="/assets/aistudio/image_45573f8f.png"
                alt="Engenheiros eletricistas da Unicamp em 2026"
                onError={() => setStoryImgFailed(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center p-8 text-[#D4F842] font-display text-xl font-bold">
                Unicamp · Elétrica 2026
              </div>
            )}
          </div>

          <div className="lg:col-span-7 p-8 sm:p-10 lg:p-12 flex flex-col justify-center gap-6">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-[#FF5C35] dark:text-[#FF8566]">
                Nossa história · Unicamp 2026
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#1B1136] dark:text-[#F6F4EC] mt-1.5 leading-tight">
                Feito no meio da correria de Engenharia Elétrica.
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="p-5 rounded-2xl bg-[#FFF0EB] dark:bg-[#3A1914] space-y-1.5">
                <p className="text-xs font-extrabold uppercase tracking-wide text-[#C23013] dark:text-[#FF8566]">
                  A Problemática
                </p>
                <p className="text-sm text-[#1B1136] dark:text-[#F6F4EC] leading-relaxed">
                  Em 2026, entre provas, laboratórios e a vida corrida de engenheiros eletricistas da Unicamp, faltava fôlego para organizar horários, trajetos e notas espalhadas.
                </p>
              </div>

              <div className="p-5 rounded-2xl bg-[#E2FBF4] dark:bg-[#0D382E] space-y-1.5">
                <p className="text-xs font-extrabold uppercase tracking-wide text-[#047857] dark:text-[#2EE8C2]">
                  A Solução
                </p>
                <p className="text-sm text-[#1B1136] dark:text-[#F6F4EC] leading-relaxed">
                  O DEEP DEEP DEEP nasceu para cadenciar os dias com leveza — unindo rotina com Google Maps, planilhas de médias e o JARVIS num só lugar.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Special Dedication — Professor Matheus ("Hamatito") */}
      <section className="bg-[#1B1136] dark:bg-[#18112D] text-[#F5F4EC] rounded-[2.25rem] border border-[#1B1136]/15 dark:border-white/12 overflow-hidden">
        <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
          <div className="lg:col-span-8 p-8 sm:p-10 lg:p-12 flex flex-col justify-center gap-5">
            <div className="space-y-2">
              <p className="text-xs font-extrabold uppercase tracking-wider text-[#D4F842]">
                Dedicatória Especial · Homenagem
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-white leading-tight">
                Ao Professor Matheus, nossa gratidão pelo caminho do{' '}
                <span className="text-[#00D4AA]">&ldquo;Hamatito&rdquo;</span>.
              </h2>
            </div>

            <p className="text-sm sm:text-base text-[#E2DCF2] leading-relaxed max-w-2xl">
              Esta plataforma também carrega o reconhecimento sincero ao{' '}
              <strong className="text-white">Professor Matheus</strong>, peça essencial na{' '}
              <strong className="text-[#D4F842]">tomada de rumo</strong>, no{' '}
              <strong className="text-[#00D4AA]">preparo</strong> e no{' '}
              <strong className="text-[#FF8566]">entendimento de tudo</strong> para que o{' '}
              <strong className="text-white">&ldquo;Hamatito&rdquo;</strong> saísse do papel com
              direção, clareza e propósito.
            </p>
          </div>

          <div className="lg:col-span-4 relative min-h-[280px] bg-[#0E091B]">
            {!matheusImgFailed ? (
              <img
                src="/assets/aistudio/image_5dacae69.png"
                alt="Professor Matheus — Dedicatória Hamatito"
                onError={() => setMatheusImgFailed(true)}
                className="w-full h-full object-cover object-top"
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center">
                <span className="font-display text-xl font-bold text-[#D4F842]">
                  Professor Matheus
                </span>
                <span className="text-xs text-[#B9B0D8] mt-1">Hamatito · Gratidão</span>
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
