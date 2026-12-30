import { useState } from 'react';
import { RUNTIME_PROVIDERS } from '../../data/defaults';
import { useForgeStore } from '../../store/useForgeStore';
import type { RuntimeProvider } from '../../types/forge';

export function RuntimeSettingsPage() {
  const settings = useForgeStore((s) => s.settings);
  const vaultSummary = useForgeStore((s) => s.vaultSummary);
  const updateSettings = useForgeStore((s) => s.updateSettings);
  const setDaytonaApiKey = useForgeStore((s) => s.setDaytonaApiKey);
  const testDaytonaConnection = useForgeStore((s) => s.testDaytonaConnection);
  const showToast = useForgeStore((s) => s.showToast);

  const [daytonaKeyDraft, setDaytonaKeyDraft] = useState('');

  const pullCommand = `docker pull ${settings.runtimeImage || 'docker.all-hands.dev/all-hands-ai/runtime:1.7.0-nikolaik'}`;

  const handleSaveDaytonaKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!daytonaKeyDraft.trim()) return;
    await setDaytonaApiKey(daytonaKeyDraft.trim());
    setDaytonaKeyDraft('');
  };

  const handleCopyPull = () => {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(pullCommand);
    }
    showToast('Docker pull command copied');
  };

  return (
    <div className="settings-page-stack">
      {settings.runtime === 'local' && (
        <div className="alert-banner" role="alert">
          <strong>Warning:</strong> The <code>local</code> runtime runs agent commands directly on
          your host machine with <strong>no container isolation</strong>. Use Docker or a cloud
          sandbox for untrusted repositories.
        </div>
      )}

      {settings.runtime === 'daytona' && (
        <div className="settings-card">
          <div className="section-header">
            <div>
              <h2 className="section-title">Daytona Cloud Runtime (DAYTONA_API_KEY)</h2>
              <div className="field-hint">
                Zero-trust Daytona sandboxes with automatic preview URLs.
              </div>
            </div>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => void testDaytonaConnection()}
            >
              Test Daytona connection
            </button>
          </div>

          <div className="settings-card-grid">
            <form className="field-group" onSubmit={(e) => void handleSaveDaytonaKey(e)}>
              <span className="field-label">
                DAYTONA_API_KEY{' '}
                {vaultSummary.extraMasks.daytonaApiKey
                  ? `(Saved: ${vaultSummary.extraMasks.daytonaApiKey})`
                  : '(Not set)'}
              </span>
              <div className="inline-input-row">
                <input
                  type="password"
                  className="field-input mono"
                  aria-label="Daytona runtime API key"
                  placeholder={
                    vaultSummary.extraMasks.daytonaApiKey
                      ? 'Enter new key to replace'
                      : 'Paste Daytona API key'
                  }
                  value={daytonaKeyDraft}
                  onChange={(e) => setDaytonaKeyDraft(e.target.value)}
                />
                <button type="submit" className="btn-secondary">
                  {vaultSummary.extraMasks.daytonaApiKey ? 'Replace' : 'Save'}
                </button>
              </div>
            </form>

            <label className="field-group">
              <span className="field-label">Daytona API URL</span>
              <input
                type="url"
                className="field-input mono"
                aria-label="Daytona API URL"
                value={settings.daytonaApiUrl}
                onChange={(e) => updateSettings({ daytonaApiUrl: e.target.value })}
              />
            </label>

            <label className="field-group">
              <span className="field-label">Daytona Target Region</span>
              <input
                type="text"
                className="field-input mono"
                aria-label="Daytona target region"
                placeholder="us"
                value={settings.daytonaTarget}
                onChange={(e) => updateSettings({ daytonaTarget: e.target.value })}
              />
            </label>
          </div>
        </div>
      )}

      <div className="settings-card">
        <h2 className="section-title">Runtime & Sandbox Execution</h2>
        <div className="settings-card-grid">
          <label className="field-group">
            <span className="field-label">Runtime Provider</span>
            <select
              className="field-input"
              aria-label="Runtime Provider"
              value={settings.runtime}
              onChange={(e) =>
                updateSettings({ runtime: e.target.value as RuntimeProvider })
              }
            >
              {RUNTIME_PROVIDERS.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.label} — {r.description}
                </option>
              ))}
            </select>
          </label>

          <label className="field-group">
            <span className="field-label">Custom Runtime Container Image</span>
            <input
              type="text"
              className="field-input mono"
              aria-label="Runtime container image"
              value={settings.runtimeImage}
              onChange={(e) => updateSettings({ runtimeImage: e.target.value })}
            />
            <div className="inline-input-row">
              <code className="field-hint mono" style={{ flex: 1 }}>
                {pullCommand}
              </code>
              <button type="button" className="btn-secondary" onClick={handleCopyPull}>
                Copy pull cmd
              </button>
            </div>
          </label>

          <label className="field-group">
            <span className="field-label">Workspace Volume Mounts</span>
            <input
              type="text"
              className="field-input mono"
              aria-label="Workspace volume mounts"
              placeholder="~/projects:/projects"
              value={settings.workspaceMount}
              onChange={(e) => updateSettings({ workspaceMount: e.target.value })}
            />
          </label>

          <label className="field-group">
            <span className="field-label">Sandbox Timeout (seconds)</span>
            <input
              type="number"
              className="field-input mono"
              aria-label="Sandbox timeout"
              min={10}
              max={3600}
              value={settings.sandboxTimeout}
              onChange={(e) =>
                updateSettings({ sandboxTimeout: Number(e.target.value) || 120 })
              }
            />
          </label>

          <label className="field-group">
            <span className="field-label">Remote Runtime Resource Factor</span>
            <select
              className="field-input mono"
              aria-label="Remote runtime resource factor"
              value={settings.remoteRuntimeResourceFactor}
              onChange={(e) =>
                updateSettings({ remoteRuntimeResourceFactor: Number(e.target.value) })
              }
            >
              <option value={1}>1x (Standard)</option>
              <option value={2}>2x</option>
              <option value={4}>4x</option>
              <option value={8}>8x</option>
            </select>
          </label>

          <label className="field-group">
            <span className="field-label">Extra Sandbox Env Vars (KEY=VAL per line)</span>
            <textarea
              rows={3}
              className="field-input mono"
              aria-label="Extra sandbox environment variables"
              placeholder="NODE_ENV=development"
              value={settings.extraSandboxEnv}
              onChange={(e) => updateSettings({ extraSandboxEnv: e.target.value })}
            />
          </label>
        </div>
      </div>
    </div>
  );
}
