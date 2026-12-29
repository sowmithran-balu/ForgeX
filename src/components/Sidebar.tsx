import {
  ChevronDown,
  Clock,
  FolderGit2,
  FolderPlus,
  ListFilter,
  MessageSquarePlus,
  Search,
  Server,
  Settings,
  Sliders,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { useForgeStore } from '../store/useForgeStore';
import { ConversationList } from './ConversationList';

export function Sidebar() {
  const view = useForgeStore((s) => s.view);
  const mode = useForgeStore((s) => s.mode);
  const theme = useForgeStore((s) => s.theme);
  const filterOpen = useForgeStore((s) => s.filterOpen);
  const filterQuery = useForgeStore((s) => s.filterQuery);
  const statusFilter = useForgeStore((s) => s.statusFilter);
  const mobileDrawerOpen = useForgeStore((s) => s.mobileDrawerOpen);
  const backendStatus = useForgeStore((s) => s.backendStatus);

  const startNewChat = useForgeStore((s) => s.startNewChat);
  const openWorkspace = useForgeStore((s) => s.openWorkspace);
  const workspaceOpen = useForgeStore((s) => s.workspaceOpen);
  const setView = useForgeStore((s) => s.setView);
  const setMode = useForgeStore((s) => s.setMode);
  const setFilterOpen = useForgeStore((s) => s.setFilterOpen);
  const setFilterQuery = useForgeStore((s) => s.setFilterQuery);
  const setStatusFilter = useForgeStore((s) => s.setStatusFilter);
  const setCommandPaletteOpen = useForgeStore((s) => s.setCommandPaletteOpen);
  const setMobileDrawerOpen = useForgeStore((s) => s.setMobileDrawerOpen);
  const toggleTheme = useForgeStore((s) => s.toggleTheme);
  const showToast = useForgeStore((s) => s.showToast);

  const handleOpenCustomize = () => {
    setView('custom');
    setMobileDrawerOpen(false);
  };

  const handleOpenSettings = () => {
    setView('settings');
    setMobileDrawerOpen(false);
  };

  const handleOpenBackend = () => {
    setView('backend');
    setMobileDrawerOpen(false);
  };

  const handleOpenAutomate = () => {
    setView('home');
    setMode('automate');
    setMobileDrawerOpen(false);
    requestAnimationFrame(() => {
      document.getElementById('automations-section')?.scrollIntoView({
        behavior: 'smooth',
        block: 'nearest',
      });
    });
  };

  return (
    <>
      <div
        className={`drawer-backdrop ${mobileDrawerOpen ? 'visible' : ''}`}
        onClick={() => setMobileDrawerOpen(false)}
        aria-hidden="true"
      />
      <aside
        className={`sidebar glass-sidebar ${mobileDrawerOpen ? 'open' : ''}`}
        aria-label="Primary navigation"
      >
        <div className="sidebar-brand-row">
          <div className="sidebar-brand">
            <span className="brand-tile" aria-hidden="true">
              fx
            </span>
            <span className="brand-name">ForgeX</span>
          </div>
          <button
            type="button"
            className="sidebar-close-btn"
            aria-label="Close navigation"
            onClick={() => setMobileDrawerOpen(false)}
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        <button
          type="button"
          className="search-commands-btn"
          onClick={() => setCommandPaletteOpen(true)}
        >
          <span className="search-commands-left">
            <Search size={14} aria-hidden="true" />
            <span>Search commands</span>
          </span>
          <kbd className="keycap">CTRL+K</kbd>
        </button>

        <nav className="sidebar-nav" aria-label="Views">
          <button
            type="button"
            className={`nav-item ${view === 'home' && mode === 'code' ? 'active' : ''}`}
            onClick={startNewChat}
          >
            <MessageSquarePlus size={15} aria-hidden="true" />
            <span>New Chat</span>
          </button>
          <button
            type="button"
            className={`nav-item ${view === 'workspace' || (view === 'run' && workspaceOpen) ? 'active' : ''}`}
            onClick={openWorkspace}
          >
            <FolderGit2 size={15} aria-hidden="true" />
            <span>Workspace</span>
          </button>
          <button
            type="button"
            className={`nav-item ${view === 'custom' ? 'active' : ''}`}
            onClick={handleOpenCustomize}
          >
            <SlidersHorizontal size={15} aria-hidden="true" />
            <span>Customize</span>
          </button>
          <button
            type="button"
            className={`nav-item ${view === 'home' && mode === 'automate' ? 'active' : ''}`}
            onClick={handleOpenAutomate}
          >
            <Clock size={15} aria-hidden="true" />
            <span>Automate</span>
          </button>
          <button
            type="button"
            className={`nav-item ${view === 'settings' ? 'active' : ''}`}
            onClick={handleOpenSettings}
          >
            <Sliders size={15} aria-hidden="true" />
            <span>Settings</span>
          </button>
          <button
            type="button"
            className={`nav-item ${view === 'backend' ? 'active' : ''}`}
            onClick={handleOpenBackend}
            title={`Backend status: ${backendStatus.status}`}
          >
            <Server size={15} aria-hidden="true" />
            <span>Backend</span>
            <span
              className={`status-dot ${
                backendStatus.healthy
                  ? 'complete'
                  : backendStatus.status === 'starting'
                    ? 'running'
                    : 'blocked'
              }`}
              style={{ marginLeft: 'auto' }}
              aria-hidden="true"
            />
          </button>
        </nav>

        <div className="conversations-section">
          <div className="conversations-header">
            <span className="conversations-title">Conversations</span>
            <div className="conversations-actions">
              <button
                type="button"
                className="icon-btn"
                aria-label="New folder"
                onClick={() => showToast('New folder is not available yet')}
              >
                <FolderPlus size={14} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="icon-btn"
                aria-label="Filter conversations"
                aria-pressed={filterOpen}
                onClick={() => setFilterOpen(!filterOpen)}
              >
                <ListFilter size={14} aria-hidden="true" />
              </button>
            </div>
          </div>

          {filterOpen && (
            <div className="filter-input-wrap">
              <input
                type="search"
                className="filter-input"
                placeholder="Filter titles or repos..."
                aria-label="Filter conversation titles"
                value={filterQuery}
                onChange={(e) => setFilterQuery(e.target.value)}
                autoFocus
              />
              <select
                className="filter-input"
                aria-label="Filter by status"
                value={statusFilter}
                onChange={(e) =>
                  setStatusFilter(e.target.value as typeof statusFilter)
                }
                style={{ marginTop: 6 }}
              >
                <option value="all">All statuses</option>
                <option value="running">Running</option>
                <option value="paused">Paused</option>
                <option value="complete">Complete</option>
                <option value="blocked">Blocked</option>
              </select>
            </div>
          )}

          <ConversationList />
        </div>

        <div className="sidebar-footer">
          <button
            type="button"
            className="workspace-pill"
            onClick={openWorkspace}
            title="Open split-pane Workspace IDE"
          >
            <span className="workspace-dot" aria-hidden="true" />
            <span className="workspace-label">Personal Workspace</span>
          </button>
          <div className="footer-actions">
            <button
              type="button"
              className="icon-btn"
              aria-label="Workspace options"
              onClick={handleOpenSettings}
            >
              <ChevronDown size={14} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="icon-btn"
              aria-label="Toggle light or dark theme"
              aria-pressed={theme === 'dark'}
              onClick={toggleTheme}
              title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
            >
              <Settings size={14} aria-hidden="true" />
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}
