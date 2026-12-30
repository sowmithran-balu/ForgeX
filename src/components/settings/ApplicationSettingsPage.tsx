import { useState } from 'react';
import { useForgeStore } from '../../store/useForgeStore';

export function ApplicationSettingsPage() {
  const settings = useForgeStore((s) => s.settings);
  const theme = useForgeStore((s) => s.theme);
  const vaultSummary = useForgeStore((s) => s.vaultSummary);
  const updateSettings = useForgeStore((s) => s.updateSettings);
  const toggleTheme = useForgeStore((s) => s.toggleTheme);
  const setSearchApiKey = useForgeStore((s) => s.setSearchApiKey);

  const [searchKeyDraft, setSearchKeyDraft] = useState('');

  const handleSaveSearchKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchKeyDraft.trim()) return;
    await setSearchApiKey(searchKeyDraft.trim());
    setSearchKeyDraft('');
  };

  return (
    <div className="settings-page-stack">
      <div className="settings-card">
        <h2 className="section-title">Application Preferences</h2>
        <div className="settings-card-grid">
          <label className="field-group">
            <span className="field-label">Interface Language</span>
            <select
              className="field-input"
              aria-label="Language"
              value={settings.language}
              onChange={(e) => updateSettings({ language: e.target.value })}
            >
              <option value="en">English (en)</option>
              <option value="es">Español (es)</option>
              <option value="fr">Français (fr)</option>
              <option value="de">Deutsch (de)</option>
              <option value="ja">日本語 (ja)</option>
              <option value="zh">中文 (zh)</option>
            </select>
          </label>

          <div className="field-group">
            <span className="field-label">Monochrome Theme</span>
            <label className="inline-toggle-label">
              <span>Current theme: {theme}</span>
              <button
                type="button"
                className="toggle-switch"
                aria-label="Toggle monochrome theme"
                aria-pressed={theme === 'dark'}
                onClick={toggleTheme}
              >
                <span className="toggle-thumb" aria-hidden="true" />
              </button>
            </label>
          </div>

          <div className="field-group">
            <span className="field-label">Sound Notifications</span>
            <label className="inline-toggle-label">
              <span>Play subtle alert on completion or confirmation gate</span>
              <button
                type="button"
                className="toggle-switch"
                aria-label="Sound notifications"
                aria-pressed={settings.soundNotifications}
                onClick={() =>
                  updateSettings({ soundNotifications: !settings.soundNotifications })
                }
              >
                <span className="toggle-thumb" aria-hidden="true" />
              </button>
            </label>
          </div>

          <div className="field-group">
            <span className="field-label">Analytics Opt-In</span>
            <label className="inline-toggle-label">
              <span>Share anonymous telemetry with OpenHands</span>
              <button
                type="button"
                className="toggle-switch"
                aria-label="Analytics opt-in"
                aria-pressed={settings.analyticsOptIn}
                onClick={() =>
                  updateSettings({ analyticsOptIn: !settings.analyticsOptIn })
                }
              >
                <span className="toggle-thumb" aria-hidden="true" />
              </button>
            </label>
          </div>

          <label className="field-group">
            <span className="field-label">Git Author Name</span>
            <input
              type="text"
              className="field-input"
              aria-label="Git author name"
              value={settings.gitUserName}
              onChange={(e) => updateSettings({ gitUserName: e.target.value })}
            />
          </label>

          <label className="field-group">
            <span className="field-label">Git Author Email</span>
            <input
              type="email"
              className="field-input"
              aria-label="Git author email"
              value={settings.gitUserEmail}
              onChange={(e) => updateSettings({ gitUserEmail: e.target.value })}
            />
          </label>

          <form className="field-group" onSubmit={(e) => void handleSaveSearchKey(e)}>
            <span className="field-label">
              Search API Key{' '}
              {vaultSummary.extraMasks.searchApiKey
                ? `(Saved: ${vaultSummary.extraMasks.searchApiKey})`
                : ''}
            </span>
            <div className="inline-input-row">
              <input
                type="password"
                className="field-input mono"
                aria-label="Search API key"
                placeholder="Tavily / Search API key"
                value={searchKeyDraft}
                onChange={(e) => setSearchKeyDraft(e.target.value)}
              />
              <button type="submit" className="btn-secondary">
                Save
              </button>
            </div>
          </form>
        </div>
      </div>

      <div className="settings-card">
        <h2 className="section-title">Keyboard Shortcuts</h2>
        <div className="shortcuts-table">
          <div className="shortcut-row">
            <span>Open Command Palette</span>
            <kbd className="keycap">CTRL+K</kbd>
          </div>
          <div className="shortcut-row">
            <span>Send Prompt / Slash Command</span>
            <kbd className="keycap">ENTER</kbd>
          </div>
          <div className="shortcut-row">
            <span>New Line in Composer</span>
            <kbd className="keycap">SHIFT+ENTER</kbd>
          </div>
          <div className="shortcut-row">
            <span>Close Menus / Modal</span>
            <kbd className="keycap">ESC</kbd>
          </div>
        </div>
      </div>
    </div>
  );
}
