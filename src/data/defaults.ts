import type {
  AgentName,
  ExtensionGroup,
  IntegrationProviderId,
  IntegrationState,
  McpServerItem,
  OpenHandsAppSettings,
  PermissionMode,
  PluginMarketplaceItem,
  RecommendedAutomation,
  RuntimeProvider,
  SkillItem,
} from '../types/forge';

export const AGENTS: { name: AgentName; shade: string; defaultTask: string }[] = [
  { name: 'Planner', shade: '#8a8a8a', defaultTask: 'Map request to 0 context items' },
  { name: 'Coder', shade: '#a8a8a8', defaultTask: 'Edit files in src/' },
  { name: 'Tester', shade: '#6e6e6e', defaultTask: 'Write and run tests' },
  { name: 'Security', shade: '#c4c4c4', defaultTask: 'Scan changes against rules' },
  { name: 'Docs', shade: '#5a5a5a', defaultTask: 'Update documentation and README' },
];

export const AGENT_SHADE_MAP: Record<AgentName, string> = {
  Planner: '#8a8a8a',
  Coder: '#a8a8a8',
  Tester: '#6e6e6e',
  Security: '#c4c4c4',
  Docs: '#5a5a5a',
};

export const CONTEXT_OPTIONS: { value: string; description: string }[] = [
  { value: '@src/', description: 'Application source files' },
  { value: '@tests/', description: 'Test suite directory' },
  { value: '@package.json', description: 'Dependencies & scripts' },
  { value: '@.env', description: 'Environment secrets' },
];

export const PERMISSION_OPTIONS: { value: PermissionMode; description: string }[] = [
  { value: 'Default', description: 'Ask before write (Confirm on)' },
  { value: 'Auto-apply', description: 'Write directly (Confirm off)' },
  { value: 'Read-only', description: 'Block write & shell actions' },
];

export const BRANCH_CYCLE = ['main', 'dev', 'feature/auth'] as const;

export const CODE_PLACEHOLDERS = [
  'Refactor the orchestrator for readability',
  'Add rate limiting and unit tests to src/api',
  'Audit authentication middleware for security rules',
  'Update README and API notes for recent changes',
];

export const AUTOMATE_PLACEHOLDER =
  'Describe an automation to run on a schedule (e.g., Nightly security sweep)';

export const RECOMMENDED_AUTOMATIONS: RecommendedAutomation[] = [
  {
    id: 'rec-feature',
    title: 'Feature delivery',
    description: 'Plan, code, test and review a feature end to end.',
    starterPrompt:
      'Plan, implement in src/, and test a new feature with full security review.',
    icon: 'feature',
  },
  {
    id: 'rec-bug',
    title: 'Bug triage',
    description: 'Reproduce a failing test, find the cause and prepare a fix.',
    starterPrompt:
      'Reproduce the failing test case, diagnose the root cause, and implement a minimal fix.',
    icon: 'bug',
  },
  {
    id: 'rec-security',
    title: 'Security sweep',
    description: 'Scan changes against rules and keep secrets out of context.',
    starterPrompt:
      'Run a security sweep across src/ to verify policy rules and ensure no secrets are exposed.',
    icon: 'security',
  },
  {
    id: 'rec-docs',
    title: 'Docs sync',
    description: 'Update the README and API notes after each feature.',
    starterPrompt:
      'Sync the docs and README with the latest orchestrator API and permission modes.',
    icon: 'docs',
  },
  {
    id: 'rec-workflow',
    title: 'Custom workflow',
    description: 'Chain Planner, Coder and Tester on your shared project context.',
    starterPrompt:
      'Coordinate Planner, Coder, Tester, and Security on a multi-step refactor.',
    icon: 'workflow',
  },
];

export const DEFAULT_EXTENSIONS: ExtensionGroup[] = [
  {
    group: 'MCP servers',
    items: [
      {
        id: 'mcp-fs',
        name: 'Workspace FS',
        description: 'Read project tree and scoped file diffs inside the workspace.',
        enabled: true,
      },
      {
        id: 'mcp-git',
        name: 'Git Context',
        description: 'Inspect branch history, staged diffs, and commit metadata.',
        enabled: true,
      },
      {
        id: 'mcp-test',
        name: 'Test Runner',
        description: 'Execute targeted test suites and stream structured results.',
        enabled: false,
      },
    ],
  },
  {
    group: 'Skills',
    items: [
      {
        id: 'skill-tdd',
        name: 'Test-driven changes',
        description: 'Guide Coder and Tester to write failing specs before edits.',
        enabled: true,
      },
      {
        id: 'skill-docs',
        name: 'API docs sync',
        description: 'Keep README and reference docs aligned with public exports.',
        enabled: false,
      },
    ],
  },
  {
    group: 'Hooks',
    items: [
      {
        id: 'hook-prewrite',
        name: 'Pre-write gate',
        description: 'Enforce permission policy before Coder or Docs modifies files.',
        enabled: true,
      },
      {
        id: 'hook-posttest',
        name: 'Post-edit test check',
        description: 'Automatically trigger Tester after source edits complete.',
        enabled: true,
      },
    ],
  },
  {
    group: 'Rules',
    items: [
      {
        id: 'rule-secrets',
        name: 'Block .env secrets',
        description: 'Prevent .env files and credentials from entering shared context.',
        enabled: true,
      },
      {
        id: 'rule-monochrome',
        name: 'Strict diff scope',
        description: 'Restrict writes to explicit workspace directories.',
        enabled: true,
      },
    ],
  },
];

export const LLM_PROVIDERS = [
  { id: 'openhands', label: 'OpenHands' },
  { id: 'anthropic', label: 'Anthropic' },
  { id: 'openai', label: 'OpenAI' },
  { id: 'mistral', label: 'Mistral AI' },
  { id: 'google', label: 'Google Gemini' },
  { id: 'bedrock', label: 'AWS Bedrock' },
  { id: 'azure', label: 'Azure OpenAI' },
  { id: 'ollama', label: 'Ollama (Local)' },
  { id: 'custom', label: 'Custom / OpenAI-compatible' },
];

export const FALLBACK_SUPPORTED_MODELS: string[] = [
  'openhands/claude-sonnet-4-5-20250929',
  'openhands/claude-opus-4-1-20250805',
  'anthropic/claude-sonnet-4-5-20250929',
  'anthropic/claude-3-7-sonnet-20250219',
  'openai/gpt-4.1',
  'openai/o3',
  'mistral/devstral-small-2505',
  'gemini/gemini-2.5-pro',
  'ollama/qwen2.5-coder:32b',
];

export const AGENT_PROFILES = ['CodeActAgent', 'ReadOnlyAgent', 'BrowsingAgent'];

export const ACP_PROFILES = [
  { id: '', label: 'None (Built-in OpenHands Agent)' },
  { id: 'claude-code', label: 'ACP: Claude Code' },
  { id: 'codex', label: 'ACP: Codex CLI' },
  { id: 'gemini-cli', label: 'ACP: Gemini CLI' },
];

export const RUNTIME_PROVIDERS: {
  id: RuntimeProvider;
  label: string;
  description: string;
}[] = [
  { id: 'docker', label: 'Docker', description: 'Isolated local container runtime (recommended)' },
  { id: 'local', label: 'Local', description: 'Runs directly on host with NO isolation' },
  { id: 'remote', label: 'Remote', description: 'Connect to hosted remote sandbox infrastructure' },
  { id: 'e2b', label: 'E2B', description: 'Fast-booting E2B cloud sandboxes' },
  { id: 'modal', label: 'Modal', description: 'Serverless cloud sandboxes on Modal' },
  { id: 'daytona', label: 'Daytona', description: 'Elastic zero-trust Daytona workspaces' },
  { id: 'runloop', label: 'Runloop', description: 'Managed Runloop cloud devboxes' },
];

export const DEFAULT_INTEGRATIONS: Record<IntegrationProviderId, IntegrationState> = {
  github: {
    provider: 'github',
    label: 'GitHub',
    requiredScopes: 'repo, read:user, workflow (fine-grained: Contents R/W, Pull requests R/W)',
    connected: false,
    maskedToken: '',
    repos: ['owner/repo', 'sowmithran-balu/FORGEX'],
    branchesByRepo: {
      'owner/repo': ['main', 'dev', 'feature/auth'],
      'sowmithran-balu/FORGEX': ['main', 'dev', 'feat/openhands'],
    },
  },
  gitlab: {
    provider: 'gitlab',
    label: 'GitLab',
    requiredScopes: 'api, read_user, write_repository',
    connected: false,
    maskedToken: '',
    repos: [],
    branchesByRepo: {},
  },
  bitbucket: {
    provider: 'bitbucket',
    label: 'Bitbucket',
    requiredScopes: 'repository:write, pullrequest:write, account',
    connected: false,
    maskedToken: '',
    repos: [],
    branchesByRepo: {},
  },
  slack: {
    provider: 'slack',
    label: 'Slack',
    requiredScopes: 'chat:write, channels:read, app_mentions:read',
    connected: false,
    maskedToken: '',
    repos: [],
    branchesByRepo: {},
  },
  linear: {
    provider: 'linear',
    label: 'Linear',
    requiredScopes: 'read, write, issues:create',
    connected: false,
    maskedToken: '',
    repos: [],
    branchesByRepo: {},
  },
  jira: {
    provider: 'jira',
    label: 'Jira',
    requiredScopes: 'read:jira-work, write:jira-work',
    connected: false,
    maskedToken: '',
    repos: [],
    branchesByRepo: {},
  },
};

export const DEFAULT_OPENHANDS_SETTINGS: OpenHandsAppSettings = {
  llmProfiles: [
    {
      id: 'profile-default',
      name: 'Default Profile',
      provider: 'openhands',
      model: 'openhands/claude-sonnet-4-5-20250929',
      customModel: '',
      baseUrl: '',
      advanced: false,
      keyMasked: '',
      validated: 'untested',
    },
  ],
  defaultLlmProfileId: 'profile-default',
  activeLlmProfileId: 'profile-default',
  modelRouter: 'none',
  modelRouterCustomConfig: '',

  defaultAgent: 'CodeActAgent',
  acpAgentProfile: '',
  maxIterations: 100,
  enableBrowsing: true,

  condenserEnabled: true,
  condenserMaxSize: 80,

  confirmationMode: true,
  securityAnalyzer: 'llm',
  criticEnabled: false,
  criticThreshold: 0.7,

  selectedRepo: 'owner/repo',
  selectedBranch: 'main',
  integrations: DEFAULT_INTEGRATIONS,

  runtime: 'docker',
  runtimeImage: 'docker.all-hands.dev/all-hands-ai/runtime:1.7.0-nikolaik',
  workspaceMount: '~/projects:/projects',
  sandboxTimeout: 120,
  extraSandboxEnv: '',
  remoteRuntimeResourceFactor: 1,
  daytonaApiUrl: 'https://app.daytona.io/api',
  daytonaTarget: 'us',

  language: 'en',
  soundNotifications: false,
  analyticsOptIn: false,
  gitUserName: 'ForgeX Agent',
  gitUserEmail: 'agent@forgex.local',
};

export const DEFAULT_MCP_SERVERS: McpServerItem[] = [
  {
    id: 'mcp-srv-fs',
    name: 'workspace-fs',
    transport: 'stdio',
    command: 'npx',
    args: '-y @modelcontextprotocol/server-filesystem /projects',
    enabled: true,
    status: 'connected',
    tools: ['read_file', 'list_directory', 'search_files'],
  },
  {
    id: 'mcp-srv-fetch',
    name: 'docs-fetch',
    transport: 'http',
    url: 'http://127.0.0.1:8085/mcp',
    enabled: false,
    status: 'disabled',
    tools: ['fetch_url', 'query_docs'],
  },
];

export const DEFAULT_SKILLS: SkillItem[] = [
  {
    id: 'skill-repo-agents',
    name: 'repository-rules',
    scope: 'repository',
    path: '.agents/skills/repository-rules/SKILL.md',
    triggers: 'always',
    content: '# Repository Rules\n\nFollow TypeScript strict mode and run Vitest after edits.',
    enabled: true,
  },
  {
    id: 'skill-legacy-microagent',
    name: 'security-checklist',
    scope: 'repository',
    path: '.openhands/skills/security-checklist.md',
    triggers: 'auth, secret, token, env',
    content: '# Security Checklist\n\nNever expose secrets, API keys, or .env values in outputs.',
    enabled: true,
  },
  {
    id: 'skill-public-github',
    name: 'github-pr-helper',
    scope: 'public',
    path: 'public/github-pr-helper/SKILL.md',
    triggers: 'pull request, pr, branch, commit',
    content: '# GitHub PR Helper\n\nSummarize changed files, test results, and risk level in PR descriptions.',
    enabled: true,
  },
  {
    id: 'skill-user-style',
    name: 'concise-diffs',
    scope: 'user',
    path: '~/.openhands/skills/concise-diffs/SKILL.md',
    triggers: 'refactor, diff',
    content: '# Concise Diffs\n\nKeep patches focused and preserve existing docstrings.',
    enabled: true,
  },
];

export const DEFAULT_PLUGINS_MARKETPLACE: PluginMarketplaceItem[] = [
  {
    id: 'plugin-coderabbit',
    name: 'Code Review Assistant',
    kind: 'plugin',
    version: '1.2.0',
    description: 'Automated diff review and security hints via MCP hooks.',
    installed: true,
    enabled: true,
  },
  {
    id: 'plugin-playwright-qa',
    name: 'Browser QA Runner',
    kind: 'plugin',
    version: '0.9.4',
    description: 'Headless browser verification skills and screenshot capture.',
    installed: false,
    enabled: false,
  },
  {
    id: 'app-pr-triage',
    name: 'PR Triage App (Beta)',
    kind: 'app',
    version: '0.3.0-beta',
    description: 'Triggered workspace app that triages failing checks on new PRs.',
    installed: false,
    enabled: false,
  },
];

export const ENV_VAR_REFERENCE: { name: string; scope: string; description: string }[] = [
  { name: 'LLM_API_KEY', scope: 'LLM', description: 'API key for the active LLM provider (never Cloud API key)' },
  { name: 'LLM_MODEL', scope: 'LLM', description: 'Default LiteLLM model identifier (e.g. openhands/claude-sonnet-4-5-20250929)' },
  { name: 'LLM_BASE_URL', scope: 'LLM', description: 'Custom OpenAI-compatible or local proxy base URL' },
  { name: 'RUNTIME', scope: 'Runtime', description: 'Sandbox runtime provider: docker, local, remote, e2b, modal, daytona, runloop' },
  { name: 'DAYTONA_API_KEY', scope: 'Daytona', description: 'Daytona API key for provisioning isolated Daytona cloud sandboxes' },
  { name: 'DAYTONA_API_URL', scope: 'Daytona', description: 'Daytona API endpoint (default: https://app.daytona.io/api)' },
  { name: 'DAYTONA_TARGET', scope: 'Daytona', description: 'Daytona target region (e.g. us or eu)' },
  { name: 'SANDBOX_RUNTIME_CONTAINER_IMAGE', scope: 'Runtime', description: 'Custom container image for Docker/Remote/Daytona runtimes' },
  { name: 'SANDBOX_VOLUMES', scope: 'Runtime', description: 'Workspace host:container mount specification' },
  { name: 'SANDBOX_TIMEOUT', scope: 'Runtime', description: 'Command and sandbox startup timeout in seconds' },
  { name: 'SANDBOX_REMOTE_RUNTIME_RESOURCE_FACTOR', scope: 'Runtime', description: 'CPU/memory scaling factor (1, 2, 4, 8) for remote sandboxes' },
  { name: 'GITHUB_TOKEN', scope: 'Integrations', description: 'GitHub token injected into sandbox for clone/push/PR' },
  { name: 'GITLAB_TOKEN', scope: 'Integrations', description: 'GitLab PAT injected into sandbox for repository actions' },
  { name: 'SEARCH_API_KEY', scope: 'Application', description: 'Tavily / web search API key used when browsing is enabled' },
  { name: 'SESSION_API_KEY', scope: 'Backend', description: 'X-Session-API-Key protecting local Agent Server / Canvas routes' },
];
