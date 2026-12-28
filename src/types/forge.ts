export type ThemeMode = 'dark' | 'light';

export type ViewMode = 'home' | 'run' | 'workspace' | 'custom' | 'settings' | 'backend';
export type ComposerMode = 'code' | 'automate';
export type PermissionMode = 'Default' | 'Auto-apply' | 'Read-only';
export type AgentName = 'Planner' | 'Coder' | 'Tester' | 'Security' | 'Docs';
export type AgentSelection = 'Auto' | AgentName;

export type StepStatus = 'waiting' | 'working' | 'done' | 'skipped' | 'blocked';
export type RunStatus = 'running' | 'paused' | 'complete' | 'blocked';

export type DropdownId = 'context' | 'permission' | 'agent' | 'plugins' | 'llm' | null;

export type SettingsPageId =
  | 'llm'
  | 'agent'
  | 'condenser'
  | 'security'
  | 'secrets'
  | 'integrations'
  | 'runtime'
  | 'application'
  | 'api-keys'
  | 'advanced';

export type CustomizeTabId = 'mcp' | 'skills' | 'plugins';

export type BackendLaunchMode =
  | 'auto'
  | 'docker-canvas'
  | 'npm-canvas'
  | 'docker-server'
  | 'daytona'
  | 'remote';

export interface BackendLogEntry {
  ts: number;
  stream: 'stdout' | 'stderr' | 'system' | 'error';
  line: string;
}

export interface BackendStatusState {
  mode: BackendLaunchMode;
  resolvedDriver: string | null;
  status: 'stopped' | 'starting' | 'running' | 'error';
  port: number;
  remoteUrl: string;
  projectsDir: string;
  imageOrVersion: string;
  serverVersion: string | null;
  healthy: boolean;
  ready: boolean;
  lastError: string | null;
  dockerAvailable: boolean | null;
  dockerDaemonRunning: boolean | null;
  isRemote: boolean;
  baseUrl: string;
  daytonaSandboxId?: string | null;
  daytonaPreviewUrl?: string | null;
}

export type SecurityRiskLevel = 'LOW' | 'MEDIUM' | 'HIGH';

export interface OpenHandsStreamEvent {
  id: string;
  ts: number;
  kind: 'thought' | 'action' | 'observation' | 'diff' | 'terminal' | 'browser' | 'plan' | 'system';
  actionType?: 'shell' | 'file_edit' | 'browse' | 'mcp' | 'condense';
  title: string;
  content: string;
  risk?: SecurityRiskLevel;
  agent?: AgentName;
}

export interface RunStep {
  id: string;
  agent: AgentName;
  label: string;
  status: StepStatus;
}

export interface PermissionGateState {
  agent: AgentName;
  targetPath: string;
  prompt: string;
  risk?: SecurityRiskLevel;
  commandPreview?: string;
  resolved?: 'allow' | 'deny';
}

export interface TokenUsageCounters {
  promptTokens: number;
  completionTokens: number;
  costUsd: number;
}

export interface ConversationTurn {
  id: string;
  user: string;
  contextChips: string[];
  permission: PermissionMode;
  agentSelection: AgentSelection;
  llmProfileName?: string;
  steps: RunStep[];
  events: OpenHandsStreamEvent[];
  status: RunStatus;
  gate: PermissionGateState | null;
  summary: string | null;
  tokens: TokenUsageCounters;
}

export interface Conversation {
  id: string;
  backendConversationId?: string;
  title: string;
  repository?: string;
  branch?: string;
  llmProfileId?: string;
  status: RunStatus;
  updatedAt: number;
  wsState?: 'disconnected' | 'connecting' | 'open' | 'reconnecting' | 'closed' | 'error';
  turns: ConversationTurn[];
}

export interface AutomationItem {
  id: string;
  name: string;
  schedule: string;
  prompt: string;
  enabled: boolean;
}

export type ExtensionGroupName = 'MCP servers' | 'Skills' | 'Hooks' | 'Rules';

export interface ExtensionItem {
  id: string;
  name: string;
  description: string;
  enabled: boolean;
}

export interface ExtensionGroup {
  group: ExtensionGroupName;
  items: ExtensionItem[];
}

export interface LlmProfile {
  id: string;
  name: string;
  provider: string;
  model: string;
  customModel: string;
  baseUrl: string;
  advanced: boolean;
  keyMasked: string;
  validated?: 'untested' | 'valid' | 'invalid';
}

export type RuntimeProvider =
  | 'docker'
  | 'local'
  | 'remote'
  | 'e2b'
  | 'modal'
  | 'daytona'
  | 'runloop';

export type IntegrationProviderId =
  | 'github'
  | 'gitlab'
  | 'bitbucket'
  | 'slack'
  | 'linear'
  | 'jira';

export interface IntegrationState {
  provider: IntegrationProviderId;
  label: string;
  requiredScopes: string;
  connected: boolean;
  account?: string;
  maskedToken: string;
  statusMessage?: string;
  repos: string[];
  branchesByRepo: Record<string, string[]>;
}

export interface McpServerItem {
  id: string;
  name: string;
  transport: 'stdio' | 'sse' | 'http';
  command?: string;
  args?: string;
  url?: string;
  enabled: boolean;
  status: 'unknown' | 'connected' | 'error' | 'disabled';
  tools: string[];
}

export interface SkillItem {
  id: string;
  name: string;
  scope: 'public' | 'repository' | 'user';
  path: string;
  triggers: string;
  content: string;
  enabled: boolean;
}

export interface PluginMarketplaceItem {
  id: string;
  name: string;
  kind: 'plugin' | 'app';
  version: string;
  description: string;
  installed: boolean;
  enabled: boolean;
}

export interface OpenHandsAppSettings {
  // LLM & Model Router
  llmProfiles: LlmProfile[];
  defaultLlmProfileId: string;
  activeLlmProfileId: string;
  modelRouter: 'none' | 'openhands-router-pro' | 'openhands-router-flash' | 'custom';
  modelRouterCustomConfig: string;

  // Agent
  defaultAgent: string;
  acpAgentProfile: string;
  maxIterations: number;
  enableBrowsing: boolean;

  // Condenser
  condenserEnabled: boolean;
  condenserMaxSize: number;

  // Verification & Security
  confirmationMode: boolean;
  securityAnalyzer: 'llm' | 'none';
  criticEnabled: boolean;
  criticThreshold: number;

  // Integrations
  selectedRepo: string;
  selectedBranch: string;
  integrations: Record<IntegrationProviderId, IntegrationState>;

  // Runtime & Sandbox
  runtime: RuntimeProvider;
  runtimeImage: string;
  workspaceMount: string;
  sandboxTimeout: number;
  extraSandboxEnv: string;
  remoteRuntimeResourceFactor: number;
  daytonaApiUrl: string;
  daytonaTarget: string;

  // Application
  language: string;
  soundNotifications: boolean;
  analyticsOptIn: boolean;
  gitUserName: string;
  gitUserEmail: string;
}

export interface SecretVaultSummary {
  keychainBacked: boolean;
  llmMasks: Record<string, string>;
  remoteApiKeyMask: string;
  integrationMasks: Record<string, string>;
  extraMasks: Record<string, string>;
  customSecrets: { name: string; updatedAt: number }[];
}

export interface ToastMessage {
  id: string;
  text: string;
}

export interface RecommendedAutomation {
  id: string;
  title: string;
  description: string;
  starterPrompt: string;
  icon: 'feature' | 'bug' | 'security' | 'docs' | 'workflow';
}

export type GateDecision = 'allow' | 'deny';
export type GateResolver = (decision: GateDecision) => void;

export interface PersistedForgeData {
  theme?: ThemeMode;
  conversations: Conversation[];
  automations: AutomationItem[];
  extensions: ExtensionGroup[];
  settings?: OpenHandsAppSettings;
  mcpServers?: McpServerItem[];
  skills?: SkillItem[];
  plugins?: PluginMarketplaceItem[];
}
