import type { IntegrationProviderId, SecretVaultSummary } from '../types/forge';

declare global {
  interface Window {
    forgeXBridge?: {
      isElectron?: boolean;
      storage?: {
        load: () => Promise<unknown>;
        save: (data: unknown) => Promise<boolean>;
      };
      secrets?: {
        getSummary: () => Promise<SecretVaultSummary>;
        setLlmKey: (profileId: string, apiKey: string) => Promise<{ masked: string }>;
        setRemoteKey: (apiKey: string) => Promise<{ masked: string }>;
        setIntegrationToken: (
          provider: IntegrationProviderId,
          token: string,
        ) => Promise<{ masked: string }>;
        setExtraSecret: (keyName: string, value: string) => Promise<{ masked: string }>;
        setCustomSecret: (
          name: string,
          value: string,
        ) => Promise<{ name: string; updatedAt: number }[]>;
        deleteCustomSecret: (
          name: string,
        ) => Promise<{ name: string; updatedAt: number }[]>;
        testIntegration: (
          provider: IntegrationProviderId,
        ) => Promise<{ ok: boolean; account?: string; error?: string }>;
      };
      backend?: {
        getStatus: () => Promise<unknown>;
        getLogs: () => Promise<unknown[]>;
        detectDocker: () => Promise<unknown>;
        checkHealth: () => Promise<unknown>;
        start: (config?: unknown) => Promise<unknown>;
        stop: () => Promise<unknown>;
        restart: (config?: unknown) => Promise<unknown>;
        updateConfig: (config?: unknown) => Promise<unknown>;
        pickProjectsDir: () => Promise<string | null>;
        onEvent: (listener: (payload: unknown) => void) => () => void;
      };
      api?: {
        request: (req: {
          method?: string;
          path: string;
          body?: unknown;
          headers?: Record<string, string>;
          injectProfileId?: string;
        }) => Promise<{ ok: boolean; status: number; data: unknown; error?: string }>;
        connectWs: (conversationId: string) => Promise<{ ok: boolean }>;
        disconnectWs: (conversationId: string) => Promise<{ ok: boolean }>;
        onWsEvent: (listener: (payload: unknown) => void) => () => void;
      };
      daytona?: {
        test: (opts?: {
          apiUrl?: string;
          target?: string;
        }) => Promise<{ ok: boolean; keyName?: string; organizationId?: string; error?: string }>;
        exec: (command: string) => Promise<{ ok: boolean; exitCode?: number; output?: string; error?: string }>;
        stop: () => Promise<void>;
        getInfo: () => Promise<{ sandboxId: string | null; previewUrl: string | null }>;
      };
      workspace?: {
        listRepos: (withStatus?: boolean) => Promise<{
          ok: boolean;
          repos: {
            id: string;
            name: string;
            path: string;
            branch: string;
            hasGit: boolean;
            hasPackageJson: boolean;
            hasPyproject: boolean;
            dirtyCount?: number;
            clean?: boolean;
          }[];
          error?: string;
        }>;
        syncRepos: () => Promise<{
          ok: boolean;
          results: { id: string; name: string; ok: boolean; message: string }[];
          error?: string;
        }>;
        listFiles: (rootDir?: string) => Promise<{
          ok: boolean;
          rootDir: string;
          rootName?: string;
          nodes?: { path: string; name: string; kind: 'dir' | 'file'; depth: number }[];
          files: string[];
          error?: string;
        }>;
        readFile: (
          rootDir: string | undefined,
          filePath: string,
        ) => Promise<{ ok: boolean; path?: string; content?: string; error?: string }>;
        writeFile: (
          rootDir: string | undefined,
          filePath: string,
          content: string,
        ) => Promise<{ ok: boolean; path?: string; bytes?: number; error?: string }>;
        createDir?: (
          rootDir: string | undefined,
          dirPath: string,
        ) => Promise<{ ok: boolean; path?: string; error?: string }>;
        createProject?: (opts: {
          rootDir?: string;
          projectName: string;
          parentFolder?: string;
          template: string;
          description?: string;
          initGit?: boolean;
        }) => Promise<{
          ok: boolean;
          projectName?: string;
          projectDir?: string;
          relativeDir?: string;
          template?: string;
          filesCreated?: string[];
          entryFile?: string;
          setupCommand?: string | null;
          error?: string;
        }>;
        openInVsCode: (
          rootDir?: string,
          orderedFiles?: string[],
        ) => Promise<{ ok: boolean; target?: string; openedFiles?: string[]; error?: string }>;
      };
      terminal?: {
        shells?: () => Promise<{
          ok: boolean;
          shells: { id: 'powershell' | 'pwsh' | 'cmd' | 'git-bash' | 'wsl'; label: string; exe: string }[];
        }>;
        create?: (opts?: {
          cwd?: string;
          shell?: 'auto' | 'powershell' | 'pwsh' | 'cmd' | 'git-bash' | 'wsl';
          cols?: number;
          rows?: number;
          title?: string;
        }) => Promise<{
          ok: boolean;
          sessionId: string;
          title?: string;
          shell: 'powershell' | 'pwsh' | 'cmd' | 'git-bash' | 'wsl';
          exe?: string;
          pid?: number;
          cwd: string;
          wsUrl?: string | null;
          availableShells?:
            | ('powershell' | 'pwsh' | 'cmd' | 'git-bash' | 'wsl')[]
            | { id: 'powershell' | 'pwsh' | 'cmd' | 'git-bash' | 'wsl'; label: string; exe: string }[];
          windowsTerminalAvailable?: boolean;
          error?: string;
        }>;
        createSession: (opts?: {
          cwd?: string;
          shell?: 'auto' | 'powershell' | 'pwsh' | 'cmd' | 'git-bash' | 'wsl';
          cols?: number;
          rows?: number;
          title?: string;
        }) => Promise<{
          ok: boolean;
          sessionId: string;
          title?: string;
          shell: 'powershell' | 'pwsh' | 'cmd' | 'git-bash' | 'wsl';
          exe?: string;
          pid?: number;
          cwd: string;
          wsUrl?: string | null;
          availableShells?:
            | ('powershell' | 'pwsh' | 'cmd' | 'git-bash' | 'wsl')[]
            | { id: 'powershell' | 'pwsh' | 'cmd' | 'git-bash' | 'wsl'; label: string; exe: string }[];
          windowsTerminalAvailable?: boolean;
          error?: string;
        }>;
        write?: (sessionId: string, data: string) => Promise<{ ok: boolean; error?: string }>;
        resize?: (
          sessionId: string,
          cols: number,
          rows: number,
        ) => Promise<{ ok: boolean; cols?: number; rows?: number; error?: string }>;
        rename?: (
          sessionId: string,
          title: string,
        ) => Promise<{ ok: boolean; title?: string; error?: string }>;
        kill?: (sessionId: string) => Promise<{ ok: boolean; error?: string }>;
        restart?: (
          sessionId: string,
          opts?: { cwd?: string; shell?: string; cols?: number; rows?: number; title?: string },
        ) => Promise<{
          ok: boolean;
          sessionId?: string;
          title?: string;
          shell?: 'powershell' | 'pwsh' | 'cmd' | 'git-bash' | 'wsl';
          pid?: number;
          cwd?: string;
          wsUrl?: string | null;
          error?: string;
        }>;
        onData?: (listener: (payload: { sessionId: string; data: string }) => void) => () => void;
        onExit?: (
          listener: (payload: { sessionId: string; exitCode: number; signal?: number }) => void,
        ) => () => void;
        getSessionInfo: (sessionId: string) => Promise<{
          ok: boolean;
          sessionId?: string;
          title?: string;
          pid?: number;
          clients?: { clientId: string; kind: 'forgex' | 'wt' }[];
          activeWriterId?: string | null;
          lockedBy?: string | null;
          error?: string;
        }>;
        closeSession: (sessionId: string) => Promise<{ ok: boolean }>;
        openWindowsTerminal: (opts?: {
          sessionId?: string;
          cwd?: string;
          shell?: 'auto' | 'powershell' | 'pwsh' | 'cmd' | 'git-bash' | 'wsl';
          force?: boolean;
        }) => Promise<{
          ok: boolean;
          alreadyOpen?: boolean;
          sessionId?: string;
          cwd?: string;
          wsUrl?: string | null;
          launcher?: string;
          error?: string;
        }>;
      };
      run?: {
        detectProject: (rootDir?: string) => Promise<{
          ok: boolean;
          rootDir?: string;
          hasPackageJson?: boolean;
          packageScripts?: Record<string, string>;
          hasRequirementsTxt?: boolean;
          hasPomXml?: boolean;
          hasGradle?: boolean;
          hasGradleWrapper?: boolean;
          vscodeTasks?: { label: string; type: string; command: string; isDefault: boolean }[];
          vscodeLaunch?: { name: string; type: string; program?: string }[];
          error?: string;
        }>;
        file: (opts: {
          sessionId: string;
          rootDir?: string;
          filePath?: string;
          scriptName?: string;
          scriptKind?: 'npm' | 'maven' | 'gradle';
          overrideTaskLabel?: string;
          initiator?: 'user' | 'agent';
          approved?: boolean;
        }) => Promise<{
          ok: boolean;
          blocked?: boolean;
          runId?: string;
          command?: string;
          language?: string;
          shell?: string;
          status?: string;
          error?: string;
        }>;
        rerun: (opts?: { sessionId?: string }) => Promise<{
          ok: boolean;
          runId?: string;
          command?: string;
          error?: string;
        }>;
        stop: (sessionId: string) => Promise<{ ok: boolean; error?: string }>;
        projectStart?: (opts: {
          projectDir: string;
          sessionId?: string;
          shell?: string;
          entryFile?: string;
          scriptName?: string;
          explicitCommand?: string;
        }) => Promise<{
          ok: boolean;
          projectName?: string;
          projectDir?: string;
          sessionId?: string;
          pid?: number;
          cwd?: string;
          port?: number;
          previousPort?: number | null;
          reassigned?: boolean;
          reason?: string;
          previewUrl?: string;
          logPath?: string;
          command?: string;
          running?: boolean;
          error?: string;
        }>;
        projectStop?: (projectDir: string) => Promise<{ ok: boolean; stopped?: boolean; error?: string }>;
        projectRestart?: (opts: {
          projectDir: string;
          sessionId?: string;
          shell?: string;
          entryFile?: string;
          scriptName?: string;
          explicitCommand?: string;
        }) => Promise<{
          ok: boolean;
          projectName?: string;
          projectDir?: string;
          sessionId?: string;
          pid?: number;
          cwd?: string;
          port?: number;
          previewUrl?: string;
          logPath?: string;
          running?: boolean;
          error?: string;
        }>;
        projectState?: (projectDir?: string) => Promise<{
          ok: boolean;
          projectName?: string;
          projectDir?: string;
          port?: number | null;
          previewUrl?: string | null;
          sessionId?: string | null;
          pid?: number | null;
          cwd?: string;
          logPath?: string;
          running?: boolean;
          error?: string;
        }>;
        onProjectStatus?: (listener: (payload: Record<string, unknown>) => void) => () => void;
        onStatus: (
          listener: (payload: {
            runId: string;
            sessionId: string;
            filePath: string;
            language: string;
            command: string;
            status: 'running' | 'completed' | 'failed' | 'stopped';
          }) => void,
        ) => () => void;
      };
      diagnostics?: {
        list: () => Promise<{
          ok: boolean;
          problems: {
            id: string;
            file: string;
            line: number;
            column: number;
            severity: 'error' | 'warning';
            source: string;
            message: string;
          }[];
        }>;
        clear: () => Promise<{ ok: boolean; problems: unknown[] }>;
        onChange: (
          listener: (
            problems: {
              id: string;
              file: string;
              line: number;
              column: number;
              severity: 'error' | 'warning';
              source: string;
              message: string;
            }[],
          ) => void,
        ) => () => void;
      };
      agentEngine?: unknown;
      permissionFirewall?: unknown;
    };
  }
}

// Ephemeral in-memory fallback when running outside Electron (e.g. Vitest or Vite browser preview).
// Never touches localStorage and never returns raw values after save.
const memoryVault = {
  llm: new Map<string, string>(),
  remote: '',
  integrations: new Map<string, string>(),
  extras: new Map<string, string>(),
  custom: new Map<string, { value: string; updatedAt: number }>(),
};

export function maskSecretValue(plain: string): string {
  if (!plain) return '';
  if (plain.length <= 6) return '••••••';
  return `${plain.slice(0, 3)}••••${plain.slice(-4)}`;
}

export function clearMemorySecretsForTest(): void {
  memoryVault.llm.clear();
  memoryVault.remote = '';
  memoryVault.integrations.clear();
  memoryVault.extras.clear();
  memoryVault.custom.clear();
}

export function redactText(text: string): string {
  if (!text) return text;
  let out = text;
  for (const val of memoryVault.llm.values()) {
    if (val.length >= 4) out = out.split(val).join('[REDACTED]');
  }
  if (memoryVault.remote.length >= 4) {
    out = out.split(memoryVault.remote).join('[REDACTED]');
  }
  for (const val of memoryVault.integrations.values()) {
    if (val.length >= 4) out = out.split(val).join('[REDACTED]');
  }
  for (const val of memoryVault.extras.values()) {
    if (val.length >= 4) out = out.split(val).join('[REDACTED]');
  }
  for (const entry of memoryVault.custom.values()) {
    if (entry.value.length >= 4) out = out.split(entry.value).join('[REDACTED]');
  }
  return out.replace(
    /\b(sk-[A-Za-z0-9_-]{8,}|ghp_[A-Za-z0-9]{10,}|github_pat_[A-Za-z0-9_]{10,}|glpat-[A-Za-z0-9_-]{10,}|oh-[A-Za-z0-9_-]{8,})\b/g,
    '[REDACTED]',
  );
}

export const secretsClient = {
  async getSummary(): Promise<SecretVaultSummary> {
    if (typeof window !== 'undefined' && window.forgeXBridge?.secrets) {
      return window.forgeXBridge.secrets.getSummary();
    }
    const llmMasks: Record<string, string> = {};
    for (const [k, v] of memoryVault.llm.entries()) {
      llmMasks[k] = maskSecretValue(v);
    }
    const integrationMasks: Record<string, string> = {};
    for (const [k, v] of memoryVault.integrations.entries()) {
      integrationMasks[k] = maskSecretValue(v);
    }
    const extraMasks: Record<string, string> = {};
    for (const [k, v] of memoryVault.extras.entries()) {
      extraMasks[k] = maskSecretValue(v);
    }
    return {
      keychainBacked: false,
      llmMasks,
      remoteApiKeyMask: maskSecretValue(memoryVault.remote),
      integrationMasks,
      extraMasks,
      customSecrets: Array.from(memoryVault.custom.entries()).map(([name, e]) => ({
        name,
        updatedAt: e.updatedAt,
      })),
    };
  },

  async setLlmKey(profileId: string, apiKey: string): Promise<string> {
    if (typeof window !== 'undefined' && window.forgeXBridge?.secrets) {
      const res = await window.forgeXBridge.secrets.setLlmKey(profileId, apiKey);
      return res.masked;
    }
    if (!apiKey) {
      memoryVault.llm.delete(profileId);
      return '';
    }
    memoryVault.llm.set(profileId, apiKey);
    return maskSecretValue(apiKey);
  },

  async setRemoteKey(apiKey: string): Promise<string> {
    if (typeof window !== 'undefined' && window.forgeXBridge?.secrets) {
      const res = await window.forgeXBridge.secrets.setRemoteKey(apiKey);
      return res.masked;
    }
    memoryVault.remote = apiKey;
    return maskSecretValue(apiKey);
  },

  async setIntegrationToken(provider: IntegrationProviderId, token: string): Promise<string> {
    if (typeof window !== 'undefined' && window.forgeXBridge?.secrets) {
      const res = await window.forgeXBridge.secrets.setIntegrationToken(provider, token);
      return res.masked;
    }
    if (!token) {
      memoryVault.integrations.delete(provider);
      return '';
    }
    memoryVault.integrations.set(provider, token);
    return maskSecretValue(token);
  },

  async setExtraSecret(keyName: string, value: string): Promise<string> {
    if (typeof window !== 'undefined' && window.forgeXBridge?.secrets) {
      const res = await window.forgeXBridge.secrets.setExtraSecret(keyName, value);
      return res.masked;
    }
    if (!value) {
      memoryVault.extras.delete(keyName);
      return '';
    }
    memoryVault.extras.set(keyName, value);
    return maskSecretValue(value);
  },

  async setCustomSecret(
    name: string,
    value: string,
  ): Promise<{ name: string; updatedAt: number }[]> {
    if (typeof window !== 'undefined' && window.forgeXBridge?.secrets) {
      return window.forgeXBridge.secrets.setCustomSecret(name, value);
    }
    memoryVault.custom.set(name, { value, updatedAt: Date.now() });
    return Array.from(memoryVault.custom.entries()).map(([n, e]) => ({
      name: n,
      updatedAt: e.updatedAt,
    }));
  },

  async deleteCustomSecret(name: string): Promise<{ name: string; updatedAt: number }[]> {
    if (typeof window !== 'undefined' && window.forgeXBridge?.secrets) {
      return window.forgeXBridge.secrets.deleteCustomSecret(name);
    }
    memoryVault.custom.delete(name);
    return Array.from(memoryVault.custom.entries()).map(([n, e]) => ({
      name: n,
      updatedAt: e.updatedAt,
    }));
  },

  async testIntegration(
    provider: IntegrationProviderId,
  ): Promise<{ ok: boolean; account?: string; error?: string }> {
    if (typeof window !== 'undefined' && window.forgeXBridge?.secrets) {
      return window.forgeXBridge.secrets.testIntegration(provider);
    }
    const token = memoryVault.integrations.get(provider);
    if (!token) return { ok: false, error: `No ${provider} token saved` };
    return { ok: true, account: `${provider}-verified` };
  },
};
