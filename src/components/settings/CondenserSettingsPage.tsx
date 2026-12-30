import { useForgeStore } from '../../store/useForgeStore';

export function CondenserSettingsPage() {
  const settings = useForgeStore((s) => s.settings);
  const activeConversationId = useForgeStore((s) => s.activeConversationId);
  const updateSettings = useForgeStore((s) => s.updateSettings);
  const condenseActiveConversation = useForgeStore((s) => s.condenseActiveConversation);

  return (
    <div className="settings-page-stack">
      <div className="settings-card">
        <h2 className="section-title">Memory Condensation (LLMSummarizingCondenser)</h2>
        <div className="settings-card-grid">
          <div className="field-group">
            <span className="field-label">Enable Memory Condensation</span>
            <label className="inline-toggle-label">
              <span>Automatically summarize older events to prevent context bloat</span>
              <button
                type="button"
                className="toggle-switch"
                aria-label="Enable memory condensation"
                aria-pressed={settings.condenserEnabled}
                onClick={() =>
                  updateSettings({ condenserEnabled: !settings.condenserEnabled })
                }
              >
                <span className="toggle-thumb" aria-hidden="true" />
              </button>
            </label>
          </div>

          <label className="field-group">
            <span className="field-label">Max History Size (events before pass)</span>
            <input
              type="number"
              className="field-input mono"
              aria-label="Condenser max history size"
              min={10}
              max={500}
              value={settings.condenserMaxSize}
              onChange={(e) =>
                updateSettings({ condenserMaxSize: Number(e.target.value) || 80 })
              }
            />
          </label>
        </div>

        <div className="backend-actions">
          <button
            type="button"
            className="btn-secondary"
            onClick={() => void condenseActiveConversation()}
          >
            Condense now {activeConversationId ? '' : '(select a conversation)'}
          </button>
        </div>
      </div>
    </div>
  );
}
