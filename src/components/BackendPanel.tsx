import { Activity, FolderOpen, Play, RefreshCw, Server, Square } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useForgeStore } from '../store/useForgeStore';
import type { BackendLaunchMode } from '../types/forge';

const LAUNCH_MODES: { value: BackendLaunchMode; label: string; detail: string }[] = [
  {
    value: 'auto',
    label: 'Auto (Recommended)',
    detail: 'Docker Agent Canvas -> @openhands/agent-canvas -> Docker Agent Server',
  },
  {
    value: 'docker-canvas',
    label: 'Docker: ghcr.io/openhands/agent-canvas',
    detail: 'Full Agent Canvas stack on localhost with ~/.openhands volume',
  },
  {
    value: 'npm-canvas',
    label: 'npm: @openhands/agent-canvas',
    detail: 'Local Node.js Agent Canvas launcher without Docker',
  },
  {
    value: 'docker-server',
    label: 'Docker: ghcr.io/openhands/agent-server',
    detail: 'Headless Agent Server API driven by ForgeX',
  },
  {
    value: 'daytona',
    label: 'Daytona Cloud Sandbox (DAYTONA_API_KEY)',
    detail: 'Provision an isolated Daytona cloud sandbox and expose a signed preview URL',
  },
  {
    value: 'remote',
    label: 'Remote Backend (OpenHands Cloud / Self-Hosted)',
    detail: 'Connect to https://app.all-hands.dev or your own Agent Server URL',
  },
];

export function BackendPanel() {
  const backendStatus = useForgeStore((s) => s.backendStatus);
  const backendLogs = useForgeStore((s) => s.backendLogs);
  const vaultSummary = useForgeStore((s) => s.vaultSummary);
  const settings = useForgeStore((s) => s.settings);

  const startBackend = useForgeStore((s) => s.startBackend);
  const stopBackend = useForgeStore((s) => s.stopBackend);
  const restartBackend = useForgeStore((s) => s.restartBackend);
  const checkBackendHealth = useForgeStore((s) => s.checkBackendHealth);
  const updateBackendConfig = useForgeStore((s) => s.updateBackendConfig);
  const updateSettings = useForgeStore((s) => s.updateSettings);
  const setRemoteBackendKey = useForgeStore((s) => s.setRemoteBackendKey);
  const setDaytonaApiKey = useForgeStore((s) => s.setDaytonaApiKey);
  const testDaytonaConnection = useForgeStore((s) => s.testDaytonaConnection);
  const refreshBackendStatus = useForgeStore((s) => s.refreshBackendStatus);

  const [remoteKeyDraft, setRemoteKeyDraft] = useState('');
  const [daytonaKeyDraft, setDaytonaKeyDraft] = useState('');
  const [revealedOnce, setRevealedOnce] = useState<string | null>(null);
  const [daytonaRevealedOnce, setDaytonaRevealedOnce] = useState<string | null>(null);

  useEffect(() => {
    void refreshBackendStatus();
  }, [refreshBackendStatus]);

  const handleSaveRemoteKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!remoteKeyDraft.trim()) return;
    const savedVal = remoteKeyDraft.trim();
    await setRemoteBackendKey(savedVal);
    setRevealedOnce(savedVal);
    setRemoteKeyDraft('');
  };

  const handleSaveDaytonaKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!daytonaKeyDraft.trim()) return;
    const savedVal = daytonaKeyDraft.trim();
    await setDaytonaApiKey(savedVal);
    setDaytonaRevealedOnce(savedVal);
    setDaytonaKeyDraft('');
  };

  const handlePickProjects = async () => {
    if (window.forgeXBridge?.backend?.pickProjectsDir) {
      const dir = await window.forgeXBridge.backend.pickProjectsDir();
      if (dir) {
        await updateBackendConfig({ projectsDir: dir });
      }
    }
  };

  return (
    <div className="main-scroll">
      <div className="main-container">
        <header className="customize-header">
          <div className="section-header">
            <div>
              <h1 className="customize-title">OpenHands Backend</h1>
              <p className="customize-subtitle">
                Manage local Agent Canvas, Daytona cloud sandboxes, or OpenHands Cloud.
              </p>
            </div>
            <span className="status-pill">
              <span
                className={`status-dot ${
                  backendStatus.healthy
                    ? 'complete'
                    : backendStatus.status === 'starting'
                      ? 'running'
                      : 'blocked'
                }`}
                aria-hidden="true"
              />
              <span>
                {backendStatus.status} {backendStatus.healthy ? '· healthy' : ''}
              </span>
            </span>
          </div>
        </header>

        {backendStatus.lastError && (
          <div className="alert-banner" role="alert">
            <strong>Backend Notice:</strong> {backendStatus.lastError}
          </div>
        )}

        <div className="settings-card">
          <div className="settings-card-grid">
            <label className="field-group">
              <span className="field-label">Backend Mode</span>
              <select
                className="field-input"
                aria-label="Backend Mode"
                value={backendStatus.mode}
                onChange={(e) =>
                  void updateBackendConfig({ mode: e.target.value as BackendLaunchMode })
                }
              >
                {LAUNCH_MODES.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
              <span className="field-hint">
                {LAUNCH_MODES.find((m) => m.value === backendStatus.mode)?.detail}
              </span>
            </label>

            {backendStatus.mode === 'daytona' ? (
              <>
                <label className="field-group">
                  <span className="field-label">Daytona API URL</span>
                  <input
                    type="url"
                    className="field-input mono"
                    aria-label="Daytona API URL"
                    value={settings.daytonaApiUrl}
                    onChange={(e) => {
                      updateSettings({ daytonaApiUrl: e.target.value });
                      void updateBackendConfig({ daytonaApiUrl: e.target.value });
                    }}
                  />
                </label>

                <label className="field-group">
                  <span className="field-label">Daytona Target Region</span>
                  <input
                    type="text"
                    className="field-input mono"
                    aria-label="Daytona target"
                    placeholder="us"
                    value={settings.daytonaTarget}
                    onChange={(e) => {
                      updateSettings({ daytonaTarget: e.target.value });
                      void updateBackendConfig({ daytonaTarget: e.target.value });
                    }}
                  />
                </label>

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
                      aria-label="Daytona API key"
                      placeholder={
                        vaultSummary.extraMasks.daytonaApiKey
                          ? 'Enter new key to replace'
                          : 'Paste Daytona API key'
                      }
                      value={daytonaKeyDraft}
                      onChange={(e) => setDaytonaKeyDraft(e.target.value)}
                    />
                    <button type="submit" className="btn-secondary">
                      {vaultSummary.extraMasks.daytonaApiKey ? 'Replace' : 'Save key'}
                    </button>
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => void testDaytonaConnection()}
                    >
                      Test key
                    </button>
                  </div>
                  {daytonaRevealedOnce && (
                    <span className="field-hint mono">
                      Stored in encrypted vault (shown once): {daytonaRevealedOnce}{' '}
                      <button
                        type="button"
                        className="inline-link"
                        onClick={() => setDaytonaRevealedOnce(null)}
                      >
                        Hide
                      </button>
                    </span>
                  )}
                </form>
              </>
            ) : backendStatus.mode !== 'remote' ? (
              <>
                <label className="field-group">
                  <span className="field-label">Local Port</span>
                  <input
                    type="number"
                    className="field-input mono"
                    aria-label="Backend port"
                    value={backendStatus.port}
                    onChange={(e) =>
                      void updateBackendConfig({ port: Number(e.target.value) || 8000 })
                    }
                  />
                </label>

                <div className="field-group">
                  <span className="field-label">Projects Workspace Mount</span>
                  <div className="inline-input-row">
                    <input
                      type="text"
                      className="field-input mono"
                      aria-label="Projects workspace directory"
                      value={backendStatus.projectsDir}
                      onChange={(e) =>
                        void updateBackendConfig({ projectsDir: e.target.value })
                      }
                    />
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => void handlePickProjects()}
                    >
                      <FolderOpen size={14} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </>
            ) : (
              <>
                <label className="field-group">
                  <span className="field-label">Remote Backend URL</span>
                  <input
                    type="url"
                    className="field-input mono"
                    aria-label="Remote backend URL"
                    value={backendStatus.remoteUrl}
                    placeholder="https://app.all-hands.dev"
                    onChange={(e) =>
                      void updateBackendConfig({ remoteUrl: e.target.value })
                    }
                  />
                </label>

                <form className="field-group" onSubmit={(e) => void handleSaveRemoteKey(e)}>
                  <span className="field-label">
                    Remote / Cloud API Key{' '}
                    {vaultSummary.remoteApiKeyMask ? `(Saved: ${vaultSummary.remoteApiKeyMask})` : ''}
                  </span>
                  <div className="inline-input-row">
                    <input
                      type="password"
                      className="field-input mono"
                      aria-label="Remote API key"
                      placeholder={
                        vaultSummary.remoteApiKeyMask
                          ? 'Enter new key to replace'
                          : 'Paste OpenHands Cloud API key'
                      }
                      value={remoteKeyDraft}
                      onChange={(e) => setRemoteKeyDraft(e.target.value)}
                    />
                    <button type="submit" className="btn-secondary">
                      {vaultSummary.remoteApiKeyMask ? 'Replace' : 'Save key'}
                    </button>
                  </div>
                  {revealedOnce && (
                    <span className="field-hint mono">
                      Stored in encrypted vault (shown once): {revealedOnce}{' '}
                      <button
                        type="button"
                        className="inline-link"
                        onClick={() => setRevealedOnce(null)}
                      >
                        Hide
                      </button>
                    </span>
                  )}
                </form>
              </>
            )}
          </div>

          <div className="backend-meta-row">
            <span>
              <Server size={13} aria-hidden="true" /> Endpoint:{' '}
              <code className="mono">{backendStatus.baseUrl}</code>
            </span>
            <span>
              Image / Version:{' '}
              <code className="mono">
                {backendStatus.serverVersion || backendStatus.imageOrVersion}
              </code>
            </span>
            {backendStatus.daytonaSandboxId && (
              <span>
                Daytona Sandbox: <code className="mono">{backendStatus.daytonaSandboxId}</code>
              </span>
            )}
            <span>
              Keychain:{' '}
              <code className="mono">
                {vaultSummary.keychainBacked ? 'OS safeStorage' : 'Encrypted vault'}
              </code>
            </span>
          </div>

          <div className="backend-actions">
            <button
              type="button"
              className="btn-primary inline-flex-btn"
              onClick={() => void startBackend()}
            >
              <Play size={14} aria-hidden="true" />
              <span>
                {backendStatus.mode === 'remote'
                  ? 'Connect'
                  : backendStatus.mode === 'daytona'
                    ? 'Provision Daytona Sandbox'
                    : 'Start'}
              </span>
            </button>
            <button
              type="button"
              className="btn-secondary inline-flex-btn"
              onClick={() => void stopBackend()}
            >
              <Square size={14} aria-hidden="true" />
              <span>Stop</span>
            </button>
            <button
              type="button"
              className="btn-secondary inline-flex-btn"
              onClick={() => void restartBackend()}
            >
              <RefreshCw size={14} aria-hidden="true" />
              <span>Restart</span>
            </button>
            <button
              type="button"
              className="btn-secondary inline-flex-btn"
              onClick={() => void checkBackendHealth()}
            >
              <Activity size={14} aria-hidden="true" />
              <span>Health check</span>
            </button>
          </div>
        </div>

        <section className="backend-logs-section" aria-label="Backend live logs">
          <div className="section-header">
            <h2 className="section-title">Live Backend Logs (secrets redacted)</h2>
          </div>
          <pre className="terminal-log-box">
            {backendLogs.length === 0
              ? 'No backend logs yet. Click Start to launch OpenHands, Provision Daytona Sandbox, or Connect for Remote mode.'
              : backendLogs
                  .map(
                    (entry) =>
                      `[${new Date(entry.ts).toLocaleTimeString()}] [${entry.stream}] ${entry.line}`,
                  )
                  .join('\n')}
          </pre>
        </section>
      </div>
    </div>
  );
}
