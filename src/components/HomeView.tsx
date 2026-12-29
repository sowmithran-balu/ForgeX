import { Clock, Code2, GitBranch, Plug, X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useForgeStore } from '../store/useForgeStore';
import { AgentStrip } from './AgentStrip';
import { AutomationsList } from './AutomationsList';
import { Composer } from './Composer';
import { RecommendedCards } from './RecommendedCards';

export function HomeView() {
  const mode = useForgeStore((s) => s.mode);
  const branch = useForgeStore((s) => s.branch);
  const openDropdown = useForgeStore((s) => s.openDropdown);
  const extensions = useForgeStore((s) => s.extensions);
  const settings = useForgeStore((s) => s.settings);

  const setMode = useForgeStore((s) => s.setMode);
  const cycleBranch = useForgeStore((s) => s.cycleBranch);
  const clearBranch = useForgeStore((s) => s.clearBranch);
  const restoreBranch = useForgeStore((s) => s.restoreBranch);
  const setOpenDropdown = useForgeStore((s) => s.setOpenDropdown);
  const toggleExtension = useForgeStore((s) => s.toggleExtension);
  const setDraft = useForgeStore((s) => s.setDraft);

  const composerTextareaRef = useRef<HTMLTextAreaElement>(null);
  const pluginsAnchorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (openDropdown !== 'plugins') return;
    const handleOutside = (e: MouseEvent) => {
      if (
        pluginsAnchorRef.current &&
        !pluginsAnchorRef.current.contains(e.target as Node)
      ) {
        setOpenDropdown(null);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenDropdown(null);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [openDropdown, setOpenDropdown]);

  const handleSelectRecommended = (starterPrompt: string) => {
    setDraft(starterPrompt);
    requestAnimationFrame(() => {
      composerTextareaRef.current?.focus();
    });
  };

  return (
    <div className="main-scroll">
      <div className="main-container hero-glow-layer">
        <div className="hero-glow glass-halo" aria-hidden="true" />

        <header className="home-hero">
          <h1 className="home-title">
            What do you want to <span className="gradient-text">work on?</span>
          </h1>
          <p className="home-subtitle">
            Plan, implement, debug, test and review with agents that share your project
            context.
          </p>

          <AgentStrip />

          <div
            className="segmented-control glass-surface glass-pill"
            role="group"
            aria-label="Workspace mode"
          >
            <button
              type="button"
              className="segment-btn glass-pill"
              aria-pressed={mode === 'code'}
              onClick={() => setMode('code')}
            >
              <Code2 size={14} aria-hidden="true" />
              <span>{'</> Code'}</span>
            </button>
            <button
              type="button"
              className="segment-btn glass-pill"
              aria-pressed={mode === 'automate'}
              onClick={() => setMode('automate')}
            >
              <Clock size={14} aria-hidden="true" />
              <span>Automate</span>
            </button>
          </div>
        </header>

        <Composer textareaRef={composerTextareaRef} />

        <div className="chips-row" aria-label="Workspace context">
          <span className="meta-chip glass-pill">
            <span className="status-dot complete" aria-hidden="true" />
            <span>{settings.selectedRepo || 'owner/repo'}</span>
          </span>

          {branch ? (
            <span className="meta-chip-group">
              <button
                type="button"
                className="meta-chip glass-pill"
                onClick={cycleBranch}
                title="Click to cycle branch"
              >
                <GitBranch size={13} aria-hidden="true" />
                <span>{branch}</span>
              </button>
              <button
                type="button"
                className="branch-clear-btn"
                aria-label="Clear branch"
                onClick={clearBranch}
              >
                <X size={13} aria-hidden="true" />
              </button>
            </span>
          ) : (
            <button type="button" className="meta-chip glass-pill" onClick={restoreBranch}>
              <GitBranch size={13} aria-hidden="true" />
              <span>+ Branch</span>
            </button>
          )}

          <div className="dropdown-anchor" ref={pluginsAnchorRef}>
            <button
              type="button"
              className="meta-chip glass-pill"
              aria-expanded={openDropdown === 'plugins'}
              aria-haspopup="dialog"
              onClick={() =>
                setOpenDropdown(openDropdown === 'plugins' ? null : 'plugins')
              }
            >
              <Plug size={13} aria-hidden="true" />
              <span>Plugins</span>
            </button>

            {openDropdown === 'plugins' && (
              <div
                className="plugins-popover glass-surface glass-menu"
                role="dialog"
                aria-label="Plugins and extensions"
              >
                {extensions.map((group) => (
                  <div key={group.group}>
                    <div className="popover-group-title">{group.group}</div>
                    {group.items.map((item) => (
                      <div key={item.id} className="popover-item-row">
                        <span className="popover-item-name">{item.name}</span>
                        <button
                          type="button"
                          className="toggle-switch glass-switch"
                          aria-label={`Toggle ${item.name}`}
                          aria-pressed={item.enabled}
                          onClick={() => toggleExtension(group.group, item.id)}
                        >
                          <span className="toggle-thumb" aria-hidden="true" />
                        </button>
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <RecommendedCards onSelectPrompt={handleSelectRecommended} />

        <AutomationsList />
      </div>
    </div>
  );
}
