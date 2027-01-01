import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import App from '../App';
import { DEFAULT_EXTENSIONS } from '../data/defaults';
import { clearInMemorySnapshot } from '../engine/storage';
import { useForgeStore } from '../store/useForgeStore';

function resetStore() {
  clearInMemorySnapshot();
  useForgeStore.setState({
    theme: 'dark',
    view: 'home',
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
    filterOpen: false,
    filterQuery: '',
    commandPaletteOpen: false,
    mobileDrawerOpen: false,
    toasts: [],
  });
  document.documentElement.setAttribute('data-theme', 'dark');
}

describe('ForgeX Home UI', () => {
  beforeEach(() => {
    resetStore();
  });

  it('renders Home screen elements, agents, chips, recommended cards, and empty states', () => {
    render(<App />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'What do you want to work on?',
    );
    expect(screen.getByText('Planner')).toBeInTheDocument();
    expect(screen.getByText('Coder')).toBeInTheDocument();
    expect(screen.getByText('Tester')).toBeInTheDocument();
    expect(screen.getByText('Security')).toBeInTheDocument();
    expect(screen.getByText('Docs')).toBeInTheDocument();
    expect(screen.getByText('owner/repo')).toBeInTheDocument();
    expect(screen.getByText('main')).toBeInTheDocument();
    expect(screen.getByText('No conversations found')).toBeInTheDocument();
    expect(
      screen.getByText('No automations yet. Add one to automate repetitive work.'),
    ).toBeInTheDocument();
  });

  it('validates empty send and blocks @.env from shared context', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(screen.getByText('Describe what to build first')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Add context' }));
    fireEvent.click(screen.getByRole('menuitem', { name: /@\.env/i }));
    expect(
      screen.getByText('Blocked by rule: secrets never enter shared context'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Remove @.env' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Add context' }));
    fireEvent.click(screen.getByRole('menuitem', { name: /@src\//i }));
    expect(screen.getByText('@src/')).toBeInTheDocument();
  });

  it('cycles and clears branch chip, and toggles theme', () => {
    render(<App />);
    const branchBtn = screen.getByRole('button', { name: 'main' });
    fireEvent.click(branchBtn);
    expect(screen.getByRole('button', { name: 'dev' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'dev' }));
    expect(screen.getByRole('button', { name: 'feature/auth' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Clear branch' }));
    expect(screen.getByRole('button', { name: '+ Branch' })).toBeInTheDocument();

    const themeBtn = screen.getByRole('button', { name: 'Toggle light or dark theme' });
    fireEvent.click(themeBtn);
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
  });

  it('runs Default permission flow with inline gate Allow once and completes', async () => {
    render(<App />);
    const textarea = screen.getByRole('textbox', { name: 'Goal prompt' });
    fireEvent.change(textarea, { target: { value: 'Update docs and refactor api' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    expect(screen.getByText('ForgeX orchestrator')).toBeInTheDocument();
    expect(screen.getByText('Map request to 0 context items')).toBeInTheDocument();
    expect(screen.getByText('Update documentation and README')).toBeInTheDocument();

    await waitFor(
      () => {
        expect(
          screen.getByText('Coder wants to write to src/. Allow it?'),
        ).toBeInTheDocument();
      },
      { timeout: 6000 },
    );

    fireEvent.click(screen.getByRole('button', { name: 'Allow once' }));

    await waitFor(
      () => {
        expect(
          screen.getByText('Docs wants to write to src/. Allow it?'),
        ).toBeInTheDocument();
      },
      { timeout: 6000 },
    );

    fireEvent.click(screen.getByRole('button', { name: 'Allow once' }));

    await waitFor(
      () => {
        expect(
          screen.getByText('3 files changed (+38 -9). 8 tests passed. No security findings.'),
        ).toBeInTheDocument();
      },
      { timeout: 6000 },
    );
  }, 15000);

  it('blocks write and skips later steps on Deny', async () => {
    render(<App />);
    const textarea = screen.getByRole('textbox', { name: 'Goal prompt' });
    fireEvent.change(textarea, { target: { value: 'Fix bug in src' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    await waitFor(
      () => {
        expect(
          screen.getByText('Coder wants to write to src/. Allow it?'),
        ).toBeInTheDocument();
      },
      { timeout: 6000 },
    );

    fireEvent.click(screen.getByRole('button', { name: 'Deny' }));

    await waitFor(() => {
      expect(
        screen.getByText('Stopped before finishing: a write was blocked by your permission mode.'),
      ).toBeInTheDocument();
    });

    const skippedBadges = screen.getAllByText('skipped');
    expect(skippedBadges.length).toBe(2);
  }, 10000);

  it('blocks write immediately in Read-only mode', async () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Default' }));
    fireEvent.click(screen.getByRole('menuitemradio', { name: /Read-only/i }));

    const textarea = screen.getByRole('textbox', { name: 'Goal prompt' });
    fireEvent.change(textarea, { target: { value: 'Refactor handler' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    await waitFor(
      () => {
        expect(
          screen.getByText('Stopped before finishing: a write was blocked by your permission mode.'),
        ).toBeInTheDocument();
      },
      { timeout: 6000 },
    );
    expect(screen.queryByRole('button', { name: 'Allow once' })).not.toBeInTheDocument();
    expect(screen.getAllByText('skipped').length).toBe(2);
  }, 10000);

  it('runs straight through in Auto-apply mode without gate', async () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Default' }));
    fireEvent.click(screen.getByRole('menuitemradio', { name: /Auto-apply/i }));

    const textarea = screen.getByRole('textbox', { name: 'Goal prompt' });
    fireEvent.change(textarea, { target: { value: 'Add validation helper' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    await waitFor(
      () => {
        expect(
          screen.getByText('2 files changed (+24 -6). 8 tests passed. No security findings.'),
        ).toBeInTheDocument();
      },
      { timeout: 9000 },
    );
    expect(screen.queryByRole('button', { name: 'Allow once' })).not.toBeInTheDocument();
  }, 12000);

  it('supports Automate mode, toggling automations, and CTRL+K command palette', () => {
    render(<App />);
    const modeGroup = screen.getByRole('group', { name: 'Workspace mode' });
    fireEvent.click(within(modeGroup).getByRole('button', { name: 'Automate' }));

    const textarea = screen.getByRole('textbox', { name: 'Goal prompt' });
    fireEvent.change(textarea, { target: { value: 'Nightly security sweep' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    expect(screen.getByText('Nightly security sweep')).toBeInTheDocument();
    const autoToggle = screen.getByRole('button', {
      name: 'Toggle Nightly security sweep',
    });
    expect(autoToggle).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(autoToggle);
    expect(autoToggle).toHaveAttribute('aria-pressed', 'false');

    act(() => {
      fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    });
    expect(screen.getByRole('dialog', { name: 'Command palette' })).toBeInTheDocument();
    const paletteInput = screen.getByRole('textbox', { name: 'Search commands' });
    fireEvent.change(paletteInput, { target: { value: 'Customize' } });
    fireEvent.keyDown(paletteInput, { key: 'Enter' });

    expect(screen.getByRole('heading', { name: 'Customize' })).toBeInTheDocument();
  });

  it('coordinates all five specialized roles sequentially with shared handoff vs single-agent scope', async () => {
    const { buildPlannedSteps, createAgentEngine } = await import('../engine/agentEngine');
    const { createPermissionFirewall } = await import('../engine/permissionLayer');
    const firewall = createPermissionFirewall();

    // Explicit command permission checks across modes
    expect(
      await firewall.checkCommand?.({
        agent: 'Tester',
        command: 'npm test',
        permission: 'Read-only',
        requestInteractiveGate: async () => 'allow',
      }),
    ).toBe('deny');
    expect(
      await firewall.checkCommand?.({
        agent: 'Tester',
        command: 'npm test',
        permission: 'Auto-apply',
        requestInteractiveGate: async () => 'deny',
      }),
    ).toBe('allow');
    expect(
      await firewall.checkCommand?.({
        agent: 'Tester',
        command: 'npm test',
        permission: 'Default',
        requestInteractiveGate: async () => 'deny',
      }),
    ).toBe('deny');

    const engine = createAgentEngine();

    // Single-agent mode executes only the chosen agent without test/security handoffs
    const singleSteps = buildPlannedSteps({
      prompt: 'Update handler',
      contextChips: ['@src/'],
      permission: 'Auto-apply',
      agentSelection: 'Coder',
      branch: 'main',
    });
    expect(singleSteps.map((s) => s.agent)).toEqual(['Coder']);

    // Multi-agent Auto mode coordinates Planner -> Coder -> Tester -> Security -> Docs via shared handoff
    const autoSteps = buildPlannedSteps({
      prompt: 'Update API and docs README',
      contextChips: ['@src/', '@tests/'],
      permission: 'Auto-apply',
      agentSelection: 'Auto',
      branch: 'main',
    });
    expect(autoSteps.map((s) => s.agent)).toEqual([
      'Planner',
      'Coder',
      'Tester',
      'Security',
      'Docs',
    ]);

    const handoffSnapshots: { completedAgents: string[]; changedFiles: string[]; testsPassed: number }[] = [];
    let finalSummary = '';
    await engine.run(
      {
        prompt: 'Update API and docs README',
        contextChips: ['@src/', '@tests/'],
        permission: 'Auto-apply',
        agentSelection: 'Auto',
        branch: 'main',
      },
      autoSteps,
      {
        onStepUpdate: () => {},
        onAgentWorking: () => {},
        onHandoffUpdate: (h) =>
          handoffSnapshots.push({
            completedAgents: h.completedAgents,
            changedFiles: h.changedFiles,
            testsPassed: h.testsPassed,
          }),
        requestWriteGate: async () => 'allow',
        onComplete: (_status, summary) => {
          finalSummary = summary;
        },
      },
    );

    const last = handoffSnapshots[handoffSnapshots.length - 1];
    expect(last.completedAgents).toEqual(['Planner', 'Coder', 'Tester', 'Security', 'Docs']);
    expect(last.changedFiles).toEqual(['src/orchestrator.ts', 'README.md']);
    expect(last.testsPassed).toBe(8);
    expect(finalSummary).toBe('3 files changed (+38 -9). 8 tests passed. No security findings.');
  }, 12000);

  it('tokenizes Python and TypeScript source with VS Code Dark+ token categories', async () => {
    const { tokenizeCode } = await import('../engine/syntaxHighlight');
    const samplePy = [
      'from fastapi import FastAPI',
      '# Enable CORS',
      'app = FastAPI(title="ForgeX", version=1)',
      'class ChatRequest(BaseModel):',
      '    enabled: bool = True',
    ].join('\n');

    const tokens = tokenizeCode(samplePy, 'main.py');
    expect(tokens.some((t) => t.text === 'from' && t.kind === 'keyword-ctrl')).toBe(true);
    expect(tokens.some((t) => t.text === 'FastAPI' && t.kind === 'type')).toBe(true);
    expect(tokens.some((t) => t.text === '# Enable CORS' && t.kind === 'comment')).toBe(true);
    expect(tokens.some((t) => t.text === '"ForgeX"' && t.kind === 'string')).toBe(true);
    expect(tokens.some((t) => t.text === '1' && t.kind === 'number')).toBe(true);
    expect(tokens.some((t) => t.text === 'class' && t.kind === 'keyword-decl')).toBe(true);
    expect(tokens.some((t) => t.text === 'True' && t.kind === 'keyword-decl')).toBe(true);
    expect(tokens.some((t) => t.text === '(' && t.kind === 'bracket-0')).toBe(true);
  });
});
