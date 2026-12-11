import { useEffect, useRef, useState } from 'react';
import {
  Loader2,
  LogOut,
  Menu,
  Moon,
  Settings,
  Sun,
  X,
} from 'lucide-react';
import { AuthLandingPortal } from './components/AuthLandingPortal';
import { DeepLogo } from './components/DeepLogo';
import { ErrorBoundary } from './components/ErrorBoundary';
import { OverviewView } from './components/OverviewView';
import { RoutineView } from './components/RoutineView';
import { SpreadsheetView } from './components/SpreadsheetView';
import { GeminiTutorView } from './components/GeminiTutorView';
import { InstitutionalView } from './components/InstitutionalView';
import { SettingsModal } from './components/SettingsModal';
import { useStudyWorkspace } from './hooks/useStudyWorkspace';
import { useSystemPreferences } from './hooks/useSystemPreferences';
import { getAppCopy } from './lib/i18n';

type ActiveTab = 'overview' | 'routine' | 'sheets' | 'tutor' | 'institutional';

const ACTIVE_TAB_STORAGE_KEY = 'deep_deep_deep_active_tab_v1';

function readInitialTab(): ActiveTab {
  try {
    const saved = localStorage.getItem(ACTIVE_TAB_STORAGE_KEY);
    if (
      saved === 'overview' ||
      saved === 'routine' ||
      saved === 'sheets' ||
      saved === 'tutor' ||
      saved === 'institutional'
    ) {
      return saved;
    }
  } catch {
    // Ignore storage errors
  }
  return 'overview';
}

function StudyStudioApp() {
  const [activeTab, setActiveTab] = useState<ActiveTab>(readInitialTab);
  const [tutorTopicHint, setTutorTopicHint] = useState<string | undefined>(undefined);
  const [menuOpen, setMenuOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const menuContainerRef = useRef<HTMLDivElement>(null);

  const { prefs, updatePrefs, toggleTheme, resetPrefs } = useSystemPreferences();
  const copy = getAppCopy(prefs.language);

  const {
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
  } = useStudyWorkspace();

  useEffect(() => {
    try {
      localStorage.setItem(ACTIVE_TAB_STORAGE_KEY, activeTab);
    } catch {
      // Ignore storage errors
    }
  }, [activeTab]);

  useEffect(() => {
    if (!menuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (menuContainerRef.current && !menuContainerRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [menuOpen]);

  // First screen when not authenticated: operational chooser (Create Institution / Professor / Student)
  if (!session) {
    return (
      <AuthLandingPortal
        theme={prefs.theme}
        onToggleTheme={toggleTheme}
        onAuthenticated={async (authenticatedSession) => {
          await loadAccountWorkspace(authenticatedSession);
          setActiveTab(
            authenticatedSession.role === 'institution_admin' ? 'institutional' : 'overview'
          );
        }}
      />
    );
  }

  const handleNavigate = (tab: ActiveTab, topicHint?: string) => {
    flushPendingSaves();
    if (topicHint) {
      setTutorTopicHint(topicHint);
    }
    setActiveTab(tab);
    setMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const navItems: Array<{
    id: ActiveTab;
    label: string;
    borderClass: string;
    mobileClass: string;
  }> = [
    {
      id: 'overview',
      label: copy.navOverview,
      borderClass: 'border-[#00D4AA]',
      mobileClass: 'text-[#047857] dark:text-[#2EE8C2]',
    },
    {
      id: 'routine',
      label: copy.navRoutine,
      borderClass: 'border-[#FF5C35]',
      mobileClass: 'text-[#C23013] dark:text-[#FF8566]',
    },
    {
      id: 'sheets',
      label: copy.navSheets,
      borderClass: 'border-[#EC2B7E]',
      mobileClass: 'text-[#BE185D] dark:text-[#FF69AA]',
    },
    {
      id: 'tutor',
      label: copy.navJarvis,
      borderClass: 'border-[#7C3AED]',
      mobileClass: 'text-[#6D28D9] dark:text-[#B794F4]',
    },
    {
      id: 'institutional',
      label: copy.navInstitutional,
      borderClass: 'border-[#D4F842]',
      mobileClass: 'text-[#182400] dark:text-[#D4F842]',
    },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[#F5F4EC] dark:bg-[#0E091B] text-[#1B1136] dark:text-[#F6F4EC] transition-colors">
      {/* Strict 3-Zone Top Bar with Light/Dark Toggle + 3-Bar Hamburger Menu */}
      <header className="sticky top-0 z-30 bg-[#F5F4EC]/92 dark:bg-[#0E091B]/92 backdrop-blur-md border-b border-[#1B1136]/10 dark:border-white/10">
        <div className="max-w-[1600px] mx-auto px-5 sm:px-8 lg:px-12 h-15 flex items-center justify-between gap-6">
          {/* Zone 1: Brand mark */}
          <button
            type="button"
            onClick={() => handleNavigate('overview')}
            className="inline-flex items-center gap-3 font-display text-lg font-bold tracking-tight text-[#1B1136] dark:text-[#F6F4EC] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <DeepLogo size={30} />
            <span>DEEP DEEP DEEP</span>
          </button>

          {/* Zone 2: Single-line nav links */}
          <nav
            aria-label="Navegação principal"
            className="hidden md:flex items-center gap-8 text-sm"
          >
            {navItems.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavigate(item.id)}
                  className={`py-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-[3px] ${
                    isActive
                      ? `text-[#1B1136] dark:text-[#F6F4EC] ${item.borderClass} font-bold`
                      : 'text-[#4C3F6E] dark:text-[#B9B0D8] border-transparent hover:text-[#1B1136] dark:hover:text-white font-semibold'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Theme switcher + Traditional 3-Bar Menu */}
          <div className="flex items-center gap-2.5 shrink-0 relative" ref={menuContainerRef}>
            {(!authReady || loadingCloud) && (
              <Loader2 className="w-4 h-4 animate-spin text-[#00B894]" />
            )}

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={prefs.theme === 'dark' ? copy.menuLightMode : copy.menuDarkMode}
              title={prefs.theme === 'dark' ? copy.menuLightMode : copy.menuDarkMode}
              className="p-2.5 rounded-xl bg-white dark:bg-[#18112D] border border-[#1B1136]/12 dark:border-white/12 text-[#1B1136] dark:text-[#D4F842] hover:bg-[#EAE8DC] dark:hover:bg-[#231A40] transition-colors cursor-pointer"
            >
              {prefs.theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              aria-expanded={menuOpen}
              aria-label="Abrir menu do sistema"
              className="p-2.5 rounded-xl bg-[#1B1136] dark:bg-[#D4F842] text-[#F5F4EC] dark:text-[#182400] hover:bg-[#2C1C56] dark:hover:bg-[#C3EB2B] transition-colors cursor-pointer"
            >
              {menuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>

            {/* 3-Bar System Dropdown */}
            {menuOpen && (
              <div className="absolute right-0 top-13 w-76 bg-white dark:bg-[#18112D] rounded-3xl border border-[#1B1136]/15 dark:border-white/15 p-3 shadow-xl z-40 space-y-1.5">
                <div className="px-3.5 py-2.5 rounded-2xl bg-[#F5F4EC] dark:bg-[#231A40] space-y-0.5">
                  <p className="text-xs font-bold text-[#1B1136] dark:text-[#F6F4EC] truncate">
                    {session.name}
                  </p>
                  <p className="text-[11px] font-mono text-[#047857] dark:text-[#2EE8C2] truncate">
                    RA {session.ra} · RG {session.institutionRg}
                  </p>
                  <p className="text-[11px] text-[#4C3F6E] dark:text-[#B9B0D8] truncate">
                    {session.institutionName}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    toggleTheme();
                  }}
                  className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl text-xs font-bold text-[#1B1136] dark:text-[#F6F4EC] hover:bg-[#F5F4EC] dark:hover:bg-[#231A40] cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2.5">
                    {prefs.theme === 'dark' ? (
                      <Sun className="w-4 h-4 text-[#D4F842]" />
                    ) : (
                      <Moon className="w-4 h-4 text-[#7C3AED]" />
                    )}
                    {prefs.theme === 'dark' ? copy.menuLightMode : copy.menuDarkMode}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    setSettingsOpen(true);
                  }}
                  className="w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-xs font-bold text-[#1B1136] dark:text-[#F6F4EC] hover:bg-[#F5F4EC] dark:hover:bg-[#231A40] cursor-pointer"
                >
                  <Settings className="w-4 h-4 text-[#00B894] dark:text-[#2EE8C2]" />
                  {copy.menuSettings}
                </button>

                <div className="border-t border-[#1B1136]/10 dark:border-white/10 pt-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      void signOut();
                    }}
                    className="w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-xs font-bold text-[#C23013] dark:text-[#FF8566] hover:bg-[#FFF0EB] dark:hover:bg-[#3A1914] cursor-pointer"
                  >
                    <LogOut className="w-4 h-4" />
                    {copy.menuSignOut}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Compact Mobile Nav Strip */}
        <nav
          aria-label="Navegação móvel"
          className="flex md:hidden items-center justify-around border-t border-[#1B1136]/8 dark:border-white/10 px-2 h-10 bg-white/85 dark:bg-[#18112D]/90"
        >
          {navItems.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item.id)}
                className={`px-2 py-1 text-xs whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive ? `${item.mobileClass} font-bold` : 'text-[#4C3F6E] dark:text-[#B9B0D8] font-semibold'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>
      </header>

      {authError && (
        <div className="max-w-[1600px] w-full mx-auto px-5 sm:px-8 lg:px-12 pt-5">
          <div className="bg-[#FFF0EB] dark:bg-[#3A1914] border border-[#FF5C35]/30 text-[#C23013] dark:text-[#FF8566] rounded-2xl px-4 py-3 text-xs font-bold">
            {authError}
          </div>
        </div>
      )}

      {/* Parallel mounted tabs */}
      <main className="flex-1 max-w-[1600px] w-full mx-auto px-5 sm:px-8 lg:px-12 py-10 sm:py-12">
        <div className={activeTab === 'overview' ? 'block' : 'hidden'} aria-hidden={activeTab !== 'overview'}>
          <OverviewView
            settings={settings}
            onUpdateSettings={updateSettings}
            routines={routines}
            onToggleRoutine={(block) =>
              void saveRoutineBlock({ ...block, completed: !block.completed })
            }
            spreadsheets={spreadsheets}
            sources={sources}
            flashcards={flashcards}
            soundEnabled={prefs.soundEnabled}
            notificationsEnabled={prefs.notificationsEnabled}
            onNavigate={handleNavigate}
          />
        </div>

        <div className={activeTab === 'routine' ? 'block' : 'hidden'} aria-hidden={activeTab !== 'routine'}>
          <RoutineView
            routines={routines}
            homeAddress={settings.homeAddress ?? ''}
            onUpdateHomeAddress={(addr) =>
              void updateSettings({ ...settings, homeAddress: addr })
            }
            onSaveBlock={saveRoutineBlock}
            onReplaceAll={replaceAllRoutines}
            onDeleteBlock={deleteRoutineBlock}
            onAskJarvisAboutTopic={(topic) => handleNavigate('tutor', topic)}
          />
        </div>

        <div className={activeTab === 'sheets' ? 'block' : 'hidden'} aria-hidden={activeTab !== 'sheets'}>
          <SpreadsheetView
            spreadsheets={spreadsheets}
            onSaveSheet={saveSpreadsheet}
            onDeleteSheet={deleteSpreadsheet}
          />
        </div>

        <div className={activeTab === 'tutor' ? 'block' : 'hidden'} aria-hidden={activeTab !== 'tutor'}>
          <GeminiTutorView
            initialTopic={tutorTopicHint}
            routines={routines}
            sources={sources}
            onSaveSource={saveSource}
            onDeleteSource={deleteSource}
            flashcards={flashcards}
            notes={notes}
            chats={chats}
            onSaveChat={saveChat}
            onAppendChatMessage={appendChatMessage}
            onDeleteChat={deleteChat}
            onSaveFlashcard={saveFlashcard}
            onAddFlashcardsBatch={addFlashcardsBatch}
            onDeleteFlashcard={deleteFlashcard}
            onSaveNote={saveNote}
            onDeleteNote={deleteNote}
          />
        </div>

        <div
          className={activeTab === 'institutional' ? 'block' : 'hidden'}
          aria-hidden={activeTab !== 'institutional'}
        >
          <InstitutionalView
            session={session}
            onAdoptRoutineBlock={(blockData) => {
              const id =
                typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
                  ? crypto.randomUUID()
                  : `inst_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
              void saveRoutineBlock({ ...blockData, id });
            }}
          />
        </div>
      </main>

      <footer className="border-t border-[#1B1136]/10 dark:border-white/10 bg-white/60 dark:bg-[#18112D]/60 mt-16">
        <div className="max-w-[1600px] mx-auto px-5 sm:px-8 lg:px-12 py-7 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#4C3F6E] dark:text-[#B9B0D8]">
          <span className="font-display font-bold text-[#1B1136] dark:text-[#F6F4EC]">
            {copy.footerTagline}
          </span>
          <span className="font-mono">
            {copy.footerCloudPrefix} {session.name} · RA {session.ra} · {session.institutionName} (RG{' '}
            {session.institutionRg})
          </span>
        </div>
      </footer>

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        prefs={prefs}
        onUpdatePrefs={updatePrefs}
        onResetPrefs={resetPrefs}
        homeAddress={settings.homeAddress ?? ''}
        onUpdateHomeAddress={(addr) => void updateSettings({ ...settings, homeAddress: addr })}
        session={session}
        onSignOut={() => void signOut()}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <StudyStudioApp />
    </ErrorBoundary>
  );
}
