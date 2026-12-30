import { useState } from 'react';
import { useForgeStore } from '../../store/useForgeStore';
import type { IntegrationProviderId } from '../../types/forge';

const PROVIDERS: IntegrationProviderId[] = [
  'github',
  'gitlab',
  'bitbucket',
  'slack',
  'linear',
  'jira',
];

export function IntegrationsSettingsPage() {
  const settings = useForgeStore((s) => s.settings);
  const vaultSummary = useForgeStore((s) => s.vaultSummary);
  const saveIntegrationToken = useForgeStore((s) => s.saveIntegrationToken);
  const testIntegrationConnection = useForgeStore((s) => s.testIntegrationConnection);
  const setRepoAndBranch = useForgeStore((s) => s.setRepoAndBranch);

  const [tokenDrafts, setTokenDrafts] = useState<Record<string, string>>({});
  const [repoInput, setRepoInput] = useState(settings.selectedRepo);
  const [branchInput, setBranchInput] = useState(settings.selectedBranch);

  const knownRepos = Array.from(
    new Set([
      ...settings.integrations.github.repos,
      ...settings.integrations.gitlab.repos,
      ...settings.integrations.bitbucket.repos,
      settings.selectedRepo,
    ]),
  ).filter(Boolean);

  const branchesForRepo =
    settings.integrations.github.branchesByRepo[repoInput] ?? ['main', 'dev', 'feature/auth'];

  return (
    <div className="settings-page-stack">
      <div className="settings-card">
        <h2 className="section-title">Default Repository & Branch Picker</h2>
        <div className="settings-card-grid">
          <label className="field-group">
            <span className="field-label">Active Repository</span>
            <select
              className="field-input mono"
              aria-label="Active repository"
              value={repoInput}
              onChange={(e) => {
                const nextRepo = e.target.value;
                setRepoInput(nextRepo);
                setRepoAndBranch(nextRepo, branchInput);
              }}
            >
              {knownRepos.map((repo) => (
                <option key={repo} value={repo}>
                  {repo}
                </option>
              ))}
            </select>
          </label>

          <label className="field-group">
            <span className="field-label">Active Branch</span>
            <select
              className="field-input mono"
              aria-label="Active branch"
              value={branchInput}
              onChange={(e) => {
                const nextBranch = e.target.value;
                setBranchInput(nextBranch);
                setRepoAndBranch(repoInput, nextBranch);
              }}
            >
              {branchesForRepo.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      {PROVIDERS.map((providerId) => {
        const item = settings.integrations[providerId];
        const masked = vaultSummary.integrationMasks[providerId] || item.maskedToken || '';
        const draft = tokenDrafts[providerId] ?? '';

        return (
          <div key={providerId} className="settings-card">
            <div className="section-header">
              <div>
                <h2 className="section-title">{item.label}</h2>
                <div className="field-hint">
                  Least-privilege scopes: <code className="mono">{item.requiredScopes}</code>
                </div>
              </div>
              <span className="status-pill">
                <span
                  className={`status-dot ${item.connected ? 'complete' : 'blocked'}`}
                  aria-hidden="true"
                />
                <span>{item.connected ? 'connected' : 'disconnected'}</span>
              </span>
            </div>

            <div className="inline-input-row">
              <input
                type="password"
                className="field-input mono"
                aria-label={`${item.label} token`}
                placeholder={
                  masked ? `Stored: ${masked} (enter new token to replace)` : `Paste ${item.label} token`
                }
                value={draft}
                onChange={(e) =>
                  setTokenDrafts((prev) => ({ ...prev, [providerId]: e.target.value }))
                }
              />
              <button
                type="button"
                className="btn-secondary"
                onClick={async () => {
                  await saveIntegrationToken(providerId, draft);
                  setTokenDrafts((prev) => ({ ...prev, [providerId]: '' }));
                }}
              >
                {masked ? 'Replace' : 'Save'}
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => void testIntegrationConnection(providerId)}
              >
                Test connection
              </button>
            </div>

            {item.statusMessage && (
              <div className="field-hint">{item.statusMessage}</div>
            )}
          </div>
        );
      })}
    </div>
  );
}
