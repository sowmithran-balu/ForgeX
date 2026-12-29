import {
  ArrowUp,
  ChevronDown,
  Clock,
  Code2,
  Cpu,
  Mic,
  Plus,
  Sparkles,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  AGENTS,
  AUTOMATE_PLACEHOLDER,
  CODE_PLACEHOLDERS,
  CONTEXT_OPTIONS,
  PERMISSION_OPTIONS,
} from '../data/defaults';
import { useForgeStore } from '../store/useForgeStore';
import type { AgentSelection } from '../types/forge';

interface ComposerProps {
  textareaRef?: React.RefObject<HTMLTextAreaElement | null>;
  forceCodeMode?: boolean;
}

export function Composer({ textareaRef, forceCodeMode = false }: ComposerProps) {
  const mode = useForgeStore((s) => s.mode);
  const effectiveMode = forceCodeMode ? 'code' : mode;
  const permission = useForgeStore((s) => s.permission);
  const agent = useForgeStore((s) => s.agent);
  const contextChips = useForgeStore((s) => s.contextChips);
  const draft = useForgeStore((s) => s.draft);
  const openDropdown = useForgeStore((s) => s.openDropdown);
  const settings = useForgeStore((s) => s.settings);

  const setDraft = useForgeStore((s) => s.setDraft);
  const setOpenDropdown = useForgeStore((s) => s.setOpenDropdown);
  const addContextChip = useForgeStore((s) => s.addContextChip);
  const removeContextChip = useForgeStore((s) => s.removeContextChip);
  const setPermission = useForgeStore((s) => s.setPermission);
  const setAgent = useForgeStore((s) => s.setAgent);
  const setActiveLlmProfile = useForgeStore((s) => s.setActiveLlmProfile);
  const submitDraft = useForgeStore((s) => s.submitDraft);
  const showToast = useForgeStore((s) => s.showToast);

  const internalRef = useRef<HTMLTextAreaElement>(null);
  const inputRef = textareaRef ?? internalRef;
  const toolbarRef = useRef<HTMLDivElement>(null);

  const [isFocused, setIsFocused] = useState(false);
  const [placeholderIdx, setPlaceholderIdx] = useState(0);

  const activeProfile =
    settings.llmProfiles.find((p) => p.id === settings.activeLlmProfileId) ??
    settings.llmProfiles[0];

  useEffect(() => {
    if (draft.length > 0 || isFocused || effectiveMode === 'automate') {
      return;
    }
    const timer = window.setInterval(() => {
      setPlaceholderIdx((i) => (i + 1) % CODE_PLACEHOLDERS.length);
    }, 3000);
    return () => window.clearInterval(timer);
  }, [draft, isFocused, effectiveMode]);

  useEffect(() => {
    if (!openDropdown || openDropdown === 'plugins') return;
    const handleOutside = (e: MouseEvent) => {
      if (toolbarRef.current && !toolbarRef.current.contains(e.target as Node)) {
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

  const placeholder =
    effectiveMode === 'automate'
      ? AUTOMATE_PLACEHOLDER
      : CODE_PLACEHOLDERS[placeholderIdx];

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void submitDraft();
    }
  };

  const agentOptions: { value: AgentSelection; description: string }[] = [
    { value: 'Auto', description: 'Orchestrate team' },
    ...AGENTS.map((a) => ({ value: a.name as AgentSelection, description: 'Single agent' })),
  ];

  return (
    <div className="composer-card glass-surface glass-composer">
      <textarea
        ref={inputRef}
        className="composer-textarea"
        rows={2}
        value={draft}
        placeholder={placeholder}
        aria-label="Goal prompt"
        onFocus={() => setIsFocused(true)}
        onBlur={() => setIsFocused(false)}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={handleKeyDown}
      />

      {contextChips.length > 0 && (
        <div className="composer-context-row" aria-label="Attached context">
          {contextChips.map((chip) => (
            <span key={chip} className="context-chip glass-pill">
              <span>{chip}</span>
              <button
                type="button"
                className="chip-remove-btn"
                aria-label={`Remove ${chip}`}
                onClick={() => removeContextChip(chip)}
              >
                <X size={12} aria-hidden="true" />
              </button>
            </span>
          ))}
        </div>
      )}

      <div className="composer-toolbar glass-surface glass-pill" ref={toolbarRef}>
        {/* Context + menu */}
        <div className="dropdown-anchor">
          <button
            type="button"
            className="toolbar-icon-btn glass-pill"
            aria-label="Add context"
            aria-expanded={openDropdown === 'context'}
            aria-haspopup="menu"
            onClick={() =>
              setOpenDropdown(openDropdown === 'context' ? null : 'context')
            }
          >
            <Plus size={15} aria-hidden="true" />
          </button>

          {openDropdown === 'context' && (
            <div className="dropdown-menu glass-surface glass-menu" role="menu" aria-label="Context sources">
              {CONTEXT_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  role="menuitem"
                  className="dropdown-item"
                  onClick={() => addContextChip(opt.value)}
                >
                  <span className="mono">{opt.value}</span>
                  <span className="dropdown-item-sub">{opt.description}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Mode label */}
        <span className="mode-badge glass-pill" aria-label={`Mode: ${effectiveMode}`}>
          {effectiveMode === 'automate' ? (
            <>
              <Clock size={13} aria-hidden="true" />
              <span>Automate</span>
            </>
          ) : (
            <>
              <Code2 size={13} aria-hidden="true" />
              <span>{'</> Code'}</span>
            </>
          )}
        </span>

        {/* Permission dropdown */}
        <div className="dropdown-anchor">
          <button
            type="button"
            className="toolbar-btn glass-pill"
            aria-expanded={openDropdown === 'permission'}
            aria-haspopup="menu"
            onClick={() =>
              setOpenDropdown(openDropdown === 'permission' ? null : 'permission')
            }
          >
            <span>{permission}</span>
            <ChevronDown size={13} aria-hidden="true" />
          </button>

          {openDropdown === 'permission' && (
            <div className="dropdown-menu glass-surface glass-menu" role="menu" aria-label="Permission policy">
              {PERMISSION_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  role="menuitemradio"
                  aria-checked={permission === opt.value}
                  className={`dropdown-item glass-pill ${permission === opt.value ? 'selected' : ''}`}
                  onClick={() => setPermission(opt.value)}
                >
                  <span>{opt.value}</span>
                  <span className="dropdown-item-sub">{opt.description}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Agent dropdown */}
        <div className="dropdown-anchor">
          <button
            type="button"
            className="toolbar-btn glass-pill"
            aria-expanded={openDropdown === 'agent'}
            aria-haspopup="menu"
            onClick={() => setOpenDropdown(openDropdown === 'agent' ? null : 'agent')}
          >
            <Sparkles size={13} aria-hidden="true" />
            <span>{agent}</span>
            <ChevronDown size={13} aria-hidden="true" />
          </button>

          {openDropdown === 'agent' && (
            <div className="dropdown-menu glass-surface glass-menu" role="menu" aria-label="Agent selection">
              {agentOptions.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  role="menuitemradio"
                  aria-checked={agent === opt.value}
                  className={`dropdown-item glass-pill ${agent === opt.value ? 'selected' : ''}`}
                  onClick={() => setAgent(opt.value)}
                >
                  <span>{opt.value}</span>
                  <span className="dropdown-item-sub">{opt.description}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* LLM Profile selector */}
        <div className="dropdown-anchor">
          <button
            type="button"
            className="toolbar-btn glass-pill"
            aria-expanded={openDropdown === 'llm'}
            aria-haspopup="menu"
            onClick={() => setOpenDropdown(openDropdown === 'llm' ? null : 'llm')}
          >
            <Cpu size={13} aria-hidden="true" />
            <span>{activeProfile?.name || 'Default Profile'}</span>
            <ChevronDown size={13} aria-hidden="true" />
          </button>

          {openDropdown === 'llm' && (
            <div className="dropdown-menu glass-surface glass-menu" role="menu" aria-label="LLM profile">
              {settings.llmProfiles.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={p.id === activeProfile?.id}
                  className={`dropdown-item glass-pill ${p.id === activeProfile?.id ? 'selected' : ''}`}
                  onClick={() => {
                    setActiveLlmProfile(p.id);
                    setOpenDropdown(null);
                  }}
                >
                  <span>{p.name}</span>
                  <span className="dropdown-item-sub mono">
                    {(p.advanced ? p.customModel : p.model).split('/').pop()}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="composer-toolbar-spacer" />

        <button
          type="button"
          className="toolbar-icon-btn glass-pill"
          aria-label="Voice input"
          onClick={() => showToast('Voice input is not available')}
        >
          <Mic size={15} aria-hidden="true" />
        </button>

        <button
          type="button"
          className="send-btn glass-send glass-interactive"
          aria-label="Send"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => void submitDraft()}
        >
          <ArrowUp size={16} strokeWidth={2.25} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
