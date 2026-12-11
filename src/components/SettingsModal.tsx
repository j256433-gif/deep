import { useState } from 'react';
import {
  Bell,
  Compass,
  Globe,
  LogOut,
  MapPin,
  Moon,
  RotateCcw,
  ShieldCheck,
  Sun,
  Type,
  Volume2,
  X,
} from 'lucide-react';
import type { AuthSessionUser } from '../types/institutional';
import type {
  FontPreset,
  SystemLanguage,
  SystemPreferences,
} from '../hooks/useSystemPreferences';
import { getAppCopy } from '../lib/i18n';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  prefs: SystemPreferences;
  onUpdatePrefs: (patch: Partial<SystemPreferences>) => void;
  onResetPrefs: () => void;
  homeAddress: string;
  onUpdateHomeAddress: (addr: string) => void;
  session: AuthSessionUser | null;
  onSignOut: () => void;
}

export function SettingsModal({
  open,
  onClose,
  prefs,
  onUpdatePrefs,
  onResetPrefs,
  homeAddress,
  onUpdateHomeAddress,
  session,
  onSignOut,
}: SettingsModalProps) {
  const [locating, setLocating] = useState(false);
  const [locationHint, setLocationHint] = useState<string | null>(null);

  if (!open) return null;

  const copy = getAppCopy(prefs.language);

  const handleRequestNotifications = async (next: boolean) => {
    onUpdatePrefs({ notificationsEnabled: next });
    if (next && typeof window !== 'undefined' && 'Notification' in window) {
      try {
        if (Notification.permission === 'default') {
          await Notification.requestPermission();
        }
      } catch {
        // Ignore browser notification permission restrictions
      }
    }
  };

  const handleDetectLocation = () => {
    if (!navigator.geolocation) {
      setLocationHint('Geolocalização não disponível neste navegador.');
      return;
    }
    setLocating(true);
    setLocationHint(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = `${pos.coords.latitude.toFixed(5)}, ${pos.coords.longitude.toFixed(5)}`;
        onUpdateHomeAddress(coords);
        onUpdatePrefs({ locationEnabled: true });
        setLocationHint('Coordenadas aplicadas ao ponto de partida.');
        setLocating(false);
      },
      () => {
        setLocationHint('Permissão de localização recusada. Digite o endereço manualmente.');
        setLocating(false);
      },
      { timeout: 5000 }
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1B1136]/45 dark:bg-black/65 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="system-settings-title"
    >
      <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-white dark:bg-[#18112D] rounded-[2rem] border border-[#1B1136]/15 dark:border-white/12 p-6 sm:p-8 space-y-6">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-[#1B1136]/10 dark:border-white/10">
          <div>
            <h2
              id="system-settings-title"
              className="font-display text-2xl font-bold text-[#1B1136] dark:text-[#F6F4EC]"
            >
              {copy.settingsTitle}
            </h2>
            <p className="text-xs text-[#4C3F6E] dark:text-[#B9B0D8] mt-0.5">
              {copy.settingsSubtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar configurações"
            className="p-2 rounded-xl bg-[#F5F4EC] dark:bg-[#231A40] text-[#1B1136] dark:text-[#F6F4EC] hover:bg-[#EAE8DC] dark:hover:bg-[#2E2352] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 1. Theme Light / Dark */}
        <div className="space-y-2.5">
          <span className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-[#4C3F6E] dark:text-[#2EE8C2]">
            {prefs.theme === 'dark' ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
            {copy.settingsTheme}
          </span>
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => onUpdatePrefs({ theme: 'light' })}
              className={`flex items-center justify-center gap-2 py-3 px-4 rounded-2xl border text-xs font-bold transition-colors cursor-pointer ${
                prefs.theme === 'light'
                  ? 'bg-[#D4F842] border-[#65A30D]/40 text-[#182400]'
                  : 'bg-[#F5F4EC] dark:bg-[#231A40] border-[#1B1136]/10 dark:border-white/10 text-[#1B1136] dark:text-[#F6F4EC]'
              }`}
            >
              <Sun className="w-4 h-4" />
              Modo Claro
            </button>
            <button
              type="button"
              onClick={() => onUpdatePrefs({ theme: 'dark' })}
              className={`flex items-center justify-center gap-2 py-3 px-4 rounded-2xl border text-xs font-bold transition-colors cursor-pointer ${
                prefs.theme === 'dark'
                  ? 'bg-[#00D4AA] border-[#00D4AA] text-[#06241D]'
                  : 'bg-[#F5F4EC] dark:bg-[#231A40] border-[#1B1136]/10 dark:border-white/10 text-[#1B1136] dark:text-[#F6F4EC]'
              }`}
            >
              <Moon className="w-4 h-4" />
              Modo Escuro
            </button>
          </div>
        </div>

        {/* 2. Language */}
        <div className="space-y-2.5">
          <span className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-[#4C3F6E] dark:text-[#FF8566]">
            <Globe className="w-3.5 h-3.5" />
            {copy.settingsLanguage}
          </span>
          <div className="grid grid-cols-3 gap-2.5">
            {(
              [
                { id: 'pt-BR', label: 'Português (BR)' },
                { id: 'en', label: 'English' },
                { id: 'es', label: 'Español' },
              ] as Array<{ id: SystemLanguage; label: string }>
            ).map((lang) => (
              <button
                key={lang.id}
                type="button"
                onClick={() => onUpdatePrefs({ language: lang.id })}
                className={`py-2.5 px-3 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
                  prefs.language === lang.id
                    ? 'bg-[#FF5C35] border-[#FF5C35] text-white'
                    : 'bg-[#F5F4EC] dark:bg-[#231A40] border-[#1B1136]/10 dark:border-white/10 text-[#1B1136] dark:text-[#F6F4EC]'
                }`}
              >
                {lang.label}
              </button>
            ))}
          </div>
        </div>

        {/* 3. Font Style */}
        <div className="space-y-2.5">
          <span className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-[#4C3F6E] dark:text-[#B794F4]">
            <Type className="w-3.5 h-3.5" />
            {copy.settingsFont}
          </span>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {(
              [
                { id: 'trident', label: 'Trident Pop', desc: 'Leve & descontraída' },
                { id: 'groove', label: 'Editorial Groove', desc: 'Expressiva & geométrica' },
                { id: 'clean', label: 'Estúdio Clean', desc: 'Neutra & técnica' },
              ] as Array<{ id: FontPreset; label: string; desc: string }>
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => onUpdatePrefs({ fontPreset: f.id })}
                className={`p-3 rounded-2xl border text-left transition-colors cursor-pointer ${
                  prefs.fontPreset === f.id
                    ? 'bg-[#7C3AED] border-[#7C3AED] text-white'
                    : 'bg-[#F5F4EC] dark:bg-[#231A40] border-[#1B1136]/10 dark:border-white/10 text-[#1B1136] dark:text-[#F6F4EC]'
                }`}
              >
                <p className="text-xs font-bold">{f.label}</p>
                <p
                  className={`text-[11px] mt-0.5 ${
                    prefs.fontPreset === f.id
                      ? 'text-white/85'
                      : 'text-[#4C3F6E] dark:text-[#B9B0D8]'
                  }`}
                >
                  {f.desc}
                </p>
              </button>
            ))}
          </div>
        </div>

        {/* 4. Location */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-3">
            <span className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-[#4C3F6E] dark:text-[#2EE8C2]">
              <MapPin className="w-3.5 h-3.5" />
              {copy.settingsLocation}
            </span>
            <button
              type="button"
              onClick={handleDetectLocation}
              disabled={locating}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#E2FBF4] dark:bg-[#0D382E] text-[#047857] dark:text-[#2EE8C2] text-[11px] font-bold cursor-pointer disabled:opacity-50"
            >
              <Compass className="w-3 h-3" />
              {locating ? 'Detectando...' : 'Usar localização atual'}
            </button>
          </div>
          <input
            type="text"
            value={homeAddress}
            onChange={(e) => onUpdateHomeAddress(e.target.value)}
            placeholder="Ex: FEEC Unicamp, Campinas - SP"
            className="w-full px-4 py-2.5 rounded-xl bg-[#F5F4EC] dark:bg-[#231A40] border border-[#1B1136]/12 dark:border-white/10 text-sm text-[#1B1136] dark:text-[#F6F4EC] focus:outline-none focus:ring-2 focus:ring-[#00D4AA]"
          />
          {locationHint && (
            <p className="text-[11px] font-medium text-[#047857] dark:text-[#2EE8C2]">
              {locationHint}
            </p>
          )}
        </div>

        {/* 5. Notifications & Sound */}
        <div className="space-y-2.5">
          <span className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-[#4C3F6E] dark:text-[#FF69AA]">
            <Bell className="w-3.5 h-3.5" />
            {copy.settingsNotifications}
          </span>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-[#F5F4EC] dark:bg-[#231A40] border border-[#1B1136]/10 dark:border-white/10 cursor-pointer">
              <div className="flex items-center gap-2.5">
                <Bell className="w-4 h-4 text-[#EC2B7E]" />
                <span className="text-xs font-bold text-[#1B1136] dark:text-[#F6F4EC]">
                  Alertas de blocos e foco
                </span>
              </div>
              <input
                type="checkbox"
                checked={prefs.notificationsEnabled}
                onChange={(e) => void handleRequestNotifications(e.target.checked)}
                className="accent-[#EC2B7E] w-4 h-4 cursor-pointer"
              />
            </label>

            <label className="flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-[#F5F4EC] dark:bg-[#231A40] border border-[#1B1136]/10 dark:border-white/10 cursor-pointer">
              <div className="flex items-center gap-2.5">
                <Volume2 className="w-4 h-4 text-[#00B894]" />
                <span className="text-xs font-bold text-[#1B1136] dark:text-[#F6F4EC]">
                  Som suave ao concluir timer
                </span>
              </div>
              <input
                type="checkbox"
                checked={prefs.soundEnabled}
                onChange={(e) => onUpdatePrefs({ soundEnabled: e.target.checked })}
                className="accent-[#00B894] w-4 h-4 cursor-pointer"
              />
            </label>
          </div>
        </div>

        {/* Account & Footer Actions */}
        <div className="pt-4 border-t border-[#1B1136]/10 dark:border-white/10 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {session && (
              <>
                <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#E2FBF4] dark:bg-[#0D382E] text-[#047857] dark:text-[#2EE8C2] text-xs font-bold font-mono">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  RA {session.ra} · RG {session.institutionRg}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onSignOut();
                    onClose();
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#FFF0EB] dark:bg-[#3A1914] text-[#C23013] dark:text-[#FF8566] text-xs font-bold cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  {copy.menuSignOut}
                </button>
              </>
            )}

            <button
              type="button"
              onClick={onResetPrefs}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-[#4C3F6E] dark:text-[#B9B0D8] hover:bg-[#F5F4EC] dark:hover:bg-[#231A40] cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Restaurar padrão
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2.5 rounded-xl bg-[#D4F842] text-[#182400] text-xs font-bold hover:bg-[#C3EB2B] cursor-pointer"
          >
            {copy.settingsSaveClose}
          </button>
        </div>
      </div>
    </div>
  );
}
