import { useState } from 'react';
import { useForgeStore } from '../store/useForgeStore';
import type { CustomizeTabId, McpServerItem, SkillItem } from '../types/forge';

const TABS: { id: CustomizeTabId; label: string }[] = [
  { id: 'mcp', label: 'MCP Servers' },
  { id: 'skills', label: 'Skills' },
  { id: 'plugins', label: 'Plugins & Apps (Beta)' },
];

export function CustomizeView() {
  const customizeTab = useForgeStore((s) => s.customizeTab);
  const setCustomizeTab = useForgeStore((s) => s.setCustomizeTab);

  const mcpServers = useForgeStore((s) => s.mcpServers);
  const addMcpServer = useForgeStore((s) => s.addMcpServer);
  const updateMcpServer = useForgeStore((s) => s.updateMcpServer);
  const deleteMcpServer = useForgeStore((s) => s.deleteMcpServer);
  const toggleMcpServer = useForgeStore((s) => s.toggleMcpServer);
  const testMcpServer = useForgeStore((s) => s.testMcpServer);

  const skills = useForgeStore((s) => s.skills);
  const addOrUpdateSkill = useForgeStore((s) => s.addOrUpdateSkill);
  const toggleSkill = useForgeStore((s) => s.toggleSkill);
  const deleteSkill = useForgeStore((s) => s.deleteSkill);

  const pluginsMarketplace = useForgeStore((s) => s.pluginsMarketplace);
  const installPluginItem = useForgeStore((s) => s.installPluginItem);
  const togglePluginItem = useForgeStore((s) => s.togglePluginItem);

  const extensions = useForgeStore((s) => s.extensions);
  const toggleExtension = useForgeStore((s) => s.toggleExtension);

  // MCP form state
  const [editingMcpId, setEditingMcpId] = useState<string | null>(null);
  const [mcpName, setMcpName] = useState('');
  const [mcpTransport, setMcpTransport] = useState<'stdio' | 'sse' | 'http'>('stdio');
  const [mcpCommand, setMcpCommand] = useState('');
  const [mcpArgs, setMcpArgs] = useState('');
  const [mcpUrl, setMcpUrl] = useState('');
  const [mcpError, setMcpError] = useState<string | null>(null);

  // Skill editor state
  const [editingSkillId, setEditingSkillId] = useState<string | null>(null);
  const [skillName, setSkillName] = useState('');
  const [skillScope, setSkillScope] = useState<SkillItem['scope']>('repository');
  const [skillPath, setSkillPath] = useState('.agents/skills/new-skill/SKILL.md');
  const [skillTriggers, setSkillTriggers] = useState('always');
  const [skillContent, setSkillContent] = useState('# New Skill\n\nDescribe agent instructions here.');

  const resetMcpForm = () => {
    setEditingMcpId(null);
    setMcpName('');
    setMcpTransport('stdio');
    setMcpCommand('');
    setMcpArgs('');
    setMcpUrl('');
    setMcpError(null);
  };

  const handleSaveMcp = (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      name: mcpName.trim(),
      transport: mcpTransport,
      command: mcpTransport === 'stdio' ? mcpCommand.trim() : undefined,
      args: mcpTransport === 'stdio' ? mcpArgs.trim() : undefined,
      url: mcpTransport !== 'stdio' ? mcpUrl.trim() : undefined,
      enabled: true,
    };

    if (editingMcpId) {
      updateMcpServer(editingMcpId, payload);
      resetMcpForm();
      return;
    }

    const res = addMcpServer(payload);
    if (!res.ok) {
      setMcpError(res.error || 'Invalid MCP server');
    } else {
      resetMcpForm();
    }
  };

  const startEditMcp = (srv: McpServerItem) => {
    setEditingMcpId(srv.id);
    setMcpName(srv.name);
    setMcpTransport(srv.transport);
    setMcpCommand(srv.command ?? '');
    setMcpArgs(srv.args ?? '');
    setMcpUrl(srv.url ?? '');
    setMcpError(null);
  };

  const startEditSkill = (skill: SkillItem) => {
    setEditingSkillId(skill.id);
    setSkillName(skill.name);
    setSkillScope(skill.scope);
    setSkillPath(skill.path);
    setSkillTriggers(skill.triggers);
    setSkillContent(skill.content);
  };

  const handleSaveSkill = (e: React.FormEvent) => {
    e.preventDefault();
    if (!skillName.trim()) return;
    addOrUpdateSkill({
      id: editingSkillId ?? undefined,
      name: skillName.trim(),
      scope: skillScope,
      path: skillPath.trim() || `.agents/skills/${skillName.trim()}/SKILL.md`,
      triggers: skillTriggers.trim() || 'always',
      content: skillContent,
      enabled: true,
    });
    setEditingSkillId(null);
    setSkillName('');
    setSkillPath('.agents/skills/new-skill/SKILL.md');
    setSkillTriggers('always');
    setSkillContent('# New Skill\n\nDescribe agent instructions here.');
  };

  return (
    <div className="main-scroll">
      <div className="main-container">
        <header className="customize-header">
          <h1 className="customize-title">Customize</h1>
          <p className="customize-subtitle">
            Manage MCP servers, Skills (<code>.agents/skills</code>, <code>.openhands/skills</code>
            ), and Plugins & Apps shared with ForgeX agents.
          </p>

          <div className="segmented-control" role="tablist" aria-label="Customize sections">
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={customizeTab === t.id}
                aria-pressed={customizeTab === t.id}
                className="segment-btn"
                onClick={() => setCustomizeTab(t.id)}
              >
                {t.label}
              </button>
            ))}
          </div>
        </header>

        {customizeTab === 'mcp' && (
          <div className="settings-page-stack">
            <div className="settings-card">
              <h2 className="section-title">
                {editingMcpId ? 'Edit MCP Server' : 'Add MCP Server'}
              </h2>
              <form className="settings-card-grid" onSubmit={handleSaveMcp}>
                <label className="field-group">
                  <span className="field-label">Server Name</span>
                  <input
                    type="text"
                    className="field-input mono"
                    aria-label="MCP server name"
                    placeholder="e.g. github-mcp"
                    value={mcpName}
                    onChange={(e) => setMcpName(e.target.value)}
                  />
                </label>

                <label className="field-group">
                  <span className="field-label">Transport</span>
                  <select
                    className="field-input mono"
                    aria-label="MCP transport"
                    value={mcpTransport}
                    onChange={(e) =>
                      setMcpTransport(e.target.value as 'stdio' | 'sse' | 'http')
                    }
                  >
                    <option value="stdio">stdio</option>
                    <option value="sse">SSE</option>
                    <option value="http">HTTP (SHTTP)</option>
                  </select>
                </label>

                {mcpTransport === 'stdio' ? (
                  <>
                    <label className="field-group">
                      <span className="field-label">Command</span>
                      <input
                        type="text"
                        className="field-input mono"
                        aria-label="MCP command"
                        placeholder="npx"
                        value={mcpCommand}
                        onChange={(e) => setMcpCommand(e.target.value)}
                      />
                    </label>
                    <label className="field-group">
                      <span className="field-label">Arguments</span>
                      <input
                        type="text"
                        className="field-input mono"
                        aria-label="MCP args"
                        placeholder="-y @modelcontextprotocol/server-filesystem /projects"
                        value={mcpArgs}
                        onChange={(e) => setMcpArgs(e.target.value)}
                      />
                    </label>
                  </>
                ) : (
                  <label className="field-group">
                    <span className="field-label">Endpoint URL</span>
                    <input
                      type="url"
                      className="field-input mono"
                      aria-label="MCP endpoint URL"
                      placeholder="https://localhost:8085/mcp"
                      value={mcpUrl}
                      onChange={(e) => setMcpUrl(e.target.value)}
                    />
                  </label>
                )}

                {mcpError && (
                  <div className="field-error" role="alert">
                    {mcpError}
                  </div>
                )}

                <div className="form-actions">
                  {editingMcpId && (
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={resetMcpForm}
                    >
                      Cancel
                    </button>
                  )}
                  <button type="submit" className="btn-primary">
                    {editingMcpId ? 'Update server' : 'Add MCP server'}
                  </button>
                </div>
              </form>
            </div>

            <div className="extension-grid">
              {mcpServers.map((srv) => (
                <div key={srv.id} className="extension-card">
                  <div className="extension-card-body">
                    <div className="extension-card-name">
                      {srv.name}{' '}
                      <span className="step-status mono">{srv.transport}</span>{' '}
                      <span className="step-status">{srv.status}</span>
                    </div>
                    <div className="extension-card-desc mono">
                      {srv.transport === 'stdio'
                        ? `${srv.command || ''} ${srv.args || ''}`
                        : srv.url}
                    </div>
                    {srv.tools.length > 0 && (
                      <div className="tools-chip-list">
                        {srv.tools.map((t) => (
                          <span key={t} className="context-chip">
                            {t}
                          </span>
                        ))}
                      </div>
                    )}
                    <div className="card-inline-actions">
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={() => void testMcpServer(srv.id)}
                      >
                        Test connection
                      </button>
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={() => startEditMcp(srv)}
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={() => deleteMcpServer(srv.id)}
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="toggle-switch"
                    aria-label={`Toggle ${srv.name}`}
                    aria-pressed={srv.enabled}
                    onClick={() => toggleMcpServer(srv.id)}
                  >
                    <span className="toggle-thumb" aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {customizeTab === 'skills' && (
          <div className="settings-page-stack">
            <div className="settings-card">
              <h2 className="section-title">
                {editingSkillId ? 'Edit Skill Markdown' : 'Create Skill'}
              </h2>
              <form className="settings-page-stack" onSubmit={handleSaveSkill}>
                <div className="settings-card-grid">
                  <label className="field-group">
                    <span className="field-label">Skill Name</span>
                    <input
                      type="text"
                      className="field-input mono"
                      aria-label="Skill name"
                      placeholder="api-conventions"
                      value={skillName}
                      onChange={(e) => setSkillName(e.target.value)}
                    />
                  </label>
                  <label className="field-group">
                    <span className="field-label">Scope</span>
                    <select
                      className="field-input"
                      aria-label="Skill scope"
                      value={skillScope}
                      onChange={(e) =>
                        setSkillScope(e.target.value as SkillItem['scope'])
                      }
                    >
                      <option value="repository">Repository (.agents/skills / .openhands/skills)</option>
                      <option value="public">Public</option>
                      <option value="user">User (~/.openhands/skills)</option>
                    </select>
                  </label>
                  <label className="field-group">
                    <span className="field-label">File Path</span>
                    <input
                      type="text"
                      className="field-input mono"
                      aria-label="Skill path"
                      value={skillPath}
                      onChange={(e) => setSkillPath(e.target.value)}
                    />
                  </label>
                  <label className="field-group">
                    <span className="field-label">Triggers (always, keywords, or path globs)</span>
                    <input
                      type="text"
                      className="field-input mono"
                      aria-label="Skill triggers"
                      value={skillTriggers}
                      onChange={(e) => setSkillTriggers(e.target.value)}
                    />
                  </label>
                </div>

                <label className="field-group">
                  <span className="field-label">SKILL.md Markdown Editor</span>
                  <textarea
                    rows={6}
                    className="field-input mono"
                    aria-label="Skill markdown content"
                    value={skillContent}
                    onChange={(e) => setSkillContent(e.target.value)}
                  />
                </label>

                <div className="form-actions">
                  {editingSkillId && (
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => {
                        setEditingSkillId(null);
                        setSkillName('');
                      }}
                    >
                      Cancel
                    </button>
                  )}
                  <button type="submit" className="btn-primary">
                    {editingSkillId ? 'Save skill changes' : 'Create skill'}
                  </button>
                </div>
              </form>
            </div>

            {(['public', 'repository', 'user'] as const).map((scope) => {
              const scoped = skills.filter((s) => s.scope === scope);
              return (
                <section key={scope}>
                  <h2 className="extension-group-title">{scope} skills</h2>
                  <div className="extension-grid">
                    {scoped.map((skill) => (
                      <div key={skill.id} className="extension-card">
                        <div className="extension-card-body">
                          <div className="extension-card-name">{skill.name}</div>
                          <div className="extension-card-desc mono">{skill.path}</div>
                          <div className="field-hint">Triggers: {skill.triggers}</div>
                          <div className="card-inline-actions">
                            <button
                              type="button"
                              className="btn-secondary"
                              onClick={() => startEditSkill(skill)}
                            >
                              Edit Markdown
                            </button>
                            <button
                              type="button"
                              className="btn-secondary"
                              onClick={() => deleteSkill(skill.id)}
                            >
                              Delete
                            </button>
                          </div>
                        </div>
                        <button
                          type="button"
                          className="toggle-switch"
                          aria-label={`Toggle ${skill.name}`}
                          aria-pressed={skill.enabled}
                          onClick={() => toggleSkill(skill.id)}
                        >
                          <span className="toggle-thumb" aria-hidden="true" />
                        </button>
                      </div>
                    ))}
                  </div>
                </section>
              );
            })}
          </div>
        )}

        {customizeTab === 'plugins' && (
          <div className="customize-groups">
            <section>
              <h2 className="extension-group-title">Plugins & Apps Marketplace (Beta)</h2>
              <div className="extension-grid">
                {pluginsMarketplace.map((item) => (
                  <div key={item.id} className="extension-card">
                    <div className="extension-card-body">
                      <div className="extension-card-name">
                        {item.name}{' '}
                        <span className="step-status mono">
                          {item.kind} v{item.version}
                        </span>
                      </div>
                      <div className="extension-card-desc">{item.description}</div>
                      {!item.installed && (
                        <div className="card-inline-actions">
                          <button
                            type="button"
                            className="btn-primary"
                            onClick={() => installPluginItem(item.id)}
                          >
                            Install
                          </button>
                        </div>
                      )}
                    </div>
                    {item.installed && (
                      <button
                        type="button"
                        className="toggle-switch"
                        aria-label={`Toggle ${item.name}`}
                        aria-pressed={item.enabled}
                        onClick={() => togglePluginItem(item.id)}
                      >
                        <span className="toggle-thumb" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </section>

            {extensions.map((group) => (
              <section key={group.group} aria-labelledby={`ext-group-${group.group}`}>
                <h2 id={`ext-group-${group.group}`} className="extension-group-title">
                  {group.group}
                </h2>
                <div className="extension-grid">
                  {group.items.map((item) => (
                    <div key={item.id} className="extension-card">
                      <div>
                        <div className="extension-card-name">{item.name}</div>
                        <div className="extension-card-desc">{item.description}</div>
                      </div>
                      <button
                        type="button"
                        className="toggle-switch"
                        aria-label={`Toggle ${item.name}`}
                        aria-pressed={item.enabled}
                        onClick={() => toggleExtension(group.group, item.id)}
                      >
                        <span className="toggle-thumb" aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
