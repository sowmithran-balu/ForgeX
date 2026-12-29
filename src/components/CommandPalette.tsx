import { Search } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useForgeStore } from '../store/useForgeStore';

interface PaletteCommand {
  id: string;
  label: string;
  shortcut?: string;
  run: () => void;
}

export function CommandPalette() {
  const open = useForgeStore((s) => s.commandPaletteOpen);
  const setOpen = useForgeStore((s) => s.setCommandPaletteOpen);
  const startNewChat = useForgeStore((s) => s.startNewChat);
  const openWorkspace = useForgeStore((s) => s.openWorkspace);
  const setView = useForgeStore((s) => s.setView);
  const setCustomizeTab = useForgeStore((s) => s.setCustomizeTab);
  const setMode = useForgeStore((s) => s.setMode);
  const toggleTheme = useForgeStore((s) => s.toggleTheme);
  const clearConversations = useForgeStore((s) => s.clearConversations);
  const condenseActiveConversation = useForgeStore((s) => s.condenseActiveConversation);

  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const dialogRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  const commands = useMemo<PaletteCommand[]>(
    () => [
      {
        id: 'new-chat',
        label: 'New chat (/new)',
        run: () => {
          startNewChat();
          setOpen(false);
        },
      },
      {
        id: 'open-workspace',
        label: 'Open Workspace IDE',
        run: () => {
          openWorkspace();
          setOpen(false);
        },
      },
      {
        id: 'open-settings',
        label: 'Open Settings (/settings)',
        run: () => {
          setView('settings');
          setOpen(false);
        },
      },
      {
        id: 'open-backend',
        label: 'Open OpenHands Backend',
        run: () => {
          setView('backend');
          setOpen(false);
        },
      },
      {
        id: 'open-customize',
        label: 'Open Customize / MCP Servers (/mcp)',
        run: () => {
          setCustomizeTab('mcp');
          setView('custom');
          setOpen(false);
        },
      },
      {
        id: 'condense',
        label: 'Condense conversation history (/condense)',
        run: () => {
          setOpen(false);
          void condenseActiveConversation();
        },
      },
      {
        id: 'go-automations',
        label: 'Go to Automations',
        run: () => {
          setView('home');
          setMode('automate');
          setOpen(false);
          requestAnimationFrame(() => {
            document.getElementById('automations-section')?.scrollIntoView({
              behavior: 'smooth',
              block: 'nearest',
            });
          });
        },
      },
      {
        id: 'toggle-theme',
        label: 'Toggle light or dark theme',
        run: () => {
          toggleTheme();
          setOpen(false);
        },
      },
      {
        id: 'clear-conversations',
        label: 'Clear conversations',
        run: () => {
          clearConversations();
          setOpen(false);
        },
      },
    ],
    [
      clearConversations,
      condenseActiveConversation,
      openWorkspace,
      setCustomizeTab,
      setMode,
      setOpen,
      setView,
      startNewChat,
      toggleTheme,
    ],
  );

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return commands;
    return commands.filter((cmd) => cmd.label.toLowerCase().includes(q));
  }, [commands, query]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query, open]);

  useEffect(() => {
    if (open) {
      previousFocusRef.current = document.activeElement as HTMLElement | null;
      setQuery('');
      setSelectedIndex(0);
      requestAnimationFrame(() => {
        inputRef.current?.focus();
      });
    } else if (previousFocusRef.current) {
      previousFocusRef.current.focus();
      previousFocusRef.current = null;
    }
  }, [open]);

  if (!open) return null;

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      setOpen(false);
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (matches.length > 0) {
        setSelectedIndex((idx) => (idx + 1) % matches.length);
      }
      return;
    }

    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (matches.length > 0) {
        setSelectedIndex((idx) => (idx - 1 + matches.length) % matches.length);
      }
      return;
    }

    if (e.key === 'Enter') {
      e.preventDefault();
      const target = matches[selectedIndex] ?? matches[0];
      if (target) {
        target.run();
      }
      return;
    }

    if (e.key === 'Tab' && dialogRef.current) {
      const focusables = dialogRef.current.querySelectorAll<HTMLElement>(
        'input, button, [tabindex]:not([tabindex="-1"])',
      );
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  };

  return (
    <div
      className="modal-backdrop"
      onClick={() => setOpen(false)}
      onKeyDown={handleKeyDown}
    >
      <div
        ref={dialogRef}
        className="command-palette glass-surface glass-menu"
        role="dialog"
        aria-modal="true"
        aria-label="Command palette"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="palette-input-row">
          <Search size={15} aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            className="palette-input"
            placeholder="Type a command or /slash command..."
            aria-label="Search commands"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <kbd className="keycap">ESC</kbd>
        </div>

        <div className="palette-list" role="listbox" aria-label="Available commands">
          {matches.length === 0 ? (
            <div className="palette-empty">No matching commands</div>
          ) : (
            matches.map((cmd, idx) => (
              <button
                key={cmd.id}
                type="button"
                role="option"
                aria-selected={idx === selectedIndex}
                className={`palette-item glass-pill ${idx === selectedIndex ? 'highlighted' : ''}`}
                onClick={cmd.run}
                onMouseEnter={() => setSelectedIndex(idx)}
              >
                <span>{cmd.label}</span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
