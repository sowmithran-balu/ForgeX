import { Menu } from 'lucide-react';
import { useEffect } from 'react';
import { GlassEffects } from './components/glass/GlassEffects';
import { BackendPanel } from './components/BackendPanel';
import { CommandPalette } from './components/CommandPalette';
import { CustomizeView } from './components/CustomizeView';
import { HomeView } from './components/HomeView';
import { RunThread } from './components/RunThread';
import { SettingsView } from './components/settings/SettingsView';
import { Sidebar } from './components/Sidebar';
import { Toast } from './components/Toast';
import { WorkspacePage } from './components/WorkspacePage';
import { useForgeStore } from './store/useForgeStore';

export function App() {
  const view = useForgeStore((s) => s.view);
  const mobileDrawerOpen = useForgeStore((s) => s.mobileDrawerOpen);
  const commandPaletteOpen = useForgeStore((s) => s.commandPaletteOpen);
  const hydrate = useForgeStore((s) => s.hydrate);
  const initBackendListeners = useForgeStore((s) => s.initBackendListeners);
  const refreshBackendStatus = useForgeStore((s) => s.refreshBackendStatus);
  const setMobileDrawerOpen = useForgeStore((s) => s.setMobileDrawerOpen);
  const setCommandPaletteOpen = useForgeStore((s) => s.setCommandPaletteOpen);

  useEffect(() => {
    void hydrate();
    void refreshBackendStatus();
    return initBackendListeners();
  }, [hydrate, initBackendListeners, refreshBackendStatus]);

  useEffect(() => {
    const handleGlobalKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen(!commandPaletteOpen);
      }
    };
    window.addEventListener('keydown', handleGlobalKey);
    return () => window.removeEventListener('keydown', handleGlobalKey);
  }, [commandPaletteOpen, setCommandPaletteOpen]);

  return (
    <div className="app-shell glass-app">
      <div className="glass-ambient" aria-hidden="true">
        <span />
      </div>
      <GlassEffects />

      <Sidebar />

      <main className="main-area">
        <div className="mobile-topbar glass-sidebar">
          <button
            type="button"
            className="mobile-menu-btn"
            aria-label="Open navigation"
            aria-expanded={mobileDrawerOpen}
            onClick={() => setMobileDrawerOpen(true)}
          >
            <Menu size={16} aria-hidden="true" />
          </button>
          <div className="sidebar-brand">
            <span className="brand-tile" aria-hidden="true">
              fx
            </span>
            <span className="brand-name">ForgeX</span>
          </div>
          <div style={{ width: 34 }} aria-hidden="true" />
        </div>

        {view === 'home' && <HomeView />}
        {view === 'run' && <RunThread />}
        {view === 'workspace' && <WorkspacePage />}
        {view === 'custom' && <CustomizeView />}
        {view === 'settings' && <SettingsView />}
        {view === 'backend' && <BackendPanel />}
      </main>

      <CommandPalette />
      <Toast />
    </div>
  );
}

export default App;
