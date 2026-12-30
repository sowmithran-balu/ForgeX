import { useForgeStore } from '../../store/useForgeStore';
import type { SettingsPageId } from '../../types/forge';
import { AdvancedSettingsPage } from './AdvancedSettingsPage';
import { AgentSettingsPage } from './AgentSettingsPage';
import { ApiKeysSettingsPage } from './ApiKeysSettingsPage';
import { ApplicationSettingsPage } from './ApplicationSettingsPage';
import { CondenserSettingsPage } from './CondenserSettingsPage';
import { IntegrationsSettingsPage } from './IntegrationsSettingsPage';
import { LlmSettingsPage } from './LlmSettingsPage';
import { RuntimeSettingsPage } from './RuntimeSettingsPage';
import { SecretsSettingsPage } from './SecretsSettingsPage';
import { SecuritySettingsPage } from './SecuritySettingsPage';

const SETTINGS_NAV: { id: SettingsPageId; label: string; cloudOnly?: boolean }[] = [
  { id: 'llm', label: 'LLM' },
  { id: 'agent', label: 'Agent' },
  { id: 'condenser', label: 'Condenser' },
  { id: 'security', label: 'Verification & Security' },
  { id: 'secrets', label: 'Secrets' },
  { id: 'integrations', label: 'Integrations' },
  { id: 'runtime', label: 'Runtime & Sandbox' },
  { id: 'application', label: 'Application' },
  { id: 'api-keys', label: 'API Keys', cloudOnly: true },
  { id: 'advanced', label: 'Advanced' },
];

export function SettingsView() {
  const settingsPage = useForgeStore((s) => s.settingsPage);
  const setSettingsPage = useForgeStore((s) => s.setSettingsPage);
  const backendStatus = useForgeStore((s) => s.backendStatus);
  const settingsSaving = useForgeStore((s) => s.settingsSaving);
  const settingsError = useForgeStore((s) => s.settingsError);
  const saveAllSettings = useForgeStore((s) => s.saveAllSettings);

  const visibleNav = SETTINGS_NAV.filter(
    (item) => !item.cloudOnly || backendStatus.isRemote,
  );

  const activePage = visibleNav.some((n) => n.id === settingsPage)
    ? settingsPage
    : 'llm';

  return (
    <div className="main-scroll">
      <div className="main-container settings-shell">
        <header className="settings-header-row">
          <div>
            <h1 className="customize-title">Settings</h1>
            <p className="customize-subtitle">
              Configure OpenHands LLM profiles, verification policy, secrets, integrations, and
              runtime sandbox.
            </p>
          </div>
          <button
            type="button"
            className="btn-primary"
            disabled={settingsSaving}
            onClick={() => void saveAllSettings()}
          >
            {settingsSaving ? 'Validating...' : 'Save settings'}
          </button>
        </header>

        {settingsError && (
          <div className="alert-banner" role="alert">
            <strong>Validation Error:</strong> {settingsError}
          </div>
        )}

        <div className="settings-layout">
          <nav className="settings-subnav" aria-label="Settings sections">
            {visibleNav.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`nav-item ${activePage === item.id ? 'active' : ''}`}
                aria-current={activePage === item.id ? 'page' : undefined}
                onClick={() => setSettingsPage(item.id)}
              >
                <span>{item.label}</span>
              </button>
            ))}
          </nav>

          <div className="settings-content">
            {activePage === 'llm' && <LlmSettingsPage />}
            {activePage === 'agent' && <AgentSettingsPage />}
            {activePage === 'condenser' && <CondenserSettingsPage />}
            {activePage === 'security' && <SecuritySettingsPage />}
            {activePage === 'secrets' && <SecretsSettingsPage />}
            {activePage === 'integrations' && <IntegrationsSettingsPage />}
            {activePage === 'runtime' && <RuntimeSettingsPage />}
            {activePage === 'application' && <ApplicationSettingsPage />}
            {activePage === 'api-keys' && backendStatus.isRemote && <ApiKeysSettingsPage />}
            {activePage === 'advanced' && <AdvancedSettingsPage />}
          </div>
        </div>
      </div>
    </div>
  );
}
