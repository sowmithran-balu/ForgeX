import type {
  AgentsResponse,
  AppConversationSummary,
  AppConversationsList,
  CloudKeyCreated,
  CloudKeysResponse,
  ConfirmationDecision,
  CreateCloudKeyRequest,
  CreateConversationRequest,
  GitChangesResponse,
  GitDiffResponse,
  HealthStatus,
  McpServerConfig,
  ModelsResponse,
  OkResponse,
  OpenHandsSettingsPayload,
  ServerInfo,
  SettingsSaveResult,
  SwitchProfileRequest,
  WorkspaceFileContent,
  WorkspaceFilesResponse,
} from './generatedTypes';

export interface ApiResult<T> {
  ok: boolean;
  status: number;
  data: T | null;
  error?: string;
}

export interface ApiTransport {
  request: <TRes = unknown>(req: {
    method?: string;
    path: string;
    body?: unknown;
    headers?: Record<string, string>;
    injectProfileId?: string;
  }) => Promise<ApiResult<TRes>>;
}

function createDefaultTransport(): ApiTransport {
  return {
    async request<TRes = unknown>(req: {
      method?: string;
      path: string;
      body?: unknown;
      headers?: Record<string, string>;
      injectProfileId?: string;
    }): Promise<ApiResult<TRes>> {
      if (typeof window !== 'undefined' && window.forgeXBridge?.api) {
        return window.forgeXBridge.api.request(req) as Promise<ApiResult<TRes>>;
      }
      return {
        ok: false,
        status: 0,
        data: null,
        error: 'Backend transport offline (start OpenHands backend or connect Remote backend)',
      };
    },
  };
}

export function createOpenHandsClient(customTransport?: ApiTransport) {
  const transport = customTransport ?? createDefaultTransport();

  return {
    getHealth: () => transport.request<HealthStatus>({ method: 'GET', path: '/health' }),
    getReady: () => transport.request<HealthStatus>({ method: 'GET', path: '/ready' }),
    getServerInfo: () => transport.request<ServerInfo>({ method: 'GET', path: '/server_info' }),

    getSupportedModels: () =>
      transport.request<ModelsResponse>({ method: 'GET', path: '/api/options/models' }),
    getSupportedAgents: () =>
      transport.request<AgentsResponse>({ method: 'GET', path: '/api/options/agents' }),

    getSettings: () =>
      transport.request<OpenHandsSettingsPayload>({ method: 'GET', path: '/api/settings' }),
    saveSettings: (payload: OpenHandsSettingsPayload, injectProfileId?: string) =>
      transport.request<SettingsSaveResult>({
        method: 'POST',
        path: '/api/settings',
        body: payload,
        injectProfileId,
      }),
    patchSettings: (payload: OpenHandsSettingsPayload, injectProfileId?: string) =>
      transport.request<SettingsSaveResult>({
        method: 'PATCH',
        path: '/api/settings',
        body: payload,
        injectProfileId,
      }),

    listConversations: () =>
      transport.request<AppConversationsList>({
        method: 'GET',
        path: '/api/v1/app-conversations',
      }),
    createConversation: (req: CreateConversationRequest, injectProfileId?: string) =>
      transport.request<AppConversationSummary>({
        method: 'POST',
        path: '/api/v1/app-conversations',
        body: req,
        injectProfileId,
      }),
    sendMessage: (conversationId: string, text: string, attachments?: string[]) =>
      transport.request<OkResponse>({
        method: 'POST',
        path: `/api/v1/conversations/${encodeURIComponent(conversationId)}/pending-messages`,
        body: { text, attachments },
      }),
    pauseConversation: (conversationId: string) =>
      transport.request<OkResponse>({
        method: 'POST',
        path: `/api/v1/sandboxes/${encodeURIComponent(conversationId)}/pause`,
      }),
    resumeConversation: (conversationId: string) =>
      transport.request<OkResponse>({
        method: 'POST',
        path: `/api/v1/sandboxes/${encodeURIComponent(conversationId)}/resume`,
      }),
    stopConversation: (conversationId: string) =>
      transport.request<OkResponse>({
        method: 'POST',
        path: `/api/conversations/${encodeURIComponent(conversationId)}/stop`,
      }),
    deleteConversation: (conversationId: string) =>
      transport.request<OkResponse>({
        method: 'DELETE',
        path: `/api/v1/sandboxes/${encodeURIComponent(conversationId)}`,
      }),
    switchConversationProfile: (
      conversationId: string,
      req: SwitchProfileRequest,
      injectProfileId?: string,
    ) =>
      transport.request<OkResponse>({
        method: 'POST',
        path: `/api/v1/app-conversations/${encodeURIComponent(conversationId)}/switch_profile`,
        body: req,
        injectProfileId,
      }),
    condenseConversation: (conversationId: string) =>
      transport.request<OkResponse>({
        method: 'POST',
        path: `/api/conversations/${encodeURIComponent(conversationId)}/condense`,
      }),
    respondConfirmation: (conversationId: string, decision: ConfirmationDecision) =>
      transport.request<OkResponse>({
        method: 'POST',
        path: `/api/conversations/${encodeURIComponent(conversationId)}/confirmation`,
        body: decision,
      }),

    // Workspace & Git
    listFiles: (conversationId: string) =>
      transport.request<WorkspaceFilesResponse>({
        method: 'GET',
        path: `/api/v1/app-conversations/${encodeURIComponent(conversationId)}/files`,
      }),
    readFile: (conversationId: string, filePath: string) =>
      transport.request<WorkspaceFileContent>({
        method: 'GET',
        path: `/api/v1/app-conversations/${encodeURIComponent(conversationId)}/file?path=${encodeURIComponent(filePath)}`,
      }),
    getGitChanges: (conversationId: string) =>
      transport.request<GitChangesResponse>({
        method: 'GET',
        path: `/api/v1/app-conversations/${encodeURIComponent(conversationId)}/git/changes`,
      }),
    getGitDiff: (conversationId: string, filePath?: string) =>
      transport.request<GitDiffResponse>({
        method: 'GET',
        path: `/api/v1/app-conversations/${encodeURIComponent(conversationId)}/git/diff${filePath ? `?path=${encodeURIComponent(filePath)}` : ''}`,
      }),
    gitCommit: (conversationId: string, message: string) =>
      transport.request<OkResponse>({
        method: 'POST',
        path: `/api/conversations/${encodeURIComponent(conversationId)}/git/commit`,
        body: { message },
      }),
    gitPush: (conversationId: string, branch?: string) =>
      transport.request<OkResponse>({
        method: 'POST',
        path: `/api/conversations/${encodeURIComponent(conversationId)}/git/push`,
        body: { branch },
      }),
    createPullRequest: (
      conversationId: string,
      payload: { provider: string; title: string; body: string; base?: string; head?: string },
    ) =>
      transport.request<{ ok: boolean; url?: string; number?: number; message?: string }>({
        method: 'POST',
        path: `/api/conversations/${encodeURIComponent(conversationId)}/git/pr`,
        body: payload,
      }),

    // MCP & Customize
    testMcpServer: (config: McpServerConfig) =>
      transport.request<{ ok: boolean; tools?: string[]; error?: string }>({
        method: 'POST',
        path: '/api/mcp/test',
        body: config,
      }),
    attachMcpToConversation: (conversationId: string, config: McpServerConfig) =>
      transport.request<OkResponse>({
        method: 'POST',
        path: `/api/v1/app-conversations/${encodeURIComponent(conversationId)}/mcp`,
        body: config,
      }),

    // Cloud API keys (Cloud only)
    listCloudKeys: () =>
      transport.request<CloudKeysResponse>({ method: 'GET', path: '/api/v1/keys' }),
    createCloudKey: (req: CreateCloudKeyRequest) =>
      transport.request<CloudKeyCreated>({ method: 'POST', path: '/api/v1/keys', body: req }),
    deleteCloudKey: (id: string) =>
      transport.request<OkResponse>({
        method: 'DELETE',
        path: `/api/v1/keys/${encodeURIComponent(id)}`,
      }),
    refreshLlmKey: () =>
      transport.request<{ ok: boolean; llm_key_prefix?: string }>({
        method: 'POST',
        path: '/api/v1/keys/llm/refresh',
      }),
  };
}
