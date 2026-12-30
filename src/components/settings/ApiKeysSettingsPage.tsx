import { useEffect, useState } from 'react';
import { createOpenHandsClient } from '../../api/openhandsClient';
import type { CloudApiKeyItem } from '../../api/generatedTypes';
import { useForgeStore } from '../../store/useForgeStore';

const client = createOpenHandsClient();

export function ApiKeysSettingsPage() {
  const showToast = useForgeStore((s) => s.showToast);

  const [llmPrefix, setLlmPrefix] = useState('oh-llm-••••');
  const [keys, setKeys] = useState<CloudApiKeyItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [newKeyName, setNewKeyName] = useState('');
  const [revealedNewKey, setRevealedNewKey] = useState<string | null>(null);

  const loadKeys = async () => {
    setLoading(true);
    setError(null);
    const res = await client.listCloudKeys();
    setLoading(false);
    if (res.ok && res.data) {
      setKeys(res.data.keys || []);
      if (res.data.llm_key_prefix) setLlmPrefix(res.data.llm_key_prefix);
    } else {
      setError(res.error || 'Unable to load Cloud API keys');
    }
  };

  useEffect(() => {
    void loadKeys();
  }, []);

  const handleRefreshLlmKey = async () => {
    const res = await client.refreshLlmKey();
    if (res.ok && res.data?.llm_key_prefix) {
      setLlmPrefix(res.data.llm_key_prefix);
      showToast('OpenHands LLM key refreshed');
    } else {
      showToast(res.error || 'Failed to refresh OpenHands LLM key');
    }
  };

  const handleCreateCloudKey = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newKeyName.trim();
    if (!clean) return;
    const res = await client.createCloudKey({ name: clean });
    if (res.ok && res.data) {
      setRevealedNewKey(res.data.key);
      setKeys((prev) => [
        ...prev,
        {
          id: res.data!.id,
          name: res.data!.name,
          prefix: `${res.data!.key.slice(0, 6)}••••`,
          created_at: res.data!.created_at || new Date().toISOString(),
        },
      ]);
      setNewKeyName('');
      showToast('Cloud API key created (copy it now — shown once)');
    } else {
      showToast(res.error || 'Failed to create Cloud API key');
    }
  };

  const handleDeleteCloudKey = async (id: string) => {
    const res = await client.deleteCloudKey(id);
    if (res.ok) {
      setKeys((prev) => prev.filter((k) => k.id !== id));
      showToast('Cloud API key revoked');
    } else {
      showToast(res.error || 'Failed to revoke key');
    }
  };

  return (
    <div className="settings-page-stack">
      <div className="alert-banner">
        <strong>Cloud Only:</strong> Your <strong>OpenHands LLM Key</strong> bills model usage,
        while <strong>Cloud API Keys</strong> authenticate `/api/v1/app-conversations` REST requests.
      </div>

      <div className="settings-card">
        <div className="section-header">
          <div>
            <h2 className="section-title">OpenHands LLM Key</h2>
            <div className="field-hint mono">{llmPrefix}</div>
          </div>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => void handleRefreshLlmKey()}
          >
            Refresh LLM key
          </button>
        </div>
      </div>

      <div className="settings-card">
        <h2 className="section-title">OpenHands Cloud API Keys</h2>
        <form className="inline-input-row" onSubmit={(e) => void handleCreateCloudKey(e)}>
          <input
            type="text"
            className="field-input"
            aria-label="New Cloud API key name"
            placeholder="Key label (e.g. ForgeX Desktop)"
            value={newKeyName}
            onChange={(e) => setNewKeyName(e.target.value)}
          />
          <button type="submit" className="btn-primary">
            Create key
          </button>
        </form>

        {revealedNewKey && (
          <div className="alert-banner mono" role="status">
            New Cloud API key (shown once): <strong>{revealedNewKey}</strong>{' '}
            <button
              type="button"
              className="inline-link"
              onClick={() => setRevealedNewKey(null)}
            >
              Dismiss
            </button>
          </div>
        )}

        {loading && <div className="field-hint">Loading Cloud keys...</div>}
        {error && (
          <div className="field-error" role="alert">
            {error}
          </div>
        )}

        {!loading && keys.length === 0 ? (
          <div className="automations-empty">No Cloud API keys found.</div>
        ) : (
          <div className="automations-box">
            {keys.map((k) => (
              <div key={k.id} className="automation-row">
                <div className="automation-info">
                  <div className="automation-name">{k.name}</div>
                  <div className="automation-schedule">
                    {k.prefix} · {k.created_at}
                  </div>
                </div>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => void handleDeleteCloudKey(k.id)}
                >
                  Delete
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
