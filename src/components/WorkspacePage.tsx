import { ChevronDown, ChevronUp } from 'lucide-react';
import { useCallback, useRef, useState } from 'react';
import { AGENT_SHADE_MAP } from '../data/defaults';
import { useForgeStore } from '../store/useForgeStore';
import { Composer } from './Composer';
import { PermissionGate } from './PermissionGate';
import { SplitResizer } from './SplitResizer';
import { WorkspaceIdePane } from './WorkspaceIdePane';

export function WorkspacePage() {
  const conversations = useForgeStore((s) => s.conversations);
  const activeConversationId = useForgeStore((s) => s.activeConversationId);
  const busy = useForgeStore((s) => s.busy);
  const settings = useForgeStore((s) => s.settings);

  const [collapsedEvents, setCollapsedEvents] = useState<Record<string, boolean>>({});
  const [leftPanePct, setLeftPanePct] = useState<number>(42);
  const splitContainerRef = useRef<HTMLDivElement>(null);

  const handleResizeMainSplit = useCallback((deltaPx: number) => {
    const width = splitContainerRef.current?.clientWidth || 1200;
    setLeftPanePct((prev) => {
      const next = prev + (deltaPx / width) * 100;
      return Math.max(22, Math.min(76, Number(next.toFixed(2))));
    });
  }, []);

  const conversation =
    conversations.find((c) => c.id === activeConversationId) ?? conversations[0];

  const allEvents = conversation?.turns.flatMap((t) => t.events ?? []) ?? [];
  const shortConvId = (
    conversation?.backendConversationId ||
    conversation?.id ||
    'local'
  ).slice(-6);

  const statusText = busy
    ? 'Agent is running task'
    : conversation?.status === 'paused'
      ? 'Agent paused'
      : conversation?.status === 'blocked'
        ? 'Blocked by permission policy'
        : conversation && conversation.turns.length > 0
          ? 'Task complete'
          : 'Workspace ready';

  const toggleEventCollapse = (id: string) => {
    setCollapsedEvents((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div ref={splitContainerRef} className="workspace-ide-split">
      {/* Left Pane: Chat / Agent Stream + Composer + Status Bar */}
      <div className="ide-left-pane" style={{ width: `${leftPanePct}%` }}>
        <div className="run-thread-scroll">
          <div className="run-thread-inner">
            {(!conversation || conversation.turns.length === 0) && (
              <div className="orchestrator-card">
                <div className="orchestrator-card-header">
                  <span className="orchestrator-title">Personal Workspace</span>
                  <span className="status-pill">
                    <span className="status-dot complete" aria-hidden="true" />
                    <span>ready</span>
                  </span>
                </div>
                <div className="field-hint">
                  Inspect files in the Workspace tree, open them in VS Code in the same order,
                  or type a goal below to run agents against this repository.
                </div>
              </div>
            )}

            {conversation?.turns.map((turn) => (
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
                    <span className="orchestrator-title">ForgeX orchestrator</span>
                    <span className="status-pill">
                      <span className={`status-dot ${turn.status}`} aria-hidden="true" />
                      <span>{turn.status}</span>
                    </span>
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
                  : conversation?.status === 'blocked'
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
              className={`status-dot ${conversation?.wsState === 'open' ? 'complete' : 'blocked'}`}
              aria-hidden="true"
            />
          </div>
        </footer>
      </div>

      <SplitResizer
        orientation="vertical"
        className="main-pane-resizer"
        ariaLabel="Resize Personal Workspace and Workspace panes"
        ariaValueNow={Math.round(leftPanePct)}
        ariaValueMin={22}
        ariaValueMax={76}
        onDragDelta={handleResizeMainSplit}
        onDoubleClickReset={() => setLeftPanePct(42)}
      />

      {/* Right Pane: Workspace / Jupyter / App BETA / Browser + Terminal */}
      <WorkspaceIdePane
        backendConversationId={conversation?.backendConversationId}
        repository={conversation?.repository || settings.selectedRepo || 'owner/repo'}
        branch={conversation?.branch || settings.selectedBranch || 'main'}
        events={allEvents}
      />
    </div>
  );
}
