import { useState } from 'react';
import { ENV_VAR_REFERENCE } from '../../data/defaults';
import { useForgeStore } from '../../store/useForgeStore';

export function AdvancedSettingsPage() {
  const exportSettingsJson = useForgeStore((s) => s.exportSettingsJson);
  const importSettingsJson = useForgeStore((s) => s.importSettingsJson);
  const resetSettingsToDefaults = useForgeStore((s) => s.resetSettingsToDefaults);

  const [jsonBuffer, setJsonBuffer] = useState('');
  const [importError, setImportError] = useState<string | null>(null);

  const handleExport = () => {
    setJsonBuffer(exportSettingsJson());
    setImportError(null);
  };

  const handleImport = () => {
    const res = importSettingsJson(jsonBuffer);
    if (!res.ok) {
      setImportError(res.error || 'Import failed');
    } else {
      setImportError(null);
    }
  };

  return (
    <div className="settings-page-stack">
      <div className="alert-banner">
        <strong>Configuration Precedence:</strong> Environment variables override{' '}
        <code>config.toml</code> files, and GUI settings override both when running in GUI mode.
      </div>

      <div className="settings-card">
        <h2 className="section-title">Import / Export Settings (Secrets Excluded)</h2>
        <textarea
          rows={8}
          className="field-input mono"
          aria-label="Settings JSON buffer"
          placeholder="Click Export JSON or paste sanitized settings JSON to import..."
          value={jsonBuffer}
          onChange={(e) => setJsonBuffer(e.target.value)}
        />
        {importError && (
          <div className="field-error" role="alert">
            {importError}
          </div>
        )}
        <div className="backend-actions">
          <button type="button" className="btn-secondary" onClick={handleExport}>
            Export JSON
          </button>
          <button type="button" className="btn-secondary" onClick={handleImport}>
            Import JSON
          </button>
          <button
            type="button"
            className="btn-secondary"
            onClick={resetSettingsToDefaults}
          >
            Reset to defaults
          </button>
        </div>
      </div>

      <div className="settings-card">
        <h2 className="section-title">Environment Variable Reference</h2>
        <div className="env-ref-list">
          {ENV_VAR_REFERENCE.map((item) => (
            <div key={item.name} className="env-ref-row">
              <code className="mono env-ref-name">{item.name}</code>
              <span className="step-status">{item.scope}</span>
              <span className="field-hint">{item.description}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
