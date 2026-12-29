import {
  ChevronDown,
  ChevronUp,
  Download,
  FolderGit2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  Square,
  Trash2,
} from 'lucide-react';
import { useState } from 'react';
import { AGENT_SHADE_MAP } from '../data/defaults';
import { useForgeStore } from '../store/useForgeStore';
import { AgentStrip } from './AgentStrip';
import { Composer } from './Composer';
import { PermissionGate } from './PermissionGate';
import { WorkspaceIdePane } from './WorkspaceIdePane';

export function RunThread() {
  const conversations = useForgeStore((s) => s.conversations);
  const activeConversationId = useForgeStore((s) => s.activeConversationId);
  const settings = useForgeStore((s) => s.settings);
  const workspaceOpen = useForgeStore((s) => s.workspaceOpen);
  const busy = useForgeStore((s) => s.busy);

  const setWorkspaceOpen = useForgeStore((s) => s.setWorkspaceOpen);
  const pauseActiveRun = useForgeStore((s) => s.pauseActiveRun);
  const resumeActiveRun = useForgeStore((s) => s.resumeActiveRun);
  const stopActiveRun = useForgeStore((s) => s.stopActiveRun);
  const retryLastTurn = useForgeStore((s) => s.retryLastTurn);
  const condenseActiveConversation = useForgeStore((s) => s.condenseActiveConversation);
  const switchProfileMidRun = useForgeStore((s) => s.switchProfileMidRun);
  const renameConversation = useForgeStore((s) => s.renameConversation);
  const deleteConversation = useForgeStore((s) => s.deleteConversation);
  const exportConversationJson = useForgeStore((s) => s.exportConversationJson);
  const showToast = useForgeStore((s) => s.showToast);

  const [renaming, setRenaming] = useState(false);
  const [titleDraft, setTitleDraft] = useState('');
  const [collapsedEvents, setCollapsedEvents] = useState<Record<string, boolean>>({});

  const conversation = conversations.find((c) => c.id === activeConversationId);

  if (!conversation) {
    return null;
  }

  const allEvents = conversation.turns.flatMap((t) => t.events ?? []);
  const shortConvId = (conversation.backendConversationId || conversation.id).slice(-6);

  const handleExport = () => {
    const json = exportConversationJson(conversation.id);
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(json);
    }
    showToast('Conversation exported (secrets redacted)');
  };

  const toggleEventCollapse = (id: string) => {
    setCollapsedEvents((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const statusText = busy
    ? 'Agent is running task'
    : conversation.status === 'paused'
      ? 'Agent paused'
      : conversation.status === 'blocked'
        ? 'Blocked by permission policy'
        : conversation.turns.length === 0
          ? 'Workspace ready'
          : 'Task complete';

  return (
    <div className={workspaceOpen ? 'workspace-ide-split' : 'run-shell'}>
      <div className={workspaceOpen ? 'ide-left-pane run-view' : 'run-view'}>
        <header className="run-header">
          <div className="run-header-inner">
            <div className="run-title-group">
              {renaming ? (
                <form
                  className="inline-input-row"
                  onSubmit={(e) => {
                    e.preventDefault();
                    renameConversation(conversation.id, titleDraft);
                    setRenaming(false);
                  }}
                >
                  <input
                    type="text"
                    className="field-input"
                    aria-label="Rename conversation"
                    value={titleDraft}
                    onChange={(e) => setTitleDraft(e.target.value)}
                    autoFocus
                  />
                  <button type="submit" className="btn-secondary">
                    Save
                  </button>
                </form>
              ) : (
                <button
                  type="button"
                  className="run-title"
                  title={`${conversation.title} (click to rename)`}
                  onClick={() => {
                    setTitleDraft(conversation.title);
                    setRenaming(true);
                  }}
                >
                  {conversation.title}
                </button>
              )}
              <AgentStrip />
            </div>

            <div className="run-controls-bar" role="toolbar" aria-label="Conversation controls">
              <select
                className="field-input mono run-profile-select"
                aria-label="Switch LLM profile mid-conversation"
                value={settings.activeLlmProfileId}
                onChange={(e) => void switchProfileMidRun(e.target.value)}
              >
                {settings.llmProfiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>

              {conversation.status === 'paused' ? (
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="Resume conversation"
                  title="Resume"
                  onClick={() => void resumeActiveRun()}
                >
                  <Play size={14} aria-hidden="true" />
                </button>
              ) : (
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="Pause conversation"
                  title="Pause"
                  onClick={() => void pauseActiveRun()}
                >
                  <Pause size={14} aria-hidden="true" />
                </button>
              )}

              <button
                type="button"
                className="icon-btn"
                aria-label="Stop run"
                title="Stop"
                onClick={() => void stopActiveRun()}
              >
                <Square size={14} aria-hidden="true" />
              </button>

              <button
                type="button"
                className="icon-btn"
                aria-label="Retry last turn"
                title="Retry"
                onClick={() => void retryLastTurn()}
              >
                <RotateCcw size={14} aria-hidden="true" />
              </button>

              <button
                type="button"
                className="icon-btn"
                aria-label="Condense conversation"
                title="Condense (/condense)"
                onClick={() => void condenseActiveConversation()}
              >
                <Minimize2 size={14} aria-hidden="true" />
              </button>

              <button
                type="button"
                className="icon-btn"
                aria-label="Export conversation"
                title="Export JSON"
                onClick={handleExport}
              >
                <Download size={14} aria-hidden="true" />
              </button>

              <button
                type="button"
                className={`toolbar-btn ${workspaceOpen ? 'chip-selected' : ''}`}
                aria-label="Toggle workspace panel"
                aria-pressed={workspaceOpen}
                title="Workspace, Jupyter, App, Browser & Terminal"
                onClick={() => setWorkspaceOpen(!workspaceOpen)}
              >
                <FolderGit2 size={14} aria-hidden="true" />
                <span>Workspace</span>
              </button>

              <button
                type="button"
                className="icon-btn"
                aria-label="Delete conversation"
                title="Delete"
                onClick={() => deleteConversation(conversation.id)}
              >
                <Trash2 size={14} aria-hidden="true" />
              </button>
            </div>
          </div>
        </header>

        <div className="run-thread-scroll">
          <div className="run-thread-inner">
            {conversation.turns.length === 0 && (
              <div className="orchestrator-card">
                <div className="orchestrator-card-header">
                  <span className="orchestrator-title">ForgeX Workspace Ready</span>
                  <span className="status-pill">
                    <span className="status-dot complete" aria-hidden="true" />
                    <span>ready</span>
                  </span>
                </div>
                <div className="field-hint">
                  Inspect files, diffs, Jupyter cells, live App preview, Browser view, or run
                  commands in the Terminal on the right — or describe what you want to build below.
                </div>
              </div>
            )}

            {conversation.turns.map((turn) => (
              <article key={turn.id} className="run-turn">
                <div className="user-bubble-wrap">
                  <div className="user-bubble">
                    <div>{turn.user}</div>
                    {turn.contextChips.length > 0 && (
                      <div className="user-bubble-chips">
                        {turn.contextChips.map((chip) => (
                          <span key={chip} className="user-bubble-chip">
                            {chip}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                <div className="orchestrator-card">
                  <div className="orchestrator-card-header">
                    <span className="orchestrator-title">
                      ForgeX orchestrator{' '}
                      {turn.llmProfileName && (
                        <span className="dropdown-item-sub mono">
                          · {turn.llmProfileName}
                        </span>
                      )}
                    </span>
                    <div className="run-status-group">
                      {turn.tokens &&
                        (turn.tokens.promptTokens > 0 || turn.tokens.completionTokens > 0) && (
                          <span className="step-status mono">
                            {turn.tokens.promptTokens + turn.tokens.completionTokens} tok · $
                            {turn.tokens.costUsd.toFixed(4)}
                          </span>
                        )}
                      <span className="status-pill">
                        <span
                          className={`status-dot ${turn.status}`}
                          aria-hidden="true"
                        />
                        <span>{turn.status}</span>
                      </span>
                    </div>
                  </div>

                  <div className="steps-list" role="list" aria-label="Execution steps">
                    {turn.steps.map((step) => (
                      <div key={step.id} role="listitem" className="step-row">
                        <span
                          className={`agent-dot ${step.status === 'working' ? 'status-dot running' : ''}`}
                          style={{ backgroundColor: AGENT_SHADE_MAP[step.agent] }}
                          aria-hidden="true"
                        />
                        <span className="step-agent">{step.agent}</span>
                        <span className="step-label">{step.label}</span>
                        <span className={`step-status ${step.status}`}>{step.status}</span>
                      </div>
                    ))}
                  </div>

                  {turn.events && turn.events.length > 0 && (
                    <div className="stream-events-list" aria-label="OpenHands live events">
                      {turn.events.map((evt) => {
                        const isCollapsed = Boolean(collapsedEvents[evt.id]);
                        return (
                          <div key={evt.id} className="stream-event-item">
                            <button
                              type="button"
                              className="stream-event-head stream-event-toggle"
                              aria-expanded={!isCollapsed}
                              onClick={() => toggleEventCollapse(evt.id)}
                            >
                              <span className="step-agent">
                                {evt.title}{' '}
                                {isCollapsed ? (
                                  <ChevronDown size={12} aria-hidden="true" />
                                ) : (
                                  <ChevronUp size={12} aria-hidden="true" />
                                )}
                              </span>
                              {evt.risk && (
                                <span className="step-status mono">RISK: {evt.risk}</span>
                              )}
                            </button>
                            {!isCollapsed && (
                              <pre className="stream-event-body">{evt.content}</pre>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {turn.gate && <PermissionGate gate={turn.gate} />}

                  {turn.summary && (
                    <div
                      className={`run-summary ${turn.status === 'blocked' ? 'blocked' : ''}`}
                    >
                      {turn.summary}
                    </div>
                  )}
                </div>
              </article>
            ))}
          </div>
        </div>

        <div className="run-composer-dock">
          <div className="run-composer-inner">
            <Composer forceCodeMode />
          </div>
        </div>

        <footer className="ide-status-footer">
          <div className="ide-status-left">
            <span
              className={`status-dot ${
                busy
                  ? 'running'
                  : conversation.status === 'blocked'
                    ? 'blocked'
                    : 'complete'
              }`}
              aria-hidden="true"
            />
            <span>{statusText}</span>
          </div>
          <div className="ide-status-right mono">
            <span>Conversation {shortConvId}</span>
            <span
              className={`status-dot ${conversation.wsState === 'open' ? 'complete' : 'blocked'}`}
              aria-hidden="true"
            />
          </div>
        </footer>
      </div>

      {workspaceOpen && (
        <WorkspaceIdePane
          backendConversationId={conversation.backendConversationId}
          repository={conversation.repository}
          branch={conversation.branch}
          events={allEvents}
          onClose={() => setWorkspaceOpen(false)}
        />
      )}
    </div>
  );
}
