import { useState } from 'react';
import { LLM_PROVIDERS } from '../../data/defaults';
import { useForgeStore } from '../../store/useForgeStore';

export function LlmSettingsPage() {
  const settings = useForgeStore((s) => s.settings);
  const supportedModels = useForgeStore((s) => s.supportedModels);
  const vaultSummary = useForgeStore((s) => s.vaultSummary);
  const updateSettings = useForgeStore((s) => s.updateSettings);
  const createLlmProfile = useForgeStore((s) => s.createLlmProfile);
  const updateLlmProfile = useForgeStore((s) => s.updateLlmProfile);
  const renameLlmProfile = useForgeStore((s) => s.renameLlmProfile);
  const deleteLlmProfile = useForgeStore((s) => s.deleteLlmProfile);
  const setDefaultLlmProfile = useForgeStore((s) => s.setDefaultLlmProfile);
  const setActiveLlmProfile = useForgeStore((s) => s.setActiveLlmProfile);
  const saveLlmProfileKey = useForgeStore((s) => s.saveLlmProfileKey);

  const activeProfile =
    settings.llmProfiles.find((p) => p.id === settings.activeLlmProfileId) ??
    settings.llmProfiles[0];

  const [newProfileName, setNewProfileName] = useState('');
  const [renameDraft, setRenameDraft] = useState('');
  const [apiKeyDraft, setApiKeyDraft] = useState('');
  const [showOnceKey, setShowOnceKey] = useState<string | null>(null);

  const maskedKey =
    vaultSummary.llmMasks[activeProfile.id] || activeProfile.keyMasked || '';

  const handleSaveKey = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = apiKeyDraft.trim();
    if (!raw) return;
    await saveLlmProfileKey(activeProfile.id, raw);
    setShowOnceKey(raw);
    setApiKeyDraft('');
  };

  return (
    <div className="settings-page-stack">
      <div className="alert-banner">
        <strong>Key distinction:</strong> An <strong>OpenHands LLM key</strong> (used here to
        bill model inference) is not the same as an <strong>OpenHands Cloud API key</strong> (used
        for the Cloud REST API).
      </div>

      {/* Profiles Manager */}
      <div className="settings-card">
        <div className="section-header">
          <h2 className="section-title">Saved LLM Profiles</h2>
          <div className="inline-input-row">
            <input
              type="text"
              className="field-input"
              placeholder="New profile name"
              aria-label="New LLM profile name"
              value={newProfileName}
              onChange={(e) => setNewProfileName(e.target.value)}
            />
            <button
              type="button"
              className="btn-secondary"
              onClick={() => {
                createLlmProfile(newProfileName || `Profile ${settings.llmProfiles.length + 1}`);
                setNewProfileName('');
              }}
            >
              Create
            </button>
          </div>
        </div>

        <div className="profile-pills-row" role="list" aria-label="LLM profiles">
          {settings.llmProfiles.map((p) => (
            <button
              key={p.id}
              type="button"
              role="listitem"
              className={`meta-chip ${p.id === activeProfile.id ? 'chip-selected' : ''}`}
              onClick={() => setActiveLlmProfile(p.id)}
            >
              <span>{p.name}</span>
              {p.id === settings.defaultLlmProfileId && (
                <span className="dropdown-item-sub">(default)</span>
              )}
            </button>
          ))}
        </div>

        <div className="inline-input-row">
          <input
            type="text"
            className="field-input"
            placeholder={`Rename "${activeProfile.name}"`}
            aria-label="Rename selected profile"
            value={renameDraft}
            onChange={(e) => setRenameDraft(e.target.value)}
          />
          <button
            type="button"
            className="btn-secondary"
            onClick={() => {
              if (renameDraft.trim()) {
                renameLlmProfile(activeProfile.id, renameDraft);
                setRenameDraft('');
              }
            }}
          >
            Rename
          </button>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => setDefaultLlmProfile(activeProfile.id)}
          >
            Set default
          </button>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => deleteLlmProfile(activeProfile.id)}
          >
            Delete
          </button>
        </div>
      </div>

      {/* Active Profile Configuration */}
      <div className="settings-card">
        <div className="section-header">
          <h2 className="section-title">Profile Configuration: {activeProfile.name}</h2>
          <label className="inline-toggle-label">
            <span>Advanced</span>
            <button
              type="button"
              className="toggle-switch"
              aria-label="Toggle advanced LLM options"
              aria-pressed={activeProfile.advanced}
              onClick={() =>
                updateLlmProfile(activeProfile.id, { advanced: !activeProfile.advanced })
              }
            >
              <span className="toggle-thumb" aria-hidden="true" />
            </button>
          </label>
        </div>

        <div className="settings-card-grid">
          <label className="field-group">
            <span className="field-label">LLM Provider</span>
            <select
              className="field-input"
              aria-label="LLM Provider"
              value={activeProfile.provider}
              onChange={(e) =>
                updateLlmProfile(activeProfile.id, { provider: e.target.value })
              }
            >
              {LLM_PROVIDERS.map((prov) => (
                <option key={prov.id} value={prov.id}>
                  {prov.label}
                </option>
              ))}
            </select>
          </label>

          {!activeProfile.advanced ? (
            <label className="field-group">
              <span className="field-label">LLM Model</span>
              <select
                className="field-input mono"
                aria-label="LLM Model"
                value={activeProfile.model}
                onChange={(e) =>
                  updateLlmProfile(activeProfile.id, { model: e.target.value })
                }
              >
                {supportedModels.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <>
              <label className="field-group">
                <span className="field-label">Custom Model Name</span>
                <input
                  type="text"
                  className="field-input mono"
                  aria-label="Custom Model Name"
                  placeholder="e.g. openai/gpt-4.1 or litellm_proxy/my-model"
                  value={activeProfile.customModel}
                  onChange={(e) =>
                    updateLlmProfile(activeProfile.id, { customModel: e.target.value })
                  }
                />
              </label>

              <label className="field-group">
                <span className="field-label">Base URL (custom / self-hosted)</span>
                <input
                  type="url"
                  className="field-input mono"
                  aria-label="Base URL"
                  placeholder="https://api.example.com/v1"
                  value={activeProfile.baseUrl}
                  onChange={(e) =>
                    updateLlmProfile(activeProfile.id, { baseUrl: e.target.value })
                  }
                />
              </label>
            </>
          )}

          <form className="field-group" onSubmit={(e) => void handleSaveKey(e)}>
            <span className="field-label">
              API Key {maskedKey ? `(Stored: ${maskedKey})` : '(Not set)'}
            </span>
            <div className="inline-input-row">
              <input
                type="password"
                className="field-input mono"
                aria-label="LLM API Key"
                placeholder={maskedKey ? 'Enter new key to replace' : 'Paste LLM API key'}
                value={apiKeyDraft}
                onChange={(e) => setApiKeyDraft(e.target.value)}
              />
              <button type="submit" className="btn-secondary">
                {maskedKey ? 'Replace' : 'Save key'}
              </button>
            </div>
            {showOnceKey && (
              <span className="field-hint mono">
                Saved to keychain (shown once): {showOnceKey}{' '}
                <button
                  type="button"
                  className="inline-link"
                  onClick={() => setShowOnceKey(null)}
                >
                  Dismiss
                </button>
              </span>
            )}
          </form>
        </div>
      </div>

      {/* Model Router */}
      <div className="settings-card">
        <h2 className="section-title">Model Router</h2>
        <div className="settings-card-grid">
          <label className="field-group">
            <span className="field-label">Routing Template</span>
            <select
              className="field-input"
              aria-label="Model Router"
              value={settings.modelRouter}
              onChange={(e) =>
                updateSettings({
                  modelRouter: e.target.value as typeof settings.modelRouter,
                })
              }
            >
              <option value="none">Disabled (pinned LLM profile)</option>
              <option value="openhands-router-pro">OpenHands Router Pro</option>
              <option value="openhands-router-flash">OpenHands Router Flash</option>
              <option value="custom">Custom router policy</option>
            </select>
          </label>

          {settings.modelRouter === 'custom' && (
            <label className="field-group">
              <span className="field-label">Custom Router Rules (JSON)</span>
              <input
                type="text"
                className="field-input mono"
                aria-label="Custom router config"
                placeholder='{"fast":"openhands/claude-haiku","deep":"openhands/claude-sonnet-4-5"}'
                value={settings.modelRouterCustomConfig}
                onChange={(e) =>
                  updateSettings({ modelRouterCustomConfig: e.target.value })
                }
              />
            </label>
          )}
        </div>
      </div>
    </div>
  );
}
