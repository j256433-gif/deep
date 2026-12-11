import { useEffect, useState } from 'react';

export type ThemeMode = 'light' | 'dark';
export type FontPreset = 'trident' | 'groove' | 'clean';
export type SystemLanguage = 'pt-BR' | 'en' | 'es';

export interface SystemPreferences {
  theme: ThemeMode;
  fontPreset: FontPreset;
  language: SystemLanguage;
  notificationsEnabled: boolean;
  soundEnabled: boolean;
  locationEnabled: boolean;
}

const PREFS_STORAGE_KEY = 'deep_deep_deep_system_prefs_v1';

const DEFAULT_PREFS: SystemPreferences = {
  theme: 'light',
  fontPreset: 'trident',
  language: 'pt-BR',
  notificationsEnabled: true,
  soundEnabled: true,
  locationEnabled: true,
};

function readInitialPrefs(): SystemPreferences {
  try {
    const raw = localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw) as Partial<SystemPreferences>;
    return {
      theme: parsed.theme === 'dark' ? 'dark' : 'light',
      fontPreset:
        parsed.fontPreset === 'groove' || parsed.fontPreset === 'clean'
          ? parsed.fontPreset
          : 'trident',
      language:
        parsed.language === 'en' || parsed.language === 'es' ? parsed.language : 'pt-BR',
      notificationsEnabled:
        typeof parsed.notificationsEnabled === 'boolean' ? parsed.notificationsEnabled : true,
      soundEnabled: typeof parsed.soundEnabled === 'boolean' ? parsed.soundEnabled : true,
      locationEnabled: typeof parsed.locationEnabled === 'boolean' ? parsed.locationEnabled : true,
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function useSystemPreferences() {
  const [prefs, setPrefs] = useState<SystemPreferences>(readInitialPrefs);

  useEffect(() => {
    const root = document.documentElement;
    if (prefs.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    root.setAttribute('data-font', prefs.fontPreset);
    root.lang = prefs.language;

    try {
      localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
    } catch {
      // Ignore storage quota errors
    }
  }, [prefs]);

  const updatePrefs = (patch: Partial<SystemPreferences>) => {
    setPrefs((prev) => ({ ...prev, ...patch }));
  };

  const toggleTheme = () => {
    setPrefs((prev) => ({ ...prev, theme: prev.theme === 'dark' ? 'light' : 'dark' }));
  };

  const resetPrefs = () => {
    setPrefs(DEFAULT_PREFS);
  };

  return { prefs, updatePrefs, toggleTheme, resetPrefs };
}
