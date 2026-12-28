import type { AgentName, GateDecision, PermissionMode } from '../types/forge';

export interface ContextCheckResult {
  allowed: boolean;
  reason?: string;
}

export interface PermissionFirewall {
  checkWrite: (params: {
    agent: AgentName;
    targetPath: string;
    permission: PermissionMode;
    requestInteractiveGate: (agent: AgentName, targetPath: string) => Promise<GateDecision>;
  }) => Promise<GateDecision>;
  checkCommand?: (params: {
    agent: AgentName;
    command: string;
    permission: PermissionMode;
    requestInteractiveGate: (agent: AgentName, target: string) => Promise<GateDecision>;
  }) => Promise<GateDecision>;
}

const BLOCKED_SECRET_PATTERNS = [/\.env/i, /secrets?/i, /\.pem$/i, /\.key$/i];

/**
 * Evaluates whether a context chip is allowed into shared agent context.
 * Secrets such as @.env are always blocked by rule.
 */
export function evaluateContextChip(chip: string): ContextCheckResult {
  if (BLOCKED_SECRET_PATTERNS.some((pattern) => pattern.test(chip))) {
    return {
      allowed: false,
      reason: 'Blocked by rule: secrets never enter shared context',
    };
  }
  return { allowed: true };
}

/**
 * Resolves write permissions for Coder and Docs steps through either an injected
 * host permission/firewall layer or the built-in policy engine.
 */
export function createPermissionFirewall(): PermissionFirewall {
  return {
    async checkWrite({ agent, targetPath, permission, requestInteractiveGate }) {
      const external =
        typeof window !== 'undefined'
          ? (window.forgeXBridge?.permissionFirewall as PermissionFirewall | undefined)
          : undefined;

      if (external && typeof external.checkWrite === 'function') {
        return external.checkWrite({
          agent,
          targetPath,
          permission,
          requestInteractiveGate,
        });
      }

      if (permission === 'Read-only') {
        return 'deny';
      }

      if (permission === 'Auto-apply') {
        return 'allow';
      }

      return requestInteractiveGate(agent, targetPath);
    },

    async checkCommand({ agent, command, permission, requestInteractiveGate }) {
      const external =
        typeof window !== 'undefined'
          ? (window.forgeXBridge?.permissionFirewall as PermissionFirewall | undefined)
          : undefined;

      if (external && typeof external.checkCommand === 'function') {
        return external.checkCommand({
          agent,
          command,
          permission,
          requestInteractiveGate,
        });
      }

      if (permission === 'Read-only') {
        return 'deny';
      }

      if (permission === 'Auto-apply') {
        return 'allow';
      }

      return requestInteractiveGate(agent, command);
    },
  };
}
