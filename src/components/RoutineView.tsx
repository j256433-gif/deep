import { useMemo, useState } from 'react';
import {
  Car,
  Check,
  Copy,
  ExternalLink,
  Footprints,
  Loader2,
  MapPin,
  Navigation,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { ACCENT_KEYS, ACCENT_THEMES, normalizeAccent } from '../lib/accentTheme';
import { WEEK_DAYS, type AccentColor, type RoutineBlock, type WeekDay } from '../types/study';

interface RoutineViewProps {
  routines: RoutineBlock[];
  homeAddress: string;
  onUpdateHomeAddress: (addr: string) => void;
  onSaveBlock: (block: RoutineBlock) => Promise<void> | void;
  onReplaceAll: (blocks: RoutineBlock[]) => Promise<void> | void;
  onDeleteBlock: (id: string) => Promise<void> | void;
  onAskJarvisAboutTopic: (topic: string) => void;
}

export function RoutineView({
  routines,
  homeAddress,
  onUpdateHomeAddress,
  onSaveBlock,
  onReplaceAll,
  onDeleteBlock,
  onAskJarvisAboutTopic,
}: RoutineViewProps) {
  const [selectedDay, setSelectedDay] = useState<WeekDay | 'Todos'>('Todos');
  const [searchQuery, setSearchQuery] = useState('');
  const [showEditor, setShowEditor] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const [day, setDay] = useState<WeekDay>('Segunda');
  const [startTime, setStartTime] = useState('09:00');
  const [durationMin, setDurationMin] = useState('50');
  const [subject, setSubject] = useState('');
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [accent, setAccent] = useState<AccentColor>('cobalt');
  const [locationName, setLocationName] = useState('');
  const [locationAddress, setLocationAddress] = useState('');
  const [travelMode, setTravelMode] = useState<'driving' | 'walking'>('driving');

  const [showAiBuilder, setShowAiBuilder] = useState(false);
  const [aiGoal, setAiGoal] = useState('');
  const [aiSubjects, setAiSubjects] = useState('');
  const [aiHours, setAiHours] = useState('3 horas por dia');
  const [aiPeriod, setAiPeriod] = useState('Manhã e Tarde');
  const [aiLocations, setAiLocations] = useState('');
  const [aiMode, setAiMode] = useState<'merge' | 'replace'>('merge');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiSummary, setAiSummary] = useState<string | null>(null);

  const [focusedLocation, setFocusedLocation] = useState<string>(homeAddress || 'Campus Universitário');
  const [commuteLoading, setCommuteLoading] = useState(false);
  const [commuteError, setCommuteError] = useState<string | null>(null);
  const [commuteAnalysis, setCommuteAnalysis] = useState<string | null>(null);
  const [commuteLinks, setCommuteLinks] = useState<Array<{ uri: string; title?: string }>>([]);

  const filteredBlocks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return routines
      .filter((r) => (selectedDay === 'Todos' ? true : r.day === selectedDay))
      .filter((r) =>
        q
          ? r.title.toLowerCase().includes(q) ||
            r.subject.toLowerCase().includes(q) ||
            r.notes.toLowerCase().includes(q) ||
            (r.locationName ?? '').toLowerCase().includes(q)
          : true
      )
      .sort((a, b) => {
        const dayDiff = WEEK_DAYS.indexOf(a.day) - WEEK_DAYS.indexOf(b.day);
        if (dayDiff !== 0) return dayDiff;
        return a.startTime.localeCompare(b.startTime);
      });
  }, [routines, selectedDay, searchQuery]);

  const blocksWithLocations = useMemo(
    () => filteredBlocks.filter((b) => (b.locationAddress || b.locationName || '').trim() !== ''),
    [filteredBlocks]
  );

  const openCreateModal = (presetDay?: WeekDay) => {
    setEditingId(null);
    setDay(presetDay ?? (selectedDay === 'Todos' ? 'Segunda' : selectedDay));
    setStartTime('09:00');
    setDurationMin('50');
    setSubject('');
    setTitle('');
    setNotes('');
    setAccent('cobalt');
    setLocationName('');
    setLocationAddress('');
    setTravelMode('driving');
    setShowEditor(true);
  };

  const openEditModal = (block: RoutineBlock) => {
    setEditingId(block.id);
    setDay(block.day);
    setStartTime(block.startTime);
    setDurationMin(String(block.durationMin));
    setSubject(block.subject);
    setTitle(block.title);
    setNotes(block.notes);
    setAccent(normalizeAccent(block.accent));
    setLocationName(block.locationName ?? '');
    setLocationAddress(block.locationAddress ?? '');
    setTravelMode(block.travelMode === 'walking' ? 'walking' : 'driving');
    setShowEditor(true);
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    const existing = routines.find((r) => r.id === editingId);
    const block: RoutineBlock = {
      id: editingId ?? `rt-${Date.now()}`,
      day,
      startTime: startTime || '09:00',
      durationMin: Math.max(10, Math.min(480, parseInt(durationMin, 10) || 50)),
      subject: subject.trim() || 'Estudo Geral',
      title: title.trim(),
      notes: notes.trim(),
      accent,
      completed: existing?.completed ?? false,
      locationName: locationName.trim(),
      locationAddress: locationAddress.trim(),
      travelMode,
    };
    await onSaveBlock(block);
    if (block.locationAddress || block.locationName) {
      setFocusedLocation(block.locationAddress || block.locationName || focusedLocation);
    }
    setShowEditor(false);
  };

  const handleDuplicate = async (block: RoutineBlock) => {
    await onSaveBlock({
      ...block,
      id: `rt-${Date.now()}`,
      title: `${block.title} (Cópia)`,
      completed: false,
    });
  };

  const handleGenerateRoutineWithJarvis = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!aiGoal.trim()) return;
    setAiLoading(true);
    setAiError(null);
    setAiSummary(null);

    try {
      const res = await fetch('/api/jarvis/routine', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          goal: aiGoal,
          subjects: aiSubjects,
          hoursPerDay: aiHours,
          preferredPeriod: aiPeriod,
          locations: aiLocations,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao gerar rotina.');

      const generatedBlocks: RoutineBlock[] = (Array.isArray(data.blocks) ? data.blocks : []).map(
        (b: Record<string, unknown>, idx: number) => {
          const validDay = WEEK_DAYS.includes(b.day as WeekDay) ? (b.day as WeekDay) : 'Segunda';
          const fallbackAccent = ACCENT_KEYS[idx % ACCENT_KEYS.length];
          const validAccent = b.accent ? normalizeAccent(b.accent) : fallbackAccent;
          return {
            id: `rt-j-${Date.now()}-${idx}`,
            day: validDay,
            startTime: String(b.startTime ?? '09:00').slice(0, 5),
            durationMin: Number(b.durationMin) || 50,
            subject: String(b.subject ?? 'Estudos'),
            title: String(b.title ?? 'Bloco de estudo'),
            notes: String(b.notes ?? ''),
            accent: validAccent,
            completed: false,
            locationName: String(b.locationName ?? ''),
            locationAddress: String(b.locationAddress ?? ''),
            travelMode: b.travelMode === 'walking' ? 'walking' : 'driving',
          };
        }
      );

      if (aiMode === 'replace') {
        await onReplaceAll(generatedBlocks);
      } else {
        await onReplaceAll([...routines, ...generatedBlocks]);
      }

      setAiSummary(data.summary || `${generatedBlocks.length} blocos saudáveis adicionados.`);
      setShowAiBuilder(false);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Falha ao consultar o JARVIS.');
    } finally {
      setAiLoading(false);
    }
  };

  const handleAnalyzeCommutes = async () => {
    const stops = blocksWithLocations.map((b) => ({
      title: b.title,
      startTime: `${b.day} ${b.startTime}`,
      locationAddress: b.locationAddress || b.locationName || '',
    }));

    if (stops.length === 0) {
      setCommuteError('Adicione endereços em pelo menos um bloco para calcular deslocamentos.');
      return;
    }

    setCommuteLoading(true);
    setCommuteError(null);

    let latLng: { latitude: number; longitude: number } | undefined;
    try {
      if (navigator.geolocation) {
        const pos = await new Promise<GeolocationPosition>((resolve, reject) =>
          navigator.geolocation.getCurrentPosition(resolve, reject, { timeout: 3000 })
        );
        latLng = { latitude: pos.coords.latitude, longitude: pos.coords.longitude };
      }
    } catch {
      // Geolocation optional
    }

    try {
      const res = await fetch('/api/jarvis/commute', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          origin: homeAddress || 'Casa / Ponto de partida',
          stops,
          latLng,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao calcular deslocamentos.');

      setCommuteAnalysis(data.analysis || '');
      setCommuteLinks(Array.isArray(data.mapLinks) ? data.mapLinks : []);
      if (stops[0]?.locationAddress) {
        setFocusedLocation(stops[0].locationAddress);
      }
    } catch (err) {
      setCommuteError(err instanceof Error ? err.message : 'Falha ao consultar rotas no Google Maps.');
    } finally {
      setCommuteLoading(false);
    }
  };

  const buildMapsDirectionUrl = (
    origin: string,
    destination: string,
    mode: 'driving' | 'walking'
  ) =>
    `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(
      origin
    )}&destination=${encodeURIComponent(destination)}&travelmode=${mode}`;

  const totalFilteredMin = filteredBlocks.reduce((acc, b) => acc + (Number(b.durationMin) || 0), 0);
  const embedMapSrc = `https://maps.google.com/maps?q=${encodeURIComponent(
    focusedLocation || homeAddress || 'Brasil'
  )}&t=&z=14&ie=UTF8&iwloc=&output=embed`;

  return (
    <div className="space-y-9">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-[#C23013] dark:text-[#FF8566]">
            Rotina &amp; Mapas
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#1B1136] dark:text-[#F6F4EC] mt-1">
            Agenda Editável
          </h1>
          <p className="text-sm text-[#4C3F6E] dark:text-[#B9B0D8] mt-1 tabular-nums">
            {filteredBlocks.length} blocos · {(totalFilteredMin / 60).toFixed(1)}h
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => setShowAiBuilder((v) => !v)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#D4F842] text-[#182400] text-xs font-bold hover:bg-[#C3EB2B] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Sparkles className="w-4 h-4" />
            Otimizar com JARVIS
          </button>
          <button
            type="button"
            onClick={() => openCreateModal()}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#FF5C35] text-white text-xs font-bold hover:bg-[#E64924] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            Novo bloco
          </button>
        </div>
      </div>

      {aiSummary && (
        <div className="bg-white dark:bg-[#18112D] rounded-2xl border border-[#1B1136]/12 dark:border-white/10 p-4 flex items-center justify-between gap-4">
          <p className="text-sm text-[#1B1136] dark:text-[#F6F4EC]">
            <span className="font-bold text-[#6D28D9] dark:text-[#B794F4]">JARVIS:</span> {aiSummary}
          </p>
          <button
            type="button"
            onClick={() => setAiSummary(null)}
            className="text-xs font-bold text-[#4C3F6E] dark:text-[#B9B0D8] cursor-pointer"
          >
            Fechar
          </button>
        </div>
      )}

      {/* JARVIS Healthy Routine Optimizer */}
      {showAiBuilder && (
        <form
          onSubmit={handleGenerateRoutineWithJarvis}
          className="bg-white dark:bg-[#18112D] rounded-3xl border border-[#65A30D]/40 p-6 sm:p-8 space-y-5"
        >
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="font-display text-xl font-bold text-[#1B1136] dark:text-[#F6F4EC]">
                Rotina Saudável — JARVIS
              </h2>
              <p className="text-xs text-[#4C3F6E] dark:text-[#B9B0D8] mt-0.5">
                Pausas equilibradas e edição livre depois.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowAiBuilder(false)}
              className="p-1.5 rounded-lg text-[#4C3F6E] dark:text-[#B9B0D8] hover:bg-[#EAE8DC] dark:hover:bg-[#231A40] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <label className="block space-y-1.5">
              <span className="text-xs font-bold text-[#4C3F6E] dark:text-[#B9B0D8]">Objetivo</span>
              <input
                type="text"
                required
                placeholder="Ex: Semestre equilibrado sem sobrecarga"
                value={aiGoal}
                onChange={(e) => setAiGoal(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F4EC] dark:bg-[#231A40] border border-[#1B1136]/10 dark:border-white/10 text-sm text-[#1B1136] dark:text-[#F6F4EC]"
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs font-bold text-[#4C3F6E] dark:text-[#B9B0D8]">Matérias</span>
              <input
                type="text"
                placeholder="Ex: Cálculo, Circuitos, Academia"
                value={aiSubjects}
                onChange={(e) => setAiSubjects(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F4EC] dark:bg-[#231A40] border border-[#1B1136]/10 dark:border-white/10 text-sm text-[#1B1136] dark:text-[#F6F4EC]"
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs font-bold text-[#4C3F6E] dark:text-[#B9B0D8]">Carga diária</span>
              <input
                type="text"
                value={aiHours}
                onChange={(e) => setAiHours(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F4EC] dark:bg-[#231A40] border border-[#1B1136]/10 dark:border-white/10 text-sm text-[#1B1136] dark:text-[#F6F4EC]"
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs font-bold text-[#4C3F6E] dark:text-[#B9B0D8]">Período</span>
              <input
                type="text"
                value={aiPeriod}
                onChange={(e) => setAiPeriod(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F4EC] dark:bg-[#231A40] border border-[#1B1136]/10 dark:border-white/10 text-sm text-[#1B1136] dark:text-[#F6F4EC]"
              />
            </label>
          </div>

          <label className="block space-y-1.5">
            <span className="text-xs font-bold text-[#4C3F6E] dark:text-[#B9B0D8]">Locais</span>
            <input
              type="text"
              placeholder="Ex: Casa, FEEC Unicamp, Biblioteca"
              value={aiLocations}
              onChange={(e) => setAiLocations(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F4EC] dark:bg-[#231A40] border border-[#1B1136]/10 dark:border-white/10 text-sm text-[#1B1136] dark:text-[#F6F4EC]"
            />
          </label>

          {aiError && <p className="text-xs font-bold text-[#C23013] dark:text-[#FF8566]">{aiError}</p>}

          <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
            <div className="flex items-center gap-2 bg-[#EAE8DC] dark:bg-[#231A40] p-1 rounded-xl">
              <button
                type="button"
                onClick={() => setAiMode('merge')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer whitespace-nowrap ${
                  aiMode === 'merge'
                    ? 'bg-white dark:bg-[#18112D] text-[#1B1136] dark:text-[#F6F4EC]'
                    : 'text-[#4C3F6E] dark:text-[#B9B0D8]'
                }`}
              >
                Adicionar aos atuais
              </button>
              <button
                type="button"
                onClick={() => setAiMode('replace')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer whitespace-nowrap ${
                  aiMode === 'replace'
                    ? 'bg-white dark:bg-[#18112D] text-[#1B1136] dark:text-[#F6F4EC]'
                    : 'text-[#4C3F6E] dark:text-[#B9B0D8]'
                }`}
              >
                Substituir rotina
              </button>
            </div>

            <button
              type="submit"
              disabled={aiLoading}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#00D4AA] text-[#06241D] text-xs font-bold hover:bg-[#2EE8C2] disabled:opacity-60 cursor-pointer"
            >
              {aiLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
              {aiLoading ? 'Otimizando...' : 'Gerar rotina'}
            </button>
          </div>
        </form>
      )}

      {/* Filter Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-white dark:bg-[#18112D] rounded-xl border border-[#1B1136]/10 dark:border-white/10 overflow-x-auto">
          {(['Todos', ...WEEK_DAYS] as const).map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => setSelectedDay(d)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                selectedDay === d
                  ? 'bg-[#1B1136] dark:bg-[#D4F842] text-[#F5F4EC] dark:text-[#182400]'
                  : 'text-[#4C3F6E] dark:text-[#B9B0D8] hover:text-[#1B1136] dark:hover:text-white'
              }`}
            >
              {d}
            </button>
          ))}
        </div>

        <div className="relative w-full lg:w-72">
          <Search className="w-4 h-4 text-[#4C3F6E] dark:text-[#B9B0D8] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            placeholder="Buscar..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-10 pr-4 py-2 rounded-xl bg-white dark:bg-[#18112D] border border-[#1B1136]/10 dark:border-white/10 text-sm text-[#1B1136] dark:text-[#F6F4EC] focus:outline-none focus:ring-2 focus:ring-[#00D4AA]"
          />
        </div>
      </div>

      {/* Add / Edit Modal Form */}
      {showEditor && (
        <form
          onSubmit={handleSubmitForm}
          className="bg-white dark:bg-[#18112D] rounded-3xl border border-[#1B1136]/15 dark:border-white/15 p-6 sm:p-8 space-y-5"
        >
          <div className="flex items-center justify-between">
            <h2 className="font-display text-xl font-bold text-[#1B1136] dark:text-[#F6F4EC]">
              {editingId ? 'Editar bloco' : 'Novo bloco'}
            </h2>
            <button
              type="button"
              onClick={() => setShowEditor(false)}
              className="p-1.5 rounded-lg text-[#4C3F6E] dark:text-[#B9B0D8] hover:bg-[#EAE8DC] dark:hover:bg-[#231A40] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <label className="block space-y-1.5">
              <span className="text-xs font-bold text-[#4C3F6E] dark:text-[#B9B0D8]">Dia</span>
              <select
                value={day}
                onChange={(e) => setDay(e.target.value as WeekDay)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F4EC] dark:bg-[#231A40] border border-[#1B1136]/10 dark:border-white/10 text-sm text-[#1B1136] dark:text-[#F6F4EC]"
              >
                {WEEK_DAYS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-bold text-[#4C3F6E] dark:text-[#B9B0D8]">Horário</span>
              <input
                type="time"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F4EC] dark:bg-[#231A40] border border-[#1B1136]/10 dark:border-white/10 text-sm text-[#1B1136] dark:text-[#F6F4EC] font-mono tabular-nums"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-bold text-[#4C3F6E] dark:text-[#B9B0D8]">Duração (min)</span>
              <input
                type="number"
                min={10}
                max={480}
                value={durationMin}
                onChange={(e) => setDurationMin(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F4EC] dark:bg-[#231A40] border border-[#1B1136]/10 dark:border-white/10 text-sm text-[#1B1136] dark:text-[#F6F4EC] font-mono tabular-nums"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-bold text-[#4C3F6E] dark:text-[#B9B0D8]">Matéria</span>
              <input
                type="text"
                placeholder="Ex: Cálculo I"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F4EC] dark:bg-[#231A40] border border-[#1B1136]/10 dark:border-white/10 text-sm text-[#1B1136] dark:text-[#F6F4EC]"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <label className="block space-y-1.5">
              <span className="text-xs font-bold text-[#4C3F6E] dark:text-[#B9B0D8]">Atividade</span>
              <input
                type="text"
                required
                placeholder="Ex: Lista de integrais"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F4EC] dark:bg-[#231A40] border border-[#1B1136]/10 dark:border-white/10 text-sm text-[#1B1136] dark:text-[#F6F4EC]"
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs font-bold text-[#4C3F6E] dark:text-[#B9B0D8]">Nota curta</span>
              <input
                type="text"
                placeholder="Ex: Pausa de 10 min ao fim"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F4EC] dark:bg-[#231A40] border border-[#1B1136]/10 dark:border-white/10 text-sm text-[#1B1136] dark:text-[#F6F4EC]"
              />
            </label>
          </div>

          {/* Location & Travel Mode */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1">
            <label className="block space-y-1.5">
              <span className="text-xs font-bold text-[#4C3F6E] dark:text-[#B9B0D8]">Local</span>
              <input
                type="text"
                placeholder="Ex: FEEC Unicamp"
                value={locationName}
                onChange={(e) => setLocationName(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F4EC] dark:bg-[#231A40] border border-[#1B1136]/10 dark:border-white/10 text-sm text-[#1B1136] dark:text-[#F6F4EC]"
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs font-bold text-[#4C3F6E] dark:text-[#B9B0D8]">Endereço Maps</span>
              <input
                type="text"
                placeholder="Ex: Av. Albert Einstein, 400"
                value={locationAddress}
                onChange={(e) => setLocationAddress(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F4EC] dark:bg-[#231A40] border border-[#1B1136]/10 dark:border-white/10 text-sm text-[#1B1136] dark:text-[#F6F4EC]"
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs font-bold text-[#4C3F6E] dark:text-[#B9B0D8]">Trajeto</span>
              <select
                value={travelMode}
                onChange={(e) => setTravelMode(e.target.value as 'driving' | 'walking')}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F4EC] dark:bg-[#231A40] border border-[#1B1136]/10 dark:border-white/10 text-sm text-[#1B1136] dark:text-[#F6F4EC]"
              >
                <option value="driving">De carro</option>
                <option value="walking">A pé</option>
              </select>
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
            <div className="flex flex-wrap items-center gap-2">
              {ACCENT_KEYS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setAccent(c)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    accent === c
                      ? ACCENT_THEMES[c].bgSolid
                      : 'bg-[#EAE8DC] dark:bg-[#231A40] text-[#4C3F6E] dark:text-[#B9B0D8]'
                  }`}
                >
                  {ACCENT_THEMES[c].label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowEditor(false)}
                className="px-4 py-2 rounded-xl text-xs font-bold text-[#4C3F6E] dark:text-[#B9B0D8] hover:bg-[#EAE8DC] dark:hover:bg-[#231A40] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-[#00D4AA] text-[#06241D] text-xs font-bold hover:bg-[#2EE8C2] cursor-pointer"
              >
                {editingId ? 'Salvar' : 'Adicionar'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Main Split: Routine Cards (7 cols) + Google Maps & Commute Panel (5 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-7 space-y-5">
          {filteredBlocks.length === 0 ? (
            <div className="bg-white dark:bg-[#18112D] rounded-3xl border border-[#1B1136]/10 dark:border-white/10 p-12 text-center">
              <h3 className="font-display text-xl font-bold text-[#1B1136] dark:text-[#F6F4EC]">
                Nenhum bloco ainda
              </h3>
              <p className="text-sm text-[#4C3F6E] dark:text-[#B9B0D8] mt-1 mb-5">
                Adicione um horário ou gere sua agenda com o JARVIS.
              </p>
              <button
                type="button"
                onClick={() => openCreateModal()}
                className="px-5 py-2.5 rounded-xl bg-[#FF5C35] text-white text-xs font-bold cursor-pointer"
              >
                Adicionar bloco
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {filteredBlocks.map((block) => {
                const theme = ACCENT_THEMES[normalizeAccent(block.accent)];
                const addr = block.locationAddress || block.locationName;
                return (
                  <article
                    key={block.id}
                    className="bg-white dark:bg-[#18112D] rounded-2xl border border-[#1B1136]/10 dark:border-white/10 p-6 flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs text-[#4C3F6E] dark:text-[#B9B0D8] font-mono tabular-nums">
                          <span className={`inline-block w-2.5 h-2.5 rounded-xs ${theme.barColor}`} />
                          <span>{block.day}</span>
                          <span aria-hidden="true">·</span>
                          <span>{block.startTime}</span>
                          <span aria-hidden="true">·</span>
                          <span>{block.durationMin}m</span>
                        </div>

                        <button
                          type="button"
                          onClick={() => onSaveBlock({ ...block, completed: !block.completed })}
                          className={`px-2.5 py-1 rounded-lg text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                            block.completed
                              ? 'bg-[#D4F842] text-[#182400]'
                              : 'bg-[#F5F4EC] dark:bg-[#231A40] text-[#4C3F6E] dark:text-[#B9B0D8]'
                          }`}
                        >
                          <Check className="w-3.5 h-3.5" />
                          {block.completed ? 'Feito' : 'Marcar'}
                        </button>
                      </div>

                      <div>
                        <p className={`text-xs font-extrabold uppercase tracking-wide ${theme.textAccent}`}>
                          {block.subject}
                        </p>
                        <h3
                          className={`font-display text-lg font-bold mt-0.5 ${
                            block.completed
                              ? 'line-through text-[#7E70A0] dark:text-[#8E82B5]'
                              : 'text-[#1B1136] dark:text-[#F6F4EC]'
                          }`}
                        >
                          {block.title}
                        </h3>
                        {block.notes && (
                          <p className="text-xs text-[#4C3F6E] dark:text-[#B9B0D8] mt-1.5 leading-relaxed">
                            {block.notes}
                          </p>
                        )}
                      </div>

                      {addr && (
                        <button
                          type="button"
                          onClick={() => setFocusedLocation(addr)}
                          className="w-full text-left px-3 py-2 rounded-xl bg-[#F5F4EC] dark:bg-[#231A40] hover:bg-[#EAE8DC] dark:hover:bg-[#2E2352] transition-colors flex items-center justify-between gap-2 cursor-pointer"
                        >
                          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1B1136] dark:text-[#F6F4EC] truncate">
                            <MapPin className="w-3.5 h-3.5 text-[#FF5C35] shrink-0" />
                            <span className="truncate">{block.locationName || addr}</span>
                          </span>
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#4C3F6E] dark:text-[#B9B0D8] shrink-0">
                            {block.travelMode === 'walking' ? (
                              <Footprints className="w-3 h-3" />
                            ) : (
                              <Car className="w-3 h-3" />
                            )}
                            {block.travelMode === 'walking' ? 'A pé' : 'Carro'}
                          </span>
                        </button>
                      )}
                    </div>

                    <div className="flex items-center justify-between pt-3 border-t border-[#1B1136]/8 dark:border-white/10 gap-2">
                      <button
                        type="button"
                        onClick={() => onAskJarvisAboutTopic(`${block.subject}: ${block.title}`)}
                        className="inline-flex items-center gap-1.5 text-xs font-bold text-[#6D28D9] dark:text-[#B794F4] cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        JARVIS
                      </button>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditModal(block)}
                          aria-label="Editar bloco"
                          className="p-1.5 rounded-lg text-[#4C3F6E] dark:text-[#B9B0D8] hover:bg-[#EAE8DC] dark:hover:bg-[#231A40] cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDuplicate(block)}
                          aria-label="Duplicar bloco"
                          className="p-1.5 rounded-lg text-[#4C3F6E] dark:text-[#B9B0D8] hover:bg-[#EAE8DC] dark:hover:bg-[#231A40] cursor-pointer"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteBlock(block.id)}
                          aria-label="Excluir bloco"
                          className="p-1.5 rounded-lg text-[#4C3F6E] dark:text-[#B9B0D8] hover:bg-[#FFF0EB] dark:hover:bg-[#3A1914] hover:text-[#C23013] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>

        {/* Google Maps & JARVIS Commute Assistant Panel */}
        <aside className="lg:col-span-5 bg-white dark:bg-[#18112D] rounded-3xl border border-[#1B1136]/10 dark:border-white/10 p-6 space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-wide text-[#047857] dark:text-[#2EE8C2]">
                Google Maps
              </p>
              <h2 className="font-display text-xl font-bold text-[#1B1136] dark:text-[#F6F4EC]">
                Distâncias e Rotas
              </h2>
            </div>
            <div className="p-2 rounded-xl bg-[#E2FBF4] dark:bg-[#0D382E] text-[#047857] dark:text-[#2EE8C2] shrink-0">
              <Navigation className="w-4 h-4" />
            </div>
          </div>

          <label className="block space-y-1.5">
            <span className="text-xs font-bold text-[#4C3F6E] dark:text-[#B9B0D8]">Origem</span>
            <input
              type="text"
              value={homeAddress}
              onChange={(e) => onUpdateHomeAddress(e.target.value)}
              placeholder="Ex: Barão Geraldo, Campinas - SP"
              className="w-full px-3.5 py-2 rounded-xl bg-[#F5F4EC] dark:bg-[#231A40] border border-[#1B1136]/10 dark:border-white/10 text-xs text-[#1B1136] dark:text-[#F6F4EC] focus:outline-none focus:ring-2 focus:ring-[#00D4AA]"
            />
          </label>

          {/* Interactive Google Map Viewport */}
          <div className="rounded-2xl overflow-hidden border border-[#1B1136]/10 dark:border-white/10 bg-[#EAE8DC] dark:bg-[#231A40] h-[230px]">
            <iframe
              title="Mapa de locais da rotina"
              src={embedMapSrc}
              className="w-full h-full border-0"
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
            />
          </div>

          <button
            type="button"
            disabled={commuteLoading}
            onClick={handleAnalyzeCommutes}
            className="w-full py-2.5 px-4 rounded-xl bg-[#00D4AA] hover:bg-[#2EE8C2] text-[#06241D] text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60 cursor-pointer"
          >
            {commuteLoading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Sparkles className="w-4 h-4" />
            )}
            {commuteLoading
              ? 'Calculando rotas...'
              : 'Tempo de carro e a pé (JARVIS)'}
          </button>

          {commuteError && (
            <p className="text-xs font-bold text-[#C23013] dark:text-[#FF8566]">{commuteError}</p>
          )}

          {commuteAnalysis && (
            <div className="p-4 rounded-2xl bg-[#F5F4EC] dark:bg-[#231A40] border border-[#1B1136]/10 dark:border-white/10 space-y-3">
              <p className="text-xs font-bold text-[#1B1136] dark:text-[#F6F4EC]">
                Análise de Trajetos (JARVIS)
              </p>
              <div className="text-xs text-[#4C3F6E] dark:text-[#D5CEE8] leading-relaxed whitespace-pre-wrap max-h-60 overflow-y-auto">
                {commuteAnalysis}
              </div>
              {commuteLinks.length > 0 && (
                <div className="pt-2 border-t border-[#1B1136]/10 dark:border-white/10 flex flex-wrap gap-2">
                  {commuteLinks.map((lnk, idx) => (
                    <a
                      key={idx}
                      href={lnk.uri}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-bold text-[#047857] dark:text-[#2EE8C2] hover:underline"
                    >
                      <ExternalLink className="w-3 h-3" />
                      {lnk.title || 'Google Maps'}
                    </a>
                  ))}
                </div>
              )}
            </div>
          )}

          {blocksWithLocations.length > 0 && (
            <div className="space-y-2 pt-2 border-t border-[#1B1136]/10 dark:border-white/10">
              <p className="text-xs font-bold text-[#4C3F6E] dark:text-[#B9B0D8]">Atalhos de rota</p>
              <div className="space-y-2 max-h-52 overflow-y-auto">
                {blocksWithLocations.map((b, idx) => {
                  const origin =
                    idx === 0
                      ? homeAddress || 'Minha localização'
                      : blocksWithLocations[idx - 1].locationAddress ||
                        blocksWithLocations[idx - 1].locationName ||
                        homeAddress;
                  const dest = b.locationAddress || b.locationName || '';
                  return (
                    <div
                      key={b.id}
                      className="p-3 rounded-xl bg-[#F5F4EC] dark:bg-[#231A40] flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[#1B1136] dark:text-[#F6F4EC] truncate">
                          {b.day} {b.startTime} · {b.locationName || dest}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <a
                          href={buildMapsDirectionUrl(origin, dest, 'driving')}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#1B1136] dark:bg-[#00D4AA] text-[#F5F4EC] dark:text-[#06241D] text-[11px] font-bold"
                        >
                          <Car className="w-3 h-3" />
                          Carro
                        </a>
                        <a
                          href={buildMapsDirectionUrl(origin, dest, 'walking')}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FFF0EB] dark:bg-[#3A1914] text-[#C23013] dark:text-[#FF8566] text-[11px] font-bold"
                        >
                          <Footprints className="w-3 h-3" />
                          A pé
                        </a>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
