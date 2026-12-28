import type { McpServerItem, OpenHandsAppSettings } from '../types/forge';

export interface ValidationResult {
  valid: boolean;
  errors: string[];
}

export function validateSecretName(name: string): string | null {
  const trimmed = name.trim();
  if (!trimmed) return 'Secret name is required.';
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(trimmed)) {
    return 'Secret name must start with a letter or underscore and contain only letters, numbers, and underscores.';
  }
  return null;
}

export function validateMcpServer(server: Partial<McpServerItem>): ValidationResult {
  const errors: string[] = [];
  if (!server.name?.trim()) {
    errors.push('MCP server name is required.');
  }
  if (server.transport === 'stdio') {
    if (!server.command?.trim()) {
      errors.push('Command is required for stdio MCP servers.');
    }
  } else if (server.transport === 'sse' || server.transport === 'http') {
    if (!server.url?.trim()) {
      errors.push('URL is required for SSE or HTTP MCP servers.');
    } else {
      try {
        const parsed = new URL(server.url.trim());
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
          errors.push('MCP server URL must start with http:// or https://.');
        }
      } catch {
        errors.push('MCP server URL is not a valid URL.');
      }
    }
  } else {
    errors.push('Unsupported MCP transport.');
  }
  return { valid: errors.length === 0, errors };
}

export function validateOpenHandsSettings(settings: OpenHandsAppSettings): ValidationResult {
  const errors: string[] = [];

  if (settings.llmProfiles.length === 0) {
    errors.push('At least one LLM profile is required.');
  }

  for (const profile of settings.llmProfiles) {
    if (!profile.name.trim()) {
      errors.push('Every LLM profile must have a name.');
    }
    const effectiveModel = profile.advanced ? profile.customModel.trim() : profile.model.trim();
    if (!effectiveModel) {
      errors.push(`Profile "${profile.name || profile.id}" requires a model name.`);
    }
    if (profile.baseUrl.trim()) {
      try {
        const u = new URL(profile.baseUrl.trim());
        if (u.protocol !== 'http:' && u.protocol !== 'https:') {
          errors.push(`Profile "${profile.name}" base URL must use http:// or https://.`);
        }
      } catch {
        errors.push(`Profile "${profile.name}" has an invalid base URL.`);
      }
    }
  }

  if (!Number.isFinite(settings.maxIterations) || settings.maxIterations < 1 || settings.maxIterations > 1000) {
    errors.push('Max iterations must be between 1 and 1000.');
  }

  if (!Number.isFinite(settings.condenserMaxSize) || settings.condenserMaxSize < 10) {
    errors.push('Condenser max history size must be at least 10 events.');
  }

  if (!Number.isFinite(settings.criticThreshold) || settings.criticThreshold < 0 || settings.criticThreshold > 1) {
    errors.push('Critic threshold must be between 0.0 and 1.0.');
  }

  if (!Number.isFinite(settings.sandboxTimeout) || settings.sandboxTimeout < 10) {
    errors.push('Sandbox timeout must be at least 10 seconds.');
  }

  if (
    !Number.isFinite(settings.remoteRuntimeResourceFactor) ||
    settings.remoteRuntimeResourceFactor < 1 ||
    settings.remoteRuntimeResourceFactor > 16
  ) {
    errors.push('Remote runtime resource factor must be between 1 and 16.');
  }

  return { valid: errors.length === 0, errors };
}

export function stripSecretsForExport(settings: OpenHandsAppSettings): OpenHandsAppSettings {
  return {
    ...settings,
    llmProfiles: settings.llmProfiles.map((p) => ({
      ...p,
      keyMasked: '',
    })),
    integrations: Object.fromEntries(
      Object.entries(settings.integrations).map(([k, v]) => [
        k,
        {
          ...v,
          maskedToken: '',
        },
      ]),
    ) as OpenHandsAppSettings['integrations'],
  };
}
