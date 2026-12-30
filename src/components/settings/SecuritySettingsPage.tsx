import { useState } from 'react';
import { useForgeStore } from '../../store/useForgeStore';

export function SecuritySettingsPage() {
  const settings = useForgeStore((s) => s.settings);
  const vaultSummary = useForgeStore((s) => s.vaultSummary);
  const updateSettings = useForgeStore((s) => s.updateSettings);
  const setCriticApiKey = useForgeStore((s) => s.setCriticApiKey);

  const [criticKeyDraft, setCriticKeyDraft] = useState('');

  const handleSaveCriticKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!criticKeyDraft.trim()) return;
    await setCriticApiKey(criticKeyDraft.trim());
    setCriticKeyDraft('');
  };

  return (
    <div className="settings-page-stack">
      <div className="settings-card">
        <h2 className="section-title">Confirmation & Security Analyzer</h2>
        <div className="settings-card-grid">
          <div className="field-group">
            <span className="field-label">Confirmation Mode</span>
            <label className="inline-toggle-label">
              <span>
                Pause and prompt Approve / Reject on risky or write actions (maps to ForgeX
                Default mode)
              </span>
              <button
                type="button"
                className="toggle-switch"
                aria-label="Confirmation mode"
                aria-pressed={settings.confirmationMode}
                onClick={() =>
                  updateSettings({ confirmationMode: !settings.confirmationMode })
                }
              >
                <span className="toggle-thumb" aria-hidden="true" />
              </button>
            </label>
          </div>

          <label className="field-group">
            <span className="field-label">Security Analyzer</span>
            <select
              className="field-input"
              aria-label="Security analyzer"
              value={settings.securityAnalyzer}
              onChange={(e) =>
                updateSettings({ securityAnalyzer: e.target.value as 'llm' | 'none' })
              }
            >
              <option value="llm">llm (LLMSecurityAnalyzer)</option>
              <option value="none">none</option>
            </select>
          </label>
        </div>
      </div>

      <div className="settings-card">
        <h2 className="section-title">Verification & Critic (Experimental)</h2>
        <div className="settings-card-grid">
          <div className="field-group">
            <span className="field-label">Enable Critic Evaluator</span>
            <label className="inline-toggle-label">
              <span>Score agent runs (0.0–1.0) and trigger iterative refinement</span>
              <button
                type="button"
                className="toggle-switch"
                aria-label="Enable critic evaluator"
                aria-pressed={settings.criticEnabled}
                onClick={() => updateSettings({ criticEnabled: !settings.criticEnabled })}
              >
                <span className="toggle-thumb" aria-hidden="true" />
              </button>
            </label>
          </div>

          <label className="field-group">
            <span className="field-label">Refinement Score Threshold</span>
            <input
              type="number"
              step="0.05"
              min="0"
              max="1"
              className="field-input mono"
              aria-label="Critic threshold"
              value={settings.criticThreshold}
              onChange={(e) =>
                updateSettings({ criticThreshold: Number(e.target.value) })
              }
            />
          </label>

          <form className="field-group" onSubmit={(e) => void handleSaveCriticKey(e)}>
            <span className="field-label">
              Critic Fallback API Key{' '}
              {vaultSummary.extraMasks.criticApiKey
                ? `(Saved: ${vaultSummary.extraMasks.criticApiKey})`
                : ''}
            </span>
            <div className="inline-input-row">
              <input
                type="password"
                className="field-input mono"
                aria-label="Critic fallback API key"
                placeholder="Optional external critic API key"
                value={criticKeyDraft}
                onChange={(e) => setCriticKeyDraft(e.target.value)}
              />
              <button type="submit" className="btn-secondary">
                Save
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
