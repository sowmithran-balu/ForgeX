import { create } from 'zustand';
import { createOpenHandsClient } from '../api/openhandsClient';
import {
  ACP_PROFILES,
  AGENT_PROFILES,
  BRANCH_CYCLE,
  DEFAULT_EXTENSIONS,
  DEFAULT_MCP_SERVERS,
  DEFAULT_OPENHANDS_SETTINGS,
  DEFAULT_PLUGINS_MARKETPLACE,
  DEFAULT_SKILLS,
  FALLBACK_SUPPORTED_MODELS,
} from '../data/defaults';
import { buildPlannedSteps, createAgentEngine } from '../engine/agentEngine';
import { evaluateContextChip } from '../engine/permissionLayer';
import { redactText, secretsClient } from '../engine/secretsClient';
import { loadPersistedState, savePersistedState } from '../engine/storage';
import {
  stripSecretsForExport,
  validateMcpServer,
  validateOpenHandsSettings,
} from '../engine/validation';
import type {
  AgentName,
  AgentSelection,
  AutomationItem,
  BackendLaunchMode,
  BackendLogEntry,
  BackendStatusState,
  ComposerMode,
  Conversation,
  ConversationTurn,
  CustomizeTabId,
  DropdownId,
  ExtensionGroup,
  ExtensionGroupName,
  GateDecision,
  GateResolver,
  IntegrationProviderId,
  LlmProfile,
  McpServerItem,
  OpenHandsAppSettings,
  OpenHandsStreamEvent,
  PermissionMode,
  PersistedForgeData,
  PluginMarketplaceItem,
  RunStatus,
  SecretVaultSummary,
  SettingsPageId,
  SkillItem,
  StepStatus,
  ThemeMode,
  ToastMessage,
  TokenUsageCounters,
  ViewMode,
} from '../types/forge';

interface ForgeStoreState {
  theme: ThemeMode;
  view: ViewMode;
  settingsPage: SettingsPageId;
  customizeTab: CustomizeTabId;
  mode: ComposerMode;
  permission: PermissionMode;
  agent: AgentSelection;
  branch: string | null;
  contextChips: string[];
  draft: string;
  openDropdown: DropdownId;
  busy: boolean;
  workingAgents: Set<AgentName>;
  gateResolver: GateResolver | null;

  conversations: Conversation[];
  activeConversationId: string | null;
  automations: AutomationItem[];
  extensions: ExtensionGroup[];

  settings: OpenHandsAppSettings;
  supportedModels: string[];
  supportedAgents: string[];
  acpAgents: string[];
  vaultSummary: SecretVaultSummary;
  settingsSaving: boolean;
  settingsError: string | null;
  settingsSavedAt: number | null;

  backendStatus: BackendStatusState;
  backendLogs: BackendLogEntry[];

  mcpServers: McpServerItem[];
  skills: SkillItem[];
  pluginsMarketplace: PluginMarketplaceItem[];

  filterOpen: boolean;
  filterQuery: string;
  repoFilter: string;
  statusFilter: 'all' | RunStatus;
  workspaceOpen: boolean;
  commandPaletteOpen: boolean;
  mobileDrawerOpen: boolean;
  toasts: ToastMessage[];

  hydrate: () => Promise<void>;
  refreshVaultSummary: () => Promise<void>;
  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
  setView: (view: ViewMode) => void;
  setSettingsPage: (page: SettingsPageId) => void;
  setCustomizeTab: (tab: CustomizeTabId) => void;
  setMode: (mode: ComposerMode) => void;
  setPermission: (permission: PermissionMode) => void;
  setAgent: (agent: AgentSelection) => void;
  cycleBranch: () => void;
  clearBranch: () => void;
  restoreBranch: () => void;
  setRepoAndBranch: (repo: string, branch: string) => void;
  addContextChip: (chip: string) => void;
  removeContextChip: (chip: string) => void;
  setDraft: (draft: string) => void;
  setOpenDropdown: (dropdown: DropdownId) => void;
  setFilterOpen: (open: boolean) => void;
  setFilterQuery: (query: string) => void;
  setRepoFilter: (repo: string) => void;
  setStatusFilter: (status: 'all' | RunStatus) => void;
  setWorkspaceOpen: (open: boolean) => void;
  openWorkspace: () => void;
  setCommandPaletteOpen: (open: boolean) => void;
  setMobileDrawerOpen: (open: boolean) => void;
  showToast: (text: string) => void;
  dismissToast: (id: string) => void;

  // Conversations & Runs
  startNewChat: () => void;
  selectConversation: (id: string) => void;
  renameConversation: (id: string, title: string) => void;
  deleteConversation: (id: string) => void;
  clearConversations: () => void;
  pauseActiveRun: () => Promise<void>;
  resumeActiveRun: () => Promise<void>;
  stopActiveRun: () => Promise<void>;
  retryLastTurn: () => Promise<void>;
  condenseActiveConversation: () => Promise<void>;
  switchProfileMidRun: (profileId: string) => Promise<void>;
  exportConversationJson: (id: string) => string;
  submitDraft: (overridePrompt?: string) => Promise<void>;
  resolveGate: (decision: GateDecision) => void;

  // Automations & Extensions
  addAutomation: (automation: Omit<AutomationItem, 'id'>) => void;
  toggleAutomation: (id: string) => void;
  runAutomationNow: (id: string) => Promise<void>;
  toggleExtension: (group: ExtensionGroupName, id: string) => void;

  // Settings & Profiles
  updateSettings: (patch: Partial<OpenHandsAppSettings>) => void;
  saveAllSettings: () => Promise<boolean>;
  resetSettingsToDefaults: () => void;
  exportSettingsJson: () => string;
  importSettingsJson: (raw: string) => { ok: boolean; error?: string };
  createLlmProfile: (name: string) => string;
  updateLlmProfile: (id: string, patch: Partial<LlmProfile>) => void;
  renameLlmProfile: (id: string, name: string) => void;
  deleteLlmProfile: (id: string) => void;
  setDefaultLlmProfile: (id: string) => void;
  setActiveLlmProfile: (id: string) => void;
  saveLlmProfileKey: (profileId: string, apiKey: string) => Promise<void>;
  saveIntegrationToken: (provider: IntegrationProviderId, token: string) => Promise<void>;
  testIntegrationConnection: (provider: IntegrationProviderId) => Promise<void>;
  setCustomSecret: (name: string, value: string) => Promise<void>;
  deleteCustomSecret: (name: string) => Promise<void>;
  setSearchApiKey: (value: string) => Promise<void>;
  setCriticApiKey: (value: string) => Promise<void>;
  setRemoteBackendKey: (value: string) => Promise<void>;
  setDaytonaApiKey: (value: string) => Promise<void>;
  testDaytonaConnection: () => Promise<{ ok: boolean; keyName?: string; error?: string }>;

  // Backend lifecycle
  initBackendListeners: () => () => void;
  refreshBackendStatus: () => Promise<void>;
  startBackend: (override?: {
    mode?: BackendLaunchMode;
    port?: number;
    remoteUrl?: string;
    daytonaApiUrl?: string;
    daytonaTarget?: string;
    projectsDir?: string;
  }) => Promise<void>;
  stopBackend: () => Promise<void>;
  restartBackend: () => Promise<void>;
  checkBackendHealth: () => Promise<void>;
  updateBackendConfig: (
    config: Partial<{
      mode: BackendLaunchMode;
      port: number;
      remoteUrl: string;
      daytonaApiUrl: string;
      daytonaTarget: string;
      projectsDir: string;
    }>,
  ) => Promise<void>;
  fetchBackendCapabilities: () => Promise<void>;

  // Customize: MCP, Skills, Plugins
  addMcpServer: (server: Omit<McpServerItem, 'id' | 'status' | 'tools'>) => { ok: boolean; error?: string };
  updateMcpServer: (id: string, patch: Partial<McpServerItem>) => void;
  deleteMcpServer: (id: string) => void;
  toggleMcpServer: (id: string) => void;
  testMcpServer: (id: string) => Promise<void>;
  addOrUpdateSkill: (skill: Omit<SkillItem, 'id'> & { id?: string }) => void;
  toggleSkill: (id: string) => void;
  deleteSkill: (id: string) => void;
  installPluginItem: (id: string) => void;
  togglePluginItem: (id: string) => void;
}

function detectPreferredTheme(): ThemeMode {
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  }
  return 'dark';
}

function applyThemeToDocument(theme: ThemeMode): void {
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('data-theme', theme);
  }
}

const agentEngine = createAgentEngine();
const openHandsClient = createOpenHandsClient();

const INITIAL_BACKEND_STATUS: BackendStatusState = {
  mode: 'auto',
  resolvedDriver: null,
  status: 'stopped',
  port: 8000,
  remoteUrl: 'https://app.all-hands.dev',
  projectsDir: '~/projects',
  imageOrVersion: 'ghcr.io/openhands/agent-canvas:latest',
  serverVersion: null,
  healthy: false,
  ready: false,
  lastError: null,
  dockerAvailable: null,
  dockerDaemonRunning: null,
  isRemote: false,
  baseUrl: 'http://127.0.0.1:8000',
};

function persistSnapshot(state: ForgeStoreState): void {
  const payload: PersistedForgeData = {
    theme: state.theme,
    conversations: state.conversations,
    automations: state.automations,
    extensions: state.extensions,
    settings: stripSecretsForExport(state.settings),
    mcpServers: state.mcpServers,
    skills: state.skills,
    plugins: state.pluginsMarketplace,
  };
  void savePersistedState(payload);
}

function updateTurnInConversations(
  conversations: Conversation[],
  conversationId: string,
  turnId: string,
  updater: (turn: ConversationTurn) => ConversationTurn,
): Conversation[] {
  return conversations.map((conv) => {
    if (conv.id !== conversationId) return conv;
    const turns = conv.turns.map((turn) => (turn.id === turnId ? updater(turn) : turn));
    const latestStatus = turns[turns.length - 1]?.status ?? conv.status;
    return {
      ...conv,
      status: latestStatus,
      updatedAt: Date.now(),
      turns,
    };
  });
}

export const useForgeStore = create<ForgeStoreState>((set, get) => {
  const initialTheme = detectPreferredTheme();
  applyThemeToDocument(initialTheme);

  const executeRun = async (promptText: string) => {
    const state = get();
    if (state.busy) {
      state.showToast('A run is already in progress');
      return;
    }

    const trimmed = promptText.trim();
    if (!trimmed) {
      state.showToast('Describe what to build first');
      return;
    }

    const chipsSnapshot = [...state.contextChips];
    const permissionSnapshot = state.permission;
    const agentSnapshot = state.agent;
    const branchSnapshot = state.branch;
    const activeProfile =
      state.settings.llmProfiles.find((p) => p.id === state.settings.activeLlmProfileId) ??
      state.settings.llmProfiles[0];
    const effectiveModel = activeProfile?.advanced
      ? activeProfile.customModel
      : activeProfile?.model;

    const plannedSteps = buildPlannedSteps({
      prompt: trimmed,
      contextChips: chipsSnapshot,
      permission: permissionSnapshot,
      agentSelection: agentSnapshot,
      branch: branchSnapshot,
    });

    const turnId = `turn-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const newTurn: ConversationTurn = {
      id: turnId,
      user: trimmed,
      contextChips: chipsSnapshot,
      permission: permissionSnapshot,
      agentSelection: agentSnapshot,
      llmProfileName: activeProfile?.name,
      steps: plannedSteps,
      events: [],
      status: 'running',
      gate: null,
      summary: null,
      tokens: { promptTokens: 0, completionTokens: 0, costUsd: 0 },
    };

    const existingConv =
      (state.view === 'run' || state.view === 'workspace') && state.activeConversationId
        ? state.conversations.find((c) => c.id === state.activeConversationId)
        : undefined;

    const conversationId =
      existingConv?.id ?? `conv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

    set((prev) => {
      const nextConversations = existingConv
        ? prev.conversations.map((c) =>
            c.id === existingConv.id
              ? {
                  ...c,
                  status: 'running' as RunStatus,
                  updatedAt: Date.now(),
                  turns: [...c.turns, newTurn],
                }
              : c,
          )
        : [
            {
              id: conversationId,
              title: trimmed,
              repository: prev.settings.selectedRepo || 'owner/repo',
              branch: prev.branch || prev.settings.selectedBranch || 'main',
              llmProfileId: activeProfile?.id,
              status: 'running' as RunStatus,
              updatedAt: Date.now(),
              wsState: (prev.backendStatus.healthy ? 'open' : 'disconnected') as Conversation['wsState'],
              turns: [newTurn],
            },
            ...prev.conversations,
          ];

      return {
        view: prev.view === 'workspace' ? 'workspace' : 'run',
        activeConversationId: conversationId,
        draft: '',
        busy: true,
        openDropdown: null,
        conversations: nextConversations,
      };
    });

    persistSnapshot(get());

    await agentEngine.run(
      {
        prompt: trimmed,
        contextChips: chipsSnapshot,
        permission: permissionSnapshot,
        agentSelection: agentSnapshot,
        branch: branchSnapshot,
        repository: state.settings.selectedRepo || 'owner/repo',
        llmProfileId: activeProfile?.id,
        llmModel: effectiveModel,
        useLiveBackend: state.backendStatus.healthy,
      },
      plannedSteps,
      {
        onBackendConversationId: (backendConversationId) => {
          set((prev) => ({
            conversations: prev.conversations.map((c) =>
              c.id === conversationId ? { ...c, backendConversationId } : c,
            ),
          }));
          if (typeof window !== 'undefined' && window.forgeXBridge?.api) {
            void window.forgeXBridge.api.connectWs(backendConversationId);
          }
        },
        onStepUpdate: (stepId: string, status: StepStatus) => {
          set((prev) => ({
            conversations: updateTurnInConversations(
              prev.conversations,
              conversationId,
              turnId,
              (turn) => ({
                ...turn,
                steps: turn.steps.map((s) => (s.id === stepId ? { ...s, status } : s)),
              }),
            ),
          }));
        },
        onAgentWorking: (agentName: AgentName, isWorking: boolean) => {
          set((prev) => {
            const next = new Set(prev.workingAgents);
            if (isWorking) next.add(agentName);
            else next.delete(agentName);
            return { workingAgents: next };
          });
        },
        onStreamEvent: (event: OpenHandsStreamEvent) => {
          set((prev) => ({
            conversations: updateTurnInConversations(
              prev.conversations,
              conversationId,
              turnId,
              (turn) => ({
                ...turn,
                events: [...turn.events, event],
              }),
            ),
          }));
        },
        onTokensUpdate: (tokens: TokenUsageCounters) => {
          set((prev) => ({
            conversations: updateTurnInConversations(
              prev.conversations,
              conversationId,
              turnId,
              (turn) => ({
                ...turn,
                tokens,
              }),
            ),
          }));
        },
        requestWriteGate: (agentName: AgentName, targetPath: string, preview?: string) => {
          return new Promise<GateDecision>((resolve) => {
            set((prev) => ({
              gateResolver: resolve,
              conversations: updateTurnInConversations(
                prev.conversations,
                conversationId,
                turnId,
                (turn) => ({
                  ...turn,
                  gate: {
                    agent: agentName,
                    targetPath,
                    prompt: `${agentName} wants to write to ${targetPath}. Allow it?`,
                    risk: 'MEDIUM',
                    commandPreview: preview,
                  },
                }),
              ),
            }));
          });
        },
        onComplete: (status: RunStatus, summary: string) => {
          set((prev) => ({
            busy: false,
            workingAgents: new Set<AgentName>(),
            gateResolver: null,
            conversations: updateTurnInConversations(
              prev.conversations,
              conversationId,
              turnId,
              (turn) => ({
                ...turn,
                status,
                gate: null,
                summary,
              }),
            ),
          }));
          persistSnapshot(get());
        },
      },
    );
  };

  return {
    theme: initialTheme,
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
    workingAgents: new Set<AgentName>(),
    gateResolver: null,

    conversations: [],
    activeConversationId: null,
    automations: [],
    extensions: DEFAULT_EXTENSIONS,

    settings: DEFAULT_OPENHANDS_SETTINGS,
    supportedModels: FALLBACK_SUPPORTED_MODELS,
    supportedAgents: AGENT_PROFILES,
    acpAgents: ACP_PROFILES.map((a) => a.id).filter(Boolean),
    vaultSummary: {
      keychainBacked: false,
      llmMasks: {},
      remoteApiKeyMask: '',
      integrationMasks: {},
      extraMasks: {},
      customSecrets: [],
    },
    settingsSaving: false,
    settingsError: null,
    settingsSavedAt: null,

    backendStatus: INITIAL_BACKEND_STATUS,
    backendLogs: [],

    mcpServers: DEFAULT_MCP_SERVERS,
    skills: DEFAULT_SKILLS,
    pluginsMarketplace: DEFAULT_PLUGINS_MARKETPLACE,

    filterOpen: false,
    filterQuery: '',
    repoFilter: 'all',
    statusFilter: 'all',
    workspaceOpen: false,
    commandPaletteOpen: false,
    mobileDrawerOpen: false,
    toasts: [],

    hydrate: async () => {
      const [persisted, vaultSummary] = await Promise.all([
        loadPersistedState() as Promise<PersistedForgeData | null>,
        secretsClient.getSummary(),
      ]);
      const current = get();
      set({ vaultSummary });
      if (!persisted) return;
      if (current.busy || current.conversations.length > 0 || current.automations.length > 0) {
        return;
      }
      const nextTheme = persisted.theme ?? current.theme;
      applyThemeToDocument(nextTheme);
      const nextSettings = persisted.settings
        ? { ...DEFAULT_OPENHANDS_SETTINGS, ...persisted.settings }
        : current.settings;

      set({
        theme: nextTheme,
        conversations: Array.isArray(persisted.conversations) ? persisted.conversations : [],
        automations: Array.isArray(persisted.automations) ? persisted.automations : [],
        extensions:
          Array.isArray(persisted.extensions) && persisted.extensions.length > 0
            ? persisted.extensions
            : DEFAULT_EXTENSIONS,
        settings: nextSettings,
        branch: nextSettings.selectedBranch || 'main',
        permission: nextSettings.confirmationMode ? 'Default' : 'Auto-apply',
        mcpServers:
          Array.isArray(persisted.mcpServers) && persisted.mcpServers.length > 0
            ? persisted.mcpServers
            : DEFAULT_MCP_SERVERS,
        skills:
          Array.isArray(persisted.skills) && persisted.skills.length > 0
            ? persisted.skills
            : DEFAULT_SKILLS,
        pluginsMarketplace:
          Array.isArray(persisted.plugins) && persisted.plugins.length > 0
            ? persisted.plugins
            : DEFAULT_PLUGINS_MARKETPLACE,
      });
    },

    refreshVaultSummary: async () => {
      const vaultSummary = await secretsClient.getSummary();
      set({ vaultSummary });
    },

    setTheme: (theme) => {
      applyThemeToDocument(theme);
      set({ theme });
      persistSnapshot(get());
    },

    toggleTheme: () => {
      const next: ThemeMode = get().theme === 'dark' ? 'light' : 'dark';
      applyThemeToDocument(next);
      set({ theme: next });
      persistSnapshot(get());
    },

    setView: (view) => set({ view, openDropdown: null }),
    setSettingsPage: (settingsPage) => set({ settingsPage, settingsError: null }),
    setCustomizeTab: (customizeTab) => set({ customizeTab }),
    setMode: (mode) => set({ mode, openDropdown: null }),

    setPermission: (permission) => {
      set((prev) => ({
        permission,
        openDropdown: null,
        settings: {
          ...prev.settings,
          confirmationMode: permission === 'Default',
        },
      }));
      persistSnapshot(get());
    },

    setAgent: (agent) => set({ agent, openDropdown: null }),

    cycleBranch: () => {
      const current = get().branch;
      if (!current) {
        set({ branch: BRANCH_CYCLE[0] });
        return;
      }
      const idx = BRANCH_CYCLE.indexOf(current as (typeof BRANCH_CYCLE)[number]);
      const next = BRANCH_CYCLE[(idx + 1) % BRANCH_CYCLE.length];
      set((prev) => ({
        branch: next,
        settings: { ...prev.settings, selectedBranch: next },
      }));
    },

    clearBranch: () => set({ branch: null }),
    restoreBranch: () => set({ branch: BRANCH_CYCLE[0] }),

    setRepoAndBranch: (repo, branch) => {
      set((prev) => ({
        branch,
        settings: {
          ...prev.settings,
          selectedRepo: repo,
          selectedBranch: branch,
        },
      }));
      persistSnapshot(get());
    },

    addContextChip: (chip) => {
      const check = evaluateContextChip(chip);
      if (!check.allowed) {
        get().showToast(check.reason ?? 'Blocked by rule: secrets never enter shared context');
        set({ openDropdown: null });
        return;
      }
      set((prev) => ({
        contextChips: prev.contextChips.includes(chip)
          ? prev.contextChips
          : [...prev.contextChips, chip],
        openDropdown: null,
      }));
    },

    removeContextChip: (chip) => {
      set((prev) => ({
        contextChips: prev.contextChips.filter((c) => c !== chip),
      }));
    },

    setDraft: (draft) => set({ draft }),
    setOpenDropdown: (openDropdown) => set({ openDropdown }),

    setFilterOpen: (filterOpen) =>
      set((prev) => ({
        filterOpen,
        filterQuery: filterOpen ? prev.filterQuery : '',
      })),

    setFilterQuery: (filterQuery) => set({ filterQuery }),
    setRepoFilter: (repoFilter) => set({ repoFilter }),
    setStatusFilter: (statusFilter) => set({ statusFilter }),
    setWorkspaceOpen: (workspaceOpen) => set({ workspaceOpen }),

    openWorkspace: () => {
      const state = get();
      if (state.activeConversationId) {
        set({ view: 'workspace', workspaceOpen: true, mobileDrawerOpen: false });
        return;
      }
      if (state.conversations.length > 0) {
        set({
          view: 'workspace',
          activeConversationId: state.conversations[0].id,
          workspaceOpen: true,
          mobileDrawerOpen: false,
        });
        return;
      }
      const wsConvId = `conv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const repo = state.settings.selectedRepo || 'owner/repo';
      const br = state.branch || state.settings.selectedBranch || 'main';
      set({
        view: 'workspace',
        workspaceOpen: true,
        mobileDrawerOpen: false,
        activeConversationId: wsConvId,
        conversations: [
          {
            id: wsConvId,
            title: `Workspace · ${repo}`,
            repository: repo,
            branch: br,
            llmProfileId: state.settings.activeLlmProfileId,
            status: 'complete',
            updatedAt: Date.now(),
            wsState: state.backendStatus.healthy ? 'open' : 'disconnected',
            turns: [],
          },
        ],
      });
    },

    setCommandPaletteOpen: (commandPaletteOpen) =>
      set({ commandPaletteOpen, openDropdown: null }),

    setMobileDrawerOpen: (mobileDrawerOpen) => set({ mobileDrawerOpen }),

    showToast: (text) => {
      const safeText = redactText(text);
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      set((prev) => ({
        toasts: [...prev.toasts, { id, text: safeText }],
      }));
      setTimeout(() => {
        get().dismissToast(id);
      }, 3200);
    },

    dismissToast: (id) => {
      set((prev) => ({
        toasts: prev.toasts.filter((t) => t.id !== id),
      }));
    },

    startNewChat: () => {
      set({
        view: 'home',
        mode: 'code',
        activeConversationId: null,
        workspaceOpen: false,
        openDropdown: null,
        mobileDrawerOpen: false,
      });
    },

    selectConversation: (id) => {
      set({
        view: 'run',
        activeConversationId: id,
        openDropdown: null,
        mobileDrawerOpen: false,
      });
    },

    renameConversation: (id, title) => {
      const trimmed = title.trim();
      if (!trimmed) return;
      set((prev) => ({
        conversations: prev.conversations.map((c) =>
          c.id === id ? { ...c, title: trimmed, updatedAt: Date.now() } : c,
        ),
      }));
      persistSnapshot(get());
    },

    deleteConversation: (id) => {
      const target = get().conversations.find((c) => c.id === id);
      if (target?.backendConversationId) {
        void openHandsClient.deleteConversation(target.backendConversationId);
      }
      set((prev) => {
        const remaining = prev.conversations.filter((c) => c.id !== id);
        const deletingActive = prev.activeConversationId === id;
        return {
          conversations: remaining,
          activeConversationId: deletingActive ? null : prev.activeConversationId,
          view: deletingActive ? 'home' : prev.view,
        };
      });
      persistSnapshot(get());
      get().showToast('Conversation deleted');
    },

    clearConversations: () => {
      set({
        conversations: [],
        activeConversationId: null,
        view: 'home',
        busy: false,
        workingAgents: new Set<AgentName>(),
        gateResolver: null,
      });
      persistSnapshot(get());
      get().showToast('Conversations cleared');
    },

    pauseActiveRun: async () => {
      const active = get().conversations.find((c) => c.id === get().activeConversationId);
      if (!active) return;
      if (active.backendConversationId) {
        await openHandsClient.pauseConversation(active.backendConversationId);
      }
      set((prev) => ({
        conversations: prev.conversations.map((c) =>
          c.id === active.id ? { ...c, status: 'paused' } : c,
        ),
      }));
      get().showToast('Conversation paused');
    },

    resumeActiveRun: async () => {
      const active = get().conversations.find((c) => c.id === get().activeConversationId);
      if (!active) return;
      if (active.backendConversationId) {
        await openHandsClient.resumeConversation(active.backendConversationId);
      }
      set((prev) => ({
        conversations: prev.conversations.map((c) =>
          c.id === active.id ? { ...c, status: 'running' } : c,
        ),
      }));
      get().showToast('Conversation resumed');
    },

    stopActiveRun: async () => {
      const resolver = get().gateResolver;
      if (resolver) {
        resolver('deny');
      }
      const active = get().conversations.find((c) => c.id === get().activeConversationId);
      if (active?.backendConversationId) {
        await openHandsClient.stopConversation(active.backendConversationId);
      }
      set((prev) => ({
        busy: false,
        workingAgents: new Set<AgentName>(),
        gateResolver: null,
        conversations: prev.conversations.map((c) =>
          c.id === active?.id ? { ...c, status: 'blocked' } : c,
        ),
      }));
      get().showToast('Run stopped');
    },

    retryLastTurn: async () => {
      const active = get().conversations.find((c) => c.id === get().activeConversationId);
      const lastTurn = active?.turns[active.turns.length - 1];
      if (!lastTurn) return;
      await executeRun(lastTurn.user);
    },

    condenseActiveConversation: async () => {
      const active = get().conversations.find((c) => c.id === get().activeConversationId);
      if (!active) {
        get().showToast('Open a conversation to condense history');
        return;
      }
      if (active.backendConversationId) {
        await openHandsClient.condenseConversation(active.backendConversationId);
      }
      const lastTurn = active.turns[active.turns.length - 1];
      if (lastTurn) {
        set((prev) => ({
          conversations: updateTurnInConversations(
            prev.conversations,
            active.id,
            lastTurn.id,
            (turn) => ({
              ...turn,
              events: [
                ...turn.events,
                {
                  id: `evt-condense-${Date.now()}`,
                  ts: Date.now(),
                  kind: 'system',
                  actionType: 'condense',
                  title: 'LLMSummarizingCondenser',
                  content: 'Condensed older conversation turns into a compact context summary.',
                },
              ],
            }),
          ),
        }));
      }
      get().showToast('Conversation history condensed');
    },

    switchProfileMidRun: async (profileId: string) => {
      const profile = get().settings.llmProfiles.find((p) => p.id === profileId);
      if (!profile) return;
      set((prev) => ({
        settings: { ...prev.settings, activeLlmProfileId: profileId },
      }));
      const active = get().conversations.find((c) => c.id === get().activeConversationId);
      if (active?.backendConversationId) {
        await openHandsClient.switchConversationProfile(
          active.backendConversationId,
          {
            profile_id: profileId,
            llm_model: profile.advanced ? profile.customModel : profile.model,
            llm_base_url: profile.baseUrl || undefined,
          },
          profileId,
        );
      }
      persistSnapshot(get());
      get().showToast(`Switched LLM profile to "${profile.name}"`);
    },

    exportConversationJson: (id: string) => {
      const conv = get().conversations.find((c) => c.id === id);
      if (!conv) return '{}';
      return redactText(JSON.stringify(conv, null, 2));
    },

    submitDraft: async (overridePrompt) => {
      const state = get();
      const text = (overridePrompt ?? state.draft).trim();
      if (!text) {
        state.showToast('Describe what to build first');
        return;
      }

      // OpenHands CLI slash commands
      if (text.startsWith('/')) {
        const [cmd, ...rest] = text.slice(1).split(/\s+/);
        const arg = rest.join(' ').trim();
        switch (cmd.toLowerCase()) {
          case 'settings':
            set({ view: 'settings', draft: '' });
            return;
          case 'mcp':
            set({ view: 'custom', customizeTab: 'mcp', draft: '' });
            return;
          case 'new':
            state.startNewChat();
            set({ draft: '' });
            return;
          case 'condense':
            set({ draft: '' });
            await state.condenseActiveConversation();
            return;
          case 'help':
            set({ draft: '' });
            state.showToast('Slash commands: /settings, /mcp, /new, /condense, /help');
            return;
          case 'model':
            if (arg) {
              const found = state.settings.llmProfiles.find(
                (p) => p.name.toLowerCase() === arg.toLowerCase(),
              );
              if (found) {
                set({ draft: '' });
                await state.switchProfileMidRun(found.id);
                return;
              }
            }
            break;
          default:
            break;
        }
      }

      if (state.mode === 'automate' && state.view === 'home') {
        const cleanName = text.length > 42 ? `${text.slice(0, 42).trim()}...` : text;
        state.addAutomation({
          name: cleanName,
          schedule: 'Daily · 09:00',
          prompt: text,
          enabled: true,
        });
        set({ draft: '', openDropdown: null });
        state.showToast(`Automation "${cleanName}" added`);
        return;
      }

      await executeRun(text);
    },

    resolveGate: (decision) => {
      const resolver = get().gateResolver;
      if (resolver) {
        set({ gateResolver: null });
        resolver(decision);
      }
    },

    addAutomation: (automation) => {
      const newItem: AutomationItem = {
        ...automation,
        id: `auto-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      };
      set((prev) => ({
        automations: [newItem, ...prev.automations],
      }));
      persistSnapshot(get());
    },

    toggleAutomation: (id) => {
      set((prev) => ({
        automations: prev.automations.map((item) =>
          item.id === id ? { ...item, enabled: !item.enabled } : item,
        ),
      }));
      persistSnapshot(get());
    },

    runAutomationNow: async (id) => {
      const item = get().automations.find((a) => a.id === id);
      if (!item) return;
      if (get().busy) {
        get().showToast('A run is already in progress');
        return;
      }
      set({ mode: 'code' });
      await executeRun(item.prompt);
    },

    toggleExtension: (groupName, id) => {
      set((prev) => ({
        extensions: prev.extensions.map((group) =>
          group.group !== groupName
            ? group
            : {
                ...group,
                items: group.items.map((item) =>
                  item.id === id ? { ...item, enabled: !item.enabled } : item,
                ),
              },
        ),
      }));
      persistSnapshot(get());
    },

    updateSettings: (patch) => {
      set((prev) => {
        const nextSettings = { ...prev.settings, ...patch };
        return {
          settings: nextSettings,
          settingsError: null,
          permission:
            patch.confirmationMode !== undefined
              ? patch.confirmationMode
                ? 'Default'
                : 'Auto-apply'
              : prev.permission,
          branch: patch.selectedBranch !== undefined ? patch.selectedBranch : prev.branch,
        };
      });
    },

    saveAllSettings: async () => {
      const state = get();
      const validation = validateOpenHandsSettings(state.settings);
      if (!validation.valid) {
        set({ settingsError: validation.errors[0] });
        return false;
      }

      set({ settingsSaving: true, settingsError: null });
      const activeProfile =
        state.settings.llmProfiles.find((p) => p.id === state.settings.activeLlmProfileId) ??
        state.settings.llmProfiles[0];

      // Persist locally first, then validate/sync against backend when online
      persistSnapshot(get());

      if (state.backendStatus.healthy) {
        const effectiveModel = activeProfile.advanced
          ? activeProfile.customModel
          : activeProfile.model;

        const res = await openHandsClient.saveSettings(
          {
            llm_model: effectiveModel,
            llm_base_url: activeProfile.baseUrl || undefined,
            agent: state.settings.defaultAgent,
            agent_kind: state.settings.acpAgentProfile || 'openhands',
            max_iterations: state.settings.maxIterations,
            enable_browsing: state.settings.enableBrowsing,
            confirmation_mode: state.settings.confirmationMode,
            confirmation_policy: state.settings.confirmationMode ? 'ConfirmRisky' : 'NeverConfirm',
            security_analyzer: state.settings.securityAnalyzer,
            enable_default_condenser: state.settings.condenserEnabled,
            condenser: {
              enabled: state.settings.condenserEnabled,
              max_size: state.settings.condenserMaxSize,
            },
            model_router: state.settings.modelRouter,
            critic_enabled: state.settings.criticEnabled,
            critic_threshold: state.settings.criticThreshold,
            runtime: state.settings.runtime,
            runtime_image: state.settings.runtimeImage,
            sandbox_timeout: state.settings.sandboxTimeout,
            remote_runtime_resource_factor: state.settings.remoteRuntimeResourceFactor,
            language: state.settings.language,
            enable_sound_notifications: state.settings.soundNotifications,
            user_consents_to_analytics: state.settings.analyticsOptIn,
            git_user_name: state.settings.gitUserName,
            git_user_email: state.settings.gitUserEmail,
          },
          activeProfile.id,
        );

        if (!res.ok) {
          set({
            settingsSaving: false,
            settingsError: redactText(res.error || 'Backend validation failed'),
          });
          return false;
        }
      }

      set({ settingsSaving: false, settingsSavedAt: Date.now() });
      get().showToast('Settings saved');
      return true;
    },

    resetSettingsToDefaults: () => {
      set({
        settings: DEFAULT_OPENHANDS_SETTINGS,
        permission: 'Default',
        branch: DEFAULT_OPENHANDS_SETTINGS.selectedBranch,
        settingsError: null,
      });
      persistSnapshot(get());
      get().showToast('Settings reset to defaults');
    },

    exportSettingsJson: () => {
      const stripped = stripSecretsForExport(get().settings);
      return JSON.stringify(stripped, null, 2);
    },

    importSettingsJson: (raw) => {
      try {
        const parsed = JSON.parse(raw) as Partial<OpenHandsAppSettings>;
        const merged: OpenHandsAppSettings = {
          ...DEFAULT_OPENHANDS_SETTINGS,
          ...parsed,
          llmProfiles:
            Array.isArray(parsed.llmProfiles) && parsed.llmProfiles.length > 0
              ? parsed.llmProfiles.map((p) => ({ ...p, keyMasked: '' }))
              : DEFAULT_OPENHANDS_SETTINGS.llmProfiles,
        };
        const check = validateOpenHandsSettings(merged);
        if (!check.valid) {
          return { ok: false, error: check.errors[0] };
        }
        set({ settings: merged, settingsError: null });
        persistSnapshot(get());
        get().showToast('Settings imported (secrets excluded)');
        return { ok: true };
      } catch {
        return { ok: false, error: 'Invalid JSON file' };
      }
    },

    createLlmProfile: (name) => {
      const id = `profile-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
      const newProfile: LlmProfile = {
        id,
        name: name.trim() || 'New LLM Profile',
        provider: 'openhands',
        model: FALLBACK_SUPPORTED_MODELS[0],
        customModel: '',
        baseUrl: '',
        advanced: false,
        keyMasked: '',
        validated: 'untested',
      };
      set((prev) => ({
        settings: {
          ...prev.settings,
          llmProfiles: [...prev.settings.llmProfiles, newProfile],
          activeLlmProfileId: id,
        },
      }));
      persistSnapshot(get());
      return id;
    },

    updateLlmProfile: (id, patch) => {
      set((prev) => ({
        settings: {
          ...prev.settings,
          llmProfiles: prev.settings.llmProfiles.map((p) =>
            p.id === id ? { ...p, ...patch } : p,
          ),
        },
      }));
    },

    renameLlmProfile: (id, name) => {
      const clean = name.trim();
      if (!clean) return;
      get().updateLlmProfile(id, { name: clean });
      persistSnapshot(get());
    },

    deleteLlmProfile: (id) => {
      const profiles = get().settings.llmProfiles;
      if (profiles.length <= 1) {
        get().showToast('At least one LLM profile must remain');
        return;
      }
      const nextProfiles = profiles.filter((p) => p.id !== id);
      const fallbackId = nextProfiles[0].id;
      void secretsClient.setLlmKey(id, '');
      set((prev) => ({
        settings: {
          ...prev.settings,
          llmProfiles: nextProfiles,
          defaultLlmProfileId:
            prev.settings.defaultLlmProfileId === id
              ? fallbackId
              : prev.settings.defaultLlmProfileId,
          activeLlmProfileId:
            prev.settings.activeLlmProfileId === id
              ? fallbackId
              : prev.settings.activeLlmProfileId,
        },
      }));
      persistSnapshot(get());
    },

    setDefaultLlmProfile: (id) => {
      set((prev) => ({
        settings: { ...prev.settings, defaultLlmProfileId: id, activeLlmProfileId: id },
      }));
      persistSnapshot(get());
    },

    setActiveLlmProfile: (id) => {
      set((prev) => ({
        settings: { ...prev.settings, activeLlmProfileId: id },
      }));
      persistSnapshot(get());
    },

    saveLlmProfileKey: async (profileId, apiKey) => {
      const masked = await secretsClient.setLlmKey(profileId, apiKey.trim());
      get().updateLlmProfile(profileId, {
        keyMasked: masked,
        validated: apiKey.trim() ? 'valid' : 'untested',
      });
      await get().refreshVaultSummary();
      persistSnapshot(get());
      get().showToast(apiKey.trim() ? 'LLM key saved in encrypted vault' : 'LLM key cleared');
    },

    saveIntegrationToken: async (provider, token) => {
      const masked = await secretsClient.setIntegrationToken(provider, token.trim());
      set((prev) => ({
        settings: {
          ...prev.settings,
          integrations: {
            ...prev.settings.integrations,
            [provider]: {
              ...prev.settings.integrations[provider],
              maskedToken: masked,
              connected: Boolean(masked),
              statusMessage: masked ? 'Token saved in vault' : 'Not connected',
            },
          },
        },
      }));
      await get().refreshVaultSummary();
      persistSnapshot(get());
    },

    testIntegrationConnection: async (provider) => {
      const res = await secretsClient.testIntegration(provider);
      set((prev) => ({
        settings: {
          ...prev.settings,
          integrations: {
            ...prev.settings.integrations,
            [provider]: {
              ...prev.settings.integrations[provider],
              connected: res.ok,
              account: res.account,
              statusMessage: res.ok
                ? `Connected${res.account ? ` as ${res.account}` : ''}`
                : res.error || 'Connection failed',
            },
          },
        },
      }));
      get().showToast(
        res.ok
          ? `${provider} connection verified`
          : redactText(res.error || `${provider} connection failed`),
      );
    },

    setCustomSecret: async (name, value) => {
      await secretsClient.setCustomSecret(name, value);
      await get().refreshVaultSummary();
      get().showToast(`Secret "${name}" stored (value hidden)`);
    },

    deleteCustomSecret: async (name) => {
      await secretsClient.deleteCustomSecret(name);
      await get().refreshVaultSummary();
      get().showToast(`Secret "${name}" deleted`);
    },

    setSearchApiKey: async (value) => {
      await secretsClient.setExtraSecret('searchApiKey', value.trim());
      await get().refreshVaultSummary();
      get().showToast(value.trim() ? 'Search API key saved' : 'Search API key cleared');
    },

    setCriticApiKey: async (value) => {
      await secretsClient.setExtraSecret('criticApiKey', value.trim());
      await get().refreshVaultSummary();
      get().showToast(value.trim() ? 'Critic fallback key saved' : 'Critic fallback key cleared');
    },

    setRemoteBackendKey: async (value) => {
      await secretsClient.setRemoteKey(value.trim());
      await get().refreshVaultSummary();
      get().showToast(value.trim() ? 'Remote backend key saved in vault' : 'Remote backend key cleared');
    },

    setDaytonaApiKey: async (value) => {
      await secretsClient.setExtraSecret('daytonaApiKey', value.trim());
      await get().refreshVaultSummary();
      get().showToast(value.trim() ? 'Daytona API key saved in encrypted vault' : 'Daytona API key cleared');
    },

    testDaytonaConnection: async () => {
      const settings = get().settings;
      if (typeof window !== 'undefined' && window.forgeXBridge?.daytona) {
        const res = await window.forgeXBridge.daytona.test({
          apiUrl: settings.daytonaApiUrl,
          target: settings.daytonaTarget,
        });
        get().showToast(
          res.ok
            ? `Daytona verified (${res.keyName || 'API key active'})`
            : redactText(res.error || 'Daytona connection failed'),
        );
        return res;
      }
      const hasKey = Boolean(get().vaultSummary.extraMasks.daytonaApiKey);
      const msg = hasKey
        ? 'Daytona key stored (run inside Electron or `npm run daytona:run` to connect live)'
        : 'Save a Daytona API key first';
      get().showToast(msg);
      return { ok: hasKey, error: hasKey ? undefined : msg };
    },

    initBackendListeners: () => {
      if (typeof window === 'undefined' || !window.forgeXBridge?.backend) {
        return () => {};
      }
      const unsubBackend = window.forgeXBridge.backend.onEvent((raw: unknown) => {
        const evt = raw as { type?: string; payload?: unknown; status?: BackendStatusState };
        if (evt.status) {
          set({ backendStatus: evt.status });
        }
        if (evt.type === 'log' && evt.payload) {
          set((prev) => ({
            backendLogs: [...prev.backendLogs.slice(-299), evt.payload as BackendLogEntry],
          }));
        }
      });

      const unsubWs = window.forgeXBridge.api?.onWsEvent((raw: unknown) => {
        const msg = raw as {
          conversationId: string;
          state: Conversation['wsState'] | 'event';
          event?: Record<string, unknown>;
        };
        if (msg.state !== 'event') {
          set((prev) => ({
            conversations: prev.conversations.map((c) =>
              c.backendConversationId === msg.conversationId
                ? { ...c, wsState: msg.state as Conversation['wsState'] }
                : c,
            ),
          }));
        }
      });

      return () => {
        unsubBackend();
        unsubWs?.();
      };
    },

    refreshBackendStatus: async () => {
      if (typeof window !== 'undefined' && window.forgeXBridge?.backend) {
        const [status, logs] = await Promise.all([
          window.forgeXBridge.backend.getStatus() as Promise<BackendStatusState>,
          window.forgeXBridge.backend.getLogs() as Promise<BackendLogEntry[]>,
        ]);
        set({ backendStatus: status, backendLogs: logs });
      }
    },

    startBackend: async (override) => {
      const cfg = {
        mode: override?.mode ?? get().backendStatus.mode,
        port: override?.port ?? get().backendStatus.port,
        remoteUrl: override?.remoteUrl ?? get().backendStatus.remoteUrl,
        daytonaApiUrl: override?.daytonaApiUrl ?? get().settings.daytonaApiUrl,
        daytonaTarget: override?.daytonaTarget ?? get().settings.daytonaTarget,
        projectsDir: override?.projectsDir ?? get().backendStatus.projectsDir,
        activeProfileId: get().settings.activeLlmProfileId,
      };
      if (typeof window !== 'undefined' && window.forgeXBridge?.backend) {
        const status = (await window.forgeXBridge.backend.start(cfg)) as BackendStatusState;
        set({ backendStatus: status });
        if (status.healthy) {
          await get().fetchBackendCapabilities();
        }
      } else {
        get().showToast('Backend process manager runs inside Electron desktop mode');
      }
    },

    stopBackend: async () => {
      if (typeof window !== 'undefined' && window.forgeXBridge?.backend) {
        const status = (await window.forgeXBridge.backend.stop()) as BackendStatusState;
        set({ backendStatus: status });
      }
    },

    restartBackend: async () => {
      const cfg = {
        mode: get().backendStatus.mode,
        port: get().backendStatus.port,
        remoteUrl: get().backendStatus.remoteUrl,
        projectsDir: get().backendStatus.projectsDir,
        activeProfileId: get().settings.activeLlmProfileId,
      };
      if (typeof window !== 'undefined' && window.forgeXBridge?.backend) {
        const status = (await window.forgeXBridge.backend.restart(cfg)) as BackendStatusState;
        set({ backendStatus: status });
      }
    },

    checkBackendHealth: async () => {
      if (typeof window !== 'undefined' && window.forgeXBridge?.backend) {
        await window.forgeXBridge.backend.checkHealth();
        await get().refreshBackendStatus();
        if (get().backendStatus.healthy) {
          await get().fetchBackendCapabilities();
        }
      } else {
        const res = await openHandsClient.getHealth();
        get().showToast(res.ok ? 'Backend healthy' : res.error || 'Backend unreachable');
      }
    },

    updateBackendConfig: async (config) => {
      set((prev) => ({
        backendStatus: {
          ...prev.backendStatus,
          ...config,
          isRemote: (config.mode ?? prev.backendStatus.mode) === 'remote',
        },
      }));
      if (typeof window !== 'undefined' && window.forgeXBridge?.backend) {
        const status = (await window.forgeXBridge.backend.updateConfig(config)) as BackendStatusState;
        set({ backendStatus: status });
      }
    },

    fetchBackendCapabilities: async () => {
      const [modelsRes, agentsRes] = await Promise.all([
        openHandsClient.getSupportedModels(),
        openHandsClient.getSupportedAgents(),
      ]);
      if (modelsRes.ok && Array.isArray(modelsRes.data?.models) && modelsRes.data.models.length > 0) {
        set({ supportedModels: modelsRes.data.models });
      }
      if (agentsRes.ok && Array.isArray(agentsRes.data?.agents) && agentsRes.data.agents.length > 0) {
        set({
          supportedAgents: agentsRes.data.agents,
          acpAgents: agentsRes.data.acp_agents ?? get().acpAgents,
        });
      }
    },

    addMcpServer: (server) => {
      const check = validateMcpServer(server);
      if (!check.valid) {
        return { ok: false, error: check.errors[0] };
      }
      const newItem: McpServerItem = {
        ...server,
        id: `mcp-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        status: server.enabled ? 'connected' : 'disabled',
        tools: [],
      };
      set((prev) => ({
        mcpServers: [...prev.mcpServers, newItem],
      }));
      persistSnapshot(get());
      get().showToast(`MCP server "${newItem.name}" added`);
      return { ok: true };
    },

    updateMcpServer: (id, patch) => {
      set((prev) => ({
        mcpServers: prev.mcpServers.map((s) => (s.id === id ? { ...s, ...patch } : s)),
      }));
      persistSnapshot(get());
    },

    deleteMcpServer: (id) => {
      set((prev) => ({
        mcpServers: prev.mcpServers.filter((s) => s.id !== id),
      }));
      persistSnapshot(get());
      get().showToast('MCP server deleted');
    },

    toggleMcpServer: (id) => {
      set((prev) => ({
        mcpServers: prev.mcpServers.map((s) =>
          s.id === id
            ? { ...s, enabled: !s.enabled, status: !s.enabled ? 'connected' : 'disabled' }
            : s,
        ),
      }));
      persistSnapshot(get());
    },

    testMcpServer: async (id) => {
      const server = get().mcpServers.find((s) => s.id === id);
      if (!server) return;
      const res = await openHandsClient.testMcpServer({
        id: server.id,
        name: server.name,
        transport: server.transport,
        command: server.command,
        args: server.args ? server.args.split(/\s+/).filter(Boolean) : undefined,
        url: server.url,
        enabled: server.enabled,
      });

      if (res.ok && res.data?.ok) {
        get().updateMcpServer(id, {
          status: 'connected',
          tools: res.data.tools ?? server.tools,
        });
        get().showToast(`MCP "${server.name}" connected`);
      } else if (!get().backendStatus.healthy) {
        // Offline local validation fallback
        const valid = validateMcpServer(server).valid;
        get().updateMcpServer(id, {
          status: valid ? 'connected' : 'error',
          tools: server.tools.length > 0 ? server.tools : ['ping', 'list_tools'],
        });
        get().showToast(
          valid
            ? `MCP "${server.name}" config verified (offline mode)`
            : 'Invalid MCP configuration',
        );
      } else {
        get().updateMcpServer(id, { status: 'error' });
        get().showToast(res.error || `MCP "${server.name}" test failed`);
      }
    },

    addOrUpdateSkill: (skill) => {
      set((prev) => {
        if (skill.id) {
          return {
            skills: prev.skills.map((s) => (s.id === skill.id ? { ...s, ...skill, id: s.id } : s)),
          };
        }
        const created: SkillItem = {
          ...skill,
          id: `skill-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        };
        return { skills: [...prev.skills, created] };
      });
      persistSnapshot(get());
      get().showToast(`Skill "${skill.name}" saved`);
    },

    toggleSkill: (id) => {
      set((prev) => ({
        skills: prev.skills.map((s) => (s.id === id ? { ...s, enabled: !s.enabled } : s)),
      }));
      persistSnapshot(get());
    },

    deleteSkill: (id) => {
      set((prev) => ({
        skills: prev.skills.filter((s) => s.id !== id),
      }));
      persistSnapshot(get());
      get().showToast('Skill deleted');
    },

    installPluginItem: (id) => {
      set((prev) => ({
        pluginsMarketplace: prev.pluginsMarketplace.map((p) =>
          p.id === id ? { ...p, installed: true, enabled: true } : p,
        ),
      }));
      persistSnapshot(get());
      get().showToast('Plugin installed & enabled');
    },

    togglePluginItem: (id) => {
      set((prev) => ({
        pluginsMarketplace: prev.pluginsMarketplace.map((p) =>
          p.id === id ? { ...p, enabled: !p.enabled } : p,
        ),
      }));
      persistSnapshot(get());
    },
  };
});
