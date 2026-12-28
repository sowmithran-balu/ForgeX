// AUTO-GENERATED from src/api/openhands-openapi.json via scripts/generate-client.mjs
// Do not edit manually; run `npm run generate:api` to regenerate.

export interface HealthStatus {
  status: string;
  ok?: boolean;
}

export interface ServerInfo {
  version?: string;
  app_version?: string;
  uptime_seconds?: number;
  capabilities?: {
  model_router?: boolean;
  acp_agents?: boolean;
  plugins_marketplace?: boolean;
  apps_beta?: boolean;
  critic?: boolean;
};
}

export interface ModelsResponse {
  models: string[];
}

export interface AgentsResponse {
  agents: string[];
  acp_agents?: string[];
}

export interface CondenserConfig {
  enabled: boolean;
  max_size: number;
}

export interface OpenHandsSettingsPayload {
  llm_model?: string;
  llm_base_url?: string;
  agent?: string;
  agent_kind?: string;
  max_iterations?: number;
  enable_browsing?: boolean;
  confirmation_mode?: boolean;
  confirmation_policy?: string;
  security_analyzer?: string;
  enable_default_condenser?: boolean;
  condenser?: CondenserConfig;
  model_router?: string;
  critic_enabled?: boolean;
  critic_threshold?: number;
  runtime?: string;
  runtime_image?: string;
  sandbox_timeout?: number;
  remote_runtime_resource_factor?: number;
  language?: string;
  enable_sound_notifications?: boolean;
  user_consents_to_analytics?: boolean;
  git_user_name?: string;
  git_user_email?: string;
  mcp_config?: Record<string, unknown>;
}

export interface SettingsSaveResult {
  ok: boolean;
  message?: string;
}

export interface CreateConversationRequest {
  selected_repository?: string;
  selected_branch?: string;
  agent?: string;
  llm_profile_id?: string;
  llm_model?: string;
  confirmation_policy?: string;
  initial_user_msg?: string;
  attachments?: string[];
}

export interface AppConversationSummary {
  conversation_id: string;
  title: string;
  status: string;
  selected_repository?: string;
  selected_branch?: string;
  created_at?: string;
  last_updated_at?: string;
}

export interface AppConversationsList {
  results: AppConversationSummary[];
}

export interface SwitchProfileRequest {
  profile_id: string;
  llm_model?: string;
  llm_base_url?: string;
}

export interface McpServerConfig {
  id: string;
  name: string;
  transport: "stdio" | "sse" | "http";
  command?: string;
  args?: string[];
  url?: string;
  enabled: boolean;
  status?: string;
  tools?: string[];
}

export interface WorkspaceFilesResponse {
  files: string[];
}

export interface WorkspaceFileContent {
  path: string;
  content: string;
}

export interface GitChangeItem {
  path: string;
  status: string;
}

export interface GitChangesResponse {
  changes: GitChangeItem[];
}

export interface GitDiffResponse {
  diff: string;
  path?: string;
}

export interface ConfirmationDecision {
  accept: boolean;
  reason?: string;
}

export interface CloudApiKeyItem {
  id: string;
  name: string;
  prefix?: string;
  created_at: string;
}

export interface CloudKeysResponse {
  llm_key_prefix?: string;
  keys: CloudApiKeyItem[];
}

export interface CreateCloudKeyRequest {
  name: string;
}

export interface CloudKeyCreated {
  id: string;
  name: string;
  key: string;
  created_at?: string;
}

export interface OkResponse {
  ok: boolean;
  message?: string;
}

export interface OpenHandsApiPaths {
  'GET /health': {
    operationId: 'getHealth';
    request: undefined;
    response: HealthStatus;
  };
  'GET /ready': {
    operationId: 'getReady';
    request: undefined;
    response: HealthStatus;
  };
  'GET /server_info': {
    operationId: 'getServerInfo';
    request: undefined;
    response: ServerInfo;
  };
  'GET /api/options/models': {
    operationId: 'getSupportedModels';
    request: undefined;
    response: ModelsResponse;
  };
  'GET /api/options/agents': {
    operationId: 'getSupportedAgents';
    request: undefined;
    response: AgentsResponse;
  };
  'GET /api/settings': {
    operationId: 'getSettings';
    request: undefined;
    response: OpenHandsSettingsPayload;
  };
  'POST /api/settings': {
    operationId: 'saveSettings';
    request: OpenHandsSettingsPayload;
    response: SettingsSaveResult;
  };
  'PATCH /api/settings': {
    operationId: 'patchSettings';
    request: OpenHandsSettingsPayload;
    response: SettingsSaveResult;
  };
  'GET /api/v1/app-conversations': {
    operationId: 'listAppConversations';
    request: undefined;
    response: AppConversationsList;
  };
  'POST /api/v1/app-conversations': {
    operationId: 'createAppConversation';
    request: CreateConversationRequest;
    response: AppConversationSummary;
  };
  'POST /api/v1/app-conversations/{conversation_id}/switch_profile': {
    operationId: 'switchConversationProfile';
    request: SwitchProfileRequest;
    response: OkResponse;
  };
  'POST /api/v1/app-conversations/{conversation_id}/mcp': {
    operationId: 'updateConversationMcp';
    request: McpServerConfig;
    response: OkResponse;
  };
  'GET /api/v1/app-conversations/{conversation_id}/files': {
    operationId: 'listConversationFiles';
    request: undefined;
    response: WorkspaceFilesResponse;
  };
  'GET /api/v1/app-conversations/{conversation_id}/file': {
    operationId: 'readConversationFile';
    request: undefined;
    response: WorkspaceFileContent;
  };
  'GET /api/v1/app-conversations/{conversation_id}/git/changes': {
    operationId: 'getGitChanges';
    request: undefined;
    response: GitChangesResponse;
  };
  'GET /api/v1/app-conversations/{conversation_id}/git/diff': {
    operationId: 'getGitDiff';
    request: undefined;
    response: GitDiffResponse;
  };
  'POST /api/conversations/{conversation_id}/condense': {
    operationId: 'condenseConversation';
    request: undefined;
    response: OkResponse;
  };
  'POST /api/conversations/{conversation_id}/confirmation': {
    operationId: 'respondConfirmation';
    request: ConfirmationDecision;
    response: OkResponse;
  };
  'GET /api/v1/keys': {
    operationId: 'listCloudKeys';
    request: undefined;
    response: CloudKeysResponse;
  };
  'POST /api/v1/keys': {
    operationId: 'createCloudKey';
    request: CreateCloudKeyRequest;
    response: CloudKeyCreated;
  };
}
