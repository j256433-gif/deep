import type { SystemLanguage } from '../hooks/useSystemPreferences';

export interface AppCopy {
  navOverview: string;
  navRoutine: string;
  navSheets: string;
  navJarvis: string;
  navInstitutional: string;
  menuSettings: string;
  menuSignIn: string;
  menuSignOut: string;
  menuLightMode: string;
  menuDarkMode: string;
  menuAccountLocal: string;
  settingsTitle: string;
  settingsSubtitle: string;
  settingsTheme: string;
  settingsLanguage: string;
  settingsFont: string;
  settingsLocation: string;
  settingsNotifications: string;
  settingsSaveClose: string;
  footerTagline: string;
  footerLocal: string;
  footerCloudPrefix: string;
}

const DICT: Record<SystemLanguage, AppCopy> = {
  'pt-BR': {
    navOverview: 'Visão Geral',
    navRoutine: 'Rotinas',
    navSheets: 'Planilhas',
    navJarvis: 'JARVIS',
    navInstitutional: 'Institucional',
    menuSettings: 'Configurações',
    menuSignIn: 'Entrar com RA / RG',
    menuSignOut: 'Sair da conta',
    menuLightMode: 'Modo claro',
    menuDarkMode: 'Modo escuro',
    menuAccountLocal: 'Sessão RA / RG ativa',
    settingsTitle: 'Configurações do Sistema',
    settingsSubtitle: 'Idioma, localização, fonte, tema e notificações.',
    settingsTheme: 'Aparência',
    settingsLanguage: 'Idioma',
    settingsFont: 'Estilo de fonte',
    settingsLocation: 'Localização & Ponto de partida',
    settingsNotifications: 'Notificações & Som',
    settingsSaveClose: 'Concluir',
    footerTagline: 'DEEP DEEP DEEP · Unicamp · Eng. Elétrica 2026',
    footerLocal: 'Sessão protegida por RA/RG e CAPTCHA',
    footerCloudPrefix: 'Sessão ativa:',
  },
  en: {
    navOverview: 'Overview',
    navRoutine: 'Routines',
    navSheets: 'Sheets',
    navJarvis: 'JARVIS',
    navInstitutional: 'Institutional',
    menuSettings: 'Settings',
    menuSignIn: 'Sign in with RA / RG',
    menuSignOut: 'Sign out',
    menuLightMode: 'Light mode',
    menuDarkMode: 'Dark mode',
    menuAccountLocal: 'RA / RG session active',
    settingsTitle: 'System Settings',
    settingsSubtitle: 'Language, location, typography, theme, and alerts.',
    settingsTheme: 'Appearance',
    settingsLanguage: 'Language',
    settingsFont: 'Font family',
    settingsLocation: 'Location & Origin',
    settingsNotifications: 'Notifications & Sound',
    settingsSaveClose: 'Done',
    footerTagline: 'DEEP DEEP DEEP · Unicamp · Electrical Eng. 2026',
    footerLocal: 'Protected RA/RG & CAPTCHA session',
    footerCloudPrefix: 'Active session:',
  },
  es: {
    navOverview: 'Resumen',
    navRoutine: 'Rutinas',
    navSheets: 'Hojas',
    navJarvis: 'JARVIS',
    navInstitutional: 'Institucional',
    menuSettings: 'Configuración',
    menuSignIn: 'Entrar con RA / RG',
    menuSignOut: 'Cerrar sesión',
    menuLightMode: 'Modo claro',
    menuDarkMode: 'Modo oscuro',
    menuAccountLocal: 'Sesión RA / RG activa',
    settingsTitle: 'Configuración del Sistema',
    settingsSubtitle: 'Idioma, ubicación, tipografía, tema y notificaciones.',
    settingsTheme: 'Apariencia',
    settingsLanguage: 'Idioma',
    settingsFont: 'Estilo de fuente',
    settingsLocation: 'Ubicación y Origen',
    settingsNotifications: 'Notificaciones y Sonido',
    settingsSaveClose: 'Listo',
    footerTagline: 'DEEP DEEP DEEP · Unicamp · Ing. Eléctrica 2026',
    footerLocal: 'Sesión protegida por RA/RG y CAPTCHA',
    footerCloudPrefix: 'Sesión activa:',
  },
};

export function getAppCopy(lang: SystemLanguage): AppCopy {
  return DICT[lang] ?? DICT['pt-BR'];
}
