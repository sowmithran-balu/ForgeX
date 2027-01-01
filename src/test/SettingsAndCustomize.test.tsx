import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { workspaceClient } from '../engine/workspaceClient';
import {
  DEFAULT_EXTENSIONS,
  DEFAULT_MCP_SERVERS,
  DEFAULT_OPENHANDS_SETTINGS,
  DEFAULT_PLUGINS_MARKETPLACE,
  DEFAULT_SKILLS,
} from '../data/defaults';
import { clearMemorySecretsForTest, redactText } from '../engine/secretsClient';
import { clearInMemorySnapshot } from '../engine/storage';
import {
  stripSecretsForExport,
  validateMcpServer,
  validateOpenHandsSettings,
  validateSecretName,
} from '../engine/validation';
import { useForgeStore } from '../store/useForgeStore';

function resetAllState() {
  clearInMemorySnapshot();
  clearMemorySecretsForTest();
  useForgeStore.setState({
    theme: 'dark',
    view: 'home',
    settingsPage: 'llm',
    customizeTab: 'mcp',
    mode: 'code',
    permission: 'Default',
    agent: 'Auto',
    branch: 'main',
    contextChips: [],
    draft: '',
    openDropdown: null,
    busy: false,
    workingAgents: new Set(),
    gateResolver: null,
    conversations: [],
    activeConversationId: null,
    automations: [],
    extensions: DEFAULT_EXTENSIONS,
    settings: DEFAULT_OPENHANDS_SETTINGS,
    mcpServers: DEFAULT_MCP_SERVERS,
    skills: DEFAULT_SKILLS,
    pluginsMarketplace: DEFAULT_PLUGINS_MARKETPLACE,
    filterOpen: false,
    filterQuery: '',
    commandPaletteOpen: false,
    mobileDrawerOpen: false,
    toasts: [],
  });
}

describe('Validators & Secret Redaction', () => {
  beforeEach(() => {
    resetAllState();
  });

  it('validates settings, MCP server configs, secret names, and strips exported secrets', () => {
    expect(validateSecretName('MY_SECRET_1')).toBeNull();
    expect(validateSecretName('123BAD')).not.toBeNull();

    expect(
      validateMcpServer({ name: 'test', transport: 'http', url: 'https://localhost:8080/mcp' })
        .valid,
    ).toBe(true);
    expect(
      validateMcpServer({ name: 'test', transport: 'http', url: 'ftp://bad' }).valid,
    ).toBe(false);

    const badSettings = { ...DEFAULT_OPENHANDS_SETTINGS, maxIterations: 0 };
    expect(validateOpenHandsSettings(badSettings).valid).toBe(false);

    const dirty = {
      ...DEFAULT_OPENHANDS_SETTINGS,
      llmProfiles: [
        { ...DEFAULT_OPENHANDS_SETTINGS.llmProfiles[0], keyMasked: 'sk-1234' },
      ],
    };
    const sanitized = stripSecretsForExport(dirty);
    expect(sanitized.llmProfiles[0].keyMasked).toBe('');
    expect(redactText('Error with sk-abc123456789 token')).toBe('Error with [REDACTED] token');
  });
});

describe('OpenHands Settings, Customize & Slash Commands', () => {
  beforeEach(() => {
    resetAllState();
  });

  it('supports Settings navigation, LLM profiles, Secrets (name-only), Runtime local warning, and Cloud API keys visibility', async () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }));

    expect(screen.getByRole('heading', { name: 'Settings' })).toBeInTheDocument();
    expect(screen.getByText(/OpenHands LLM key/i)).toBeInTheDocument();
    expect(screen.getByText(/OpenHands Cloud API key/i)).toBeInTheDocument();

    // API Keys hidden in local mode
    expect(screen.queryByRole('button', { name: 'API Keys' })).not.toBeInTheDocument();

    // Create & save LLM profile key
    fireEvent.change(screen.getByRole('textbox', { name: 'New LLM profile name' }), {
      target: { value: 'Fast Profile' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Create' }));
    expect(screen.getAllByText('Fast Profile').length).toBeGreaterThan(0);

    // Secrets page stores name only
    fireEvent.click(screen.getByRole('button', { name: 'Secrets' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Secret name' }), {
      target: { value: 'NPM_TOKEN' },
    });
    fireEvent.change(screen.getByLabelText('Secret value'), {
      target: { value: 'super-secret-value-999' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Add secret' }));

    await waitFor(() => {
      expect(screen.getByText('NPM_TOKEN')).toBeInTheDocument();
    });
    expect(screen.queryByText('super-secret-value-999')).not.toBeInTheDocument();

    // Runtime local warning
    fireEvent.click(screen.getByRole('button', { name: 'Runtime & Sandbox' }));
    fireEvent.change(screen.getByRole('combobox', { name: 'Runtime Provider' }), {
      target: { value: 'local' },
    });
    expect(
      screen.getByText(/no container isolation/i),
    ).toBeInTheDocument();

    // Switch backend to remote -> Cloud API Keys page appears
    fireEvent.click(screen.getByRole('button', { name: 'Backend' }));
    fireEvent.change(screen.getByRole('combobox', { name: 'Backend Mode' }), {
      target: { value: 'remote' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
    expect(screen.getByRole('button', { name: 'API Keys' })).toBeInTheDocument();
  });

  it('supports Customize MCP servers, Skills markdown editor, Plugins, and slash commands', async () => {
    render(<App />);
    const textarea = screen.getByRole('textbox', { name: 'Goal prompt' });

    // /mcp slash command routes straight to Customize -> MCP Servers
    fireEvent.change(textarea, { target: { value: '/mcp' } });
    fireEvent.keyDown(textarea, { key: 'Enter' });

    expect(screen.getByRole('heading', { name: 'Customize' })).toBeInTheDocument();
    fireEvent.change(screen.getByRole('textbox', { name: 'MCP server name' }), {
      target: { value: 'sentry-mcp' },
    });
    fireEvent.change(screen.getByRole('textbox', { name: 'MCP command' }), {
      target: { value: 'npx' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Add MCP server' }));
    expect(screen.getByText('sentry-mcp')).toBeInTheDocument();

    // Skills tab
    fireEvent.click(screen.getByRole('tab', { name: 'Skills' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Skill name' }), {
      target: { value: 'python-style' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Create skill' }));
    expect(screen.getByText('python-style')).toBeInTheDocument();

    // Plugins tab
    fireEvent.click(screen.getByRole('tab', { name: 'Plugins & Apps (Beta)' }));
    const installBtns = screen.getAllByRole('button', { name: 'Install' });
    fireEvent.click(installBtns[0]);
    expect(screen.getByText('Plugin installed & enabled')).toBeInTheDocument();
  });

  it('directs Personal Workspace to dedicated split-pane Workspace page with sorted tree, VS Code launch, and Terminal', async () => {
    const wtSpy = vi
      .spyOn(workspaceClient, 'openWindowsTerminal')
      .mockResolvedValue({ ok: true, cwd: 'C:\\Users\\Mithran.B\\ForgeX', launcher: 'wt.exe' });

    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Personal Workspace' }));

    expect(screen.getByRole('tab', { name: 'Workspace' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Jupyter' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /App.*BETA/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Browser' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Open in VS Code' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'New Project' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'New file' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'New workspace folder' })).toBeInTheDocument();

    const mainSplitter = screen.getByRole('separator', {
      name: 'Resize Personal Workspace and Workspace panes',
    });
    expect(mainSplitter).toHaveAttribute('aria-valuenow', '42');
    fireEvent.keyDown(mainSplitter, { key: 'ArrowRight' });
    expect(Number(mainSplitter.getAttribute('aria-valuenow'))).toBeGreaterThan(42);
    fireEvent.doubleClick(mainSplitter);
    expect(mainSplitter).toHaveAttribute('aria-valuenow', '42');

    expect(
      screen.getByRole('separator', { name: 'Resize workspace file tree and editor' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('separator', { name: 'Resize workspace editor and terminal' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Open Windows Terminal' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Auto-open WT' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('button', { name: 'Lock Input' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ctrl+C' })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Windows terminal shell' })).toBeInTheDocument();
    expect(screen.getByText('Workspace ready')).toBeInTheDocument();

    await waitFor(() => {
      expect(wtSpy).toHaveBeenCalled();
    });

    // Toggle Terminal pane off and back on -> hides and restores ConPTY terminal
    const termToggleBtn = screen.getByRole('button', { name: 'Terminal' });
    fireEvent.click(termToggleBtn);
    expect(screen.queryByRole('button', { name: 'Open Windows Terminal' })).not.toBeInTheDocument();
    fireEvent.click(termToggleBtn);
    expect(screen.getByRole('button', { name: 'Open Windows Terminal' })).toBeInTheDocument();

    wtSpy.mockRestore();

    fireEvent.click(screen.getByRole('tab', { name: 'Jupyter' }));
    expect(screen.getByRole('textbox', { name: 'Jupyter cell code' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /App.*BETA/i }));
    expect(screen.getByRole('textbox', { name: 'App preview URL' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'Browser' }));
    expect(screen.getByRole('textbox', { name: 'Agent browser URL' })).toBeInTheDocument();
  });
});
