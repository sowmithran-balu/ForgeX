import { useState } from 'react';
import { validateSecretName } from '../../engine/validation';
import { useForgeStore } from '../../store/useForgeStore';

export function SecretsSettingsPage() {
  const vaultSummary = useForgeStore((s) => s.vaultSummary);
  const setCustomSecret = useForgeStore((s) => s.setCustomSecret);
  const deleteCustomSecret = useForgeStore((s) => s.deleteCustomSecret);
  const showToast = useForgeStore((s) => s.showToast);

  const [name, setName] = useState('');
  const [value, setValue] = useState('');
  const [editingName, setEditingName] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetName = editingName ?? name;
    const nameErr = validateSecretName(targetName);
    if (nameErr) {
      setErr(nameErr);
      return;
    }
    if (!value) {
      setErr('Secret value cannot be empty.');
      return;
    }
    setErr(null);
    await setCustomSecret(targetName.trim(), value);
    setName('');
    setValue('');
    setEditingName(null);
  };

  return (
    <div className="settings-page-stack">
      <div className="alert-banner">
        Secrets are stored encrypted via OS keychain / safeStorage, injected into the sandbox as
        environment variables, and <strong>never displayed or logged</strong> after saving.
      </div>

      <div className="settings-card">
        <h2 className="section-title">
          {editingName ? `Replace Secret: ${editingName}` : 'Add Sandbox Secret'}
        </h2>
        <form className="settings-card-grid" onSubmit={(e) => void handleSave(e)}>
          <label className="field-group">
            <span className="field-label">Environment Variable Name</span>
            <input
              type="text"
              className="field-input mono"
              aria-label="Secret name"
              placeholder="e.g. NPM_TOKEN"
              disabled={Boolean(editingName)}
              value={editingName ?? name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>

          <label className="field-group">
            <span className="field-label">Secret Value (write-only)</span>
            <input
              type="password"
              className="field-input mono"
              aria-label="Secret value"
              placeholder="Enter secret value"
              value={value}
              onChange={(e) => setValue(e.target.value)}
            />
          </label>

          {err && (
            <div className="field-error" role="alert">
              {err}
            </div>
          )}

          <div className="form-actions">
            {editingName && (
              <button
                type="button"
                className="btn-secondary"
                onClick={() => {
                  setEditingName(null);
                  setValue('');
                }}
              >
                Cancel
              </button>
            )}
            <button type="submit" className="btn-primary">
              {editingName ? 'Replace value' : 'Add secret'}
            </button>
          </div>
        </form>
      </div>

      <div className="settings-card">
        <h2 className="section-title">Stored Custom Secrets (names only)</h2>
        {vaultSummary.customSecrets.length === 0 ? (
          <div className="automations-empty">No custom sandbox secrets configured.</div>
        ) : (
          <div className="automations-box">
            {vaultSummary.customSecrets.map((s) => (
              <div key={s.name} className="automation-row">
                <div className="automation-info">
                  <div className="automation-name mono">{s.name}</div>
                  <div className="automation-schedule">
                    Value hidden · updated {new Date(s.updatedAt).toLocaleDateString()}
                  </div>
                </div>
                <div className="automation-controls">
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => {
                      setEditingName(s.name);
                      setValue('');
                      showToast(`Enter new value for ${s.name}`);
                    }}
                  >
                    Replace
                  </button>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => void deleteCustomSecret(s.name)}
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
