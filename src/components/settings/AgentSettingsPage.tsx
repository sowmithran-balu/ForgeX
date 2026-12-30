import { ACP_PROFILES } from '../../data/defaults';
import { useForgeStore } from '../../store/useForgeStore';

export function AgentSettingsPage() {
  const settings = useForgeStore((s) => s.settings);
  const supportedAgents = useForgeStore((s) => s.supportedAgents);
  const acpAgents = useForgeStore((s) => s.acpAgents);
  const updateSettings = useForgeStore((s) => s.updateSettings);

  return (
    <div className="settings-page-stack">
      <div className="settings-card">
        <h2 className="section-title">Agent Profile & Capabilities</h2>
        <div className="settings-card-grid">
          <label className="field-group">
            <span className="field-label">Default Agent</span>
            <select
              className="field-input"
              aria-label="Default Agent"
              value={settings.defaultAgent}
              onChange={(e) => updateSettings({ defaultAgent: e.target.value })}
            >
              {supportedAgents.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </label>

          <label className="field-group">
            <span className="field-label">Max Iterations</span>
            <input
              type="number"
              className="field-input mono"
              aria-label="Max Iterations"
              min={1}
              max={1000}
              value={settings.maxIterations}
              onChange={(e) =>
                updateSettings({ maxIterations: Number(e.target.value) || 100 })
              }
            />
          </label>

          <label className="field-group">
            <span className="field-label">ACP / External Agent Profile</span>
            <select
              className="field-input"
              aria-label="ACP external agent profile"
              value={settings.acpAgentProfile}
              onChange={(e) => updateSettings({ acpAgentProfile: e.target.value })}
            >
              {ACP_PROFILES.filter(
                (p) => !p.id || acpAgents.includes(p.id),
              ).map((p) => (
                <option key={p.id || 'none'} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
            <span className="field-hint">
              Switch between built-in OpenHands CodeAct and Agent Client Protocol (ACP) external agents.
            </span>
          </label>

          <div className="field-group">
            <span className="field-label">Enable Web Browsing</span>
            <label className="inline-toggle-label">
              <span>Allow agent to browse documentation & web pages</span>
              <button
                type="button"
                className="toggle-switch"
                aria-label="Enable browsing"
                aria-pressed={settings.enableBrowsing}
                onClick={() =>
                  updateSettings({ enableBrowsing: !settings.enableBrowsing })
                }
              >
                <span className="toggle-thumb" aria-hidden="true" />
              </button>
            </label>
          </div>
        </div>
      </div>
    </div>
  );
}
