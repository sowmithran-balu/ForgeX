import { createOpenHandsClient, type ApiTransport } from '../api/openhandsClient';
import type {
  AgentName,
  AgentSelection,
  GateDecision,
  OpenHandsStreamEvent,
  PermissionMode,
  RunStatus,
  RunStep,
  StepStatus,
  TokenUsageCounters,
} from '../types/forge';
import { createPermissionFirewall, evaluateContextChip } from './permissionLayer';

export interface SharedAgentHandoff {
  goal: string;
  sharedContext: string[];
  planItems: string[];
  changedFiles: string[];
  commandsRun: string[];
  testsPassed: number;
  securityFindings: string[];
  docsUpdated: boolean;
  completedAgents: AgentName[];
}

export interface RunPlanInput {
  prompt: string;
  contextChips: string[];
  permission: PermissionMode;
  agentSelection: AgentSelection;
  branch: string | null;
  repository?: string;
  llmProfileId?: string;
  llmModel?: string;
  useLiveBackend?: boolean;
  apiTransport?: ApiTransport;
}

export interface AgentRunCallbacks {
  onStepUpdate: (stepId: string, status: StepStatus) => void;
  onAgentWorking: (agent: AgentName, isWorking: boolean) => void;
  onStreamEvent?: (event: OpenHandsStreamEvent) => void;
  onHandoffUpdate?: (handoff: SharedAgentHandoff) => void;
  onTokensUpdate?: (tokens: TokenUsageCounters) => void;
  onBackendConversationId?: (backendId: string) => void;
  requestWriteGate: (
    agent: AgentName,
    targetPath: string,
    preview?: string,
  ) => Promise<GateDecision>;
  onComplete: (status: RunStatus, summary: string) => void;
}

export interface AgentOrchestrator {
  run: (input: RunPlanInput, steps: RunStep[], callbacks: AgentRunCallbacks) => Promise<void>;
}

const WRITE_AGENTS = new Set<AgentName>(['Coder', 'Docs']);

export function mapPermissionToOpenHandsPolicy(permission: PermissionMode): string {
  if (permission === 'Default') return 'ConfirmRisky';
  if (permission === 'Auto-apply') return 'NeverConfirm';
  return 'ReadOnly';
}

/**
 * Builds the ordered execution steps for either Auto orchestration or a single chosen agent.
 */
export function buildPlannedSteps(input: RunPlanInput): RunStep[] {
  const count = input.contextChips.length;
  const contextLabel = `Map request to ${count} context ${count === 1 ? 'item' : 'items'}`;
  const mentionsDocs = /\b(docs?|readme)\b/i.test(input.prompt);

  const stepCatalog: Record<AgentName, string> = {
    Planner: contextLabel,
    Coder: 'Edit files in src/',
    Tester: 'Write and run tests',
    Security: 'Scan changes against rules',
    Docs: 'Update documentation and README',
  };

  const selectedAgents: AgentName[] =
    input.agentSelection === 'Auto'
      ? mentionsDocs
        ? ['Planner', 'Coder', 'Tester', 'Security', 'Docs']
        : ['Planner', 'Coder', 'Tester', 'Security']
      : [input.agentSelection];

  return selectedAgents.map((agent, index) => ({
    id: `step-${Date.now()}-${index}-${agent.toLowerCase()}`,
    agent,
    label: stepCatalog[agent],
    status: 'waiting',
  }));
}

function waitStepDelay(): Promise<void> {
  const delayMs = 900 + Math.floor(Math.random() * 500);
  return new Promise((resolve) => {
    setTimeout(resolve, delayMs);
  });
}

function formatCompletionSummary(steps: RunStep[]): string {
  const hasCoder = steps.some((s) => s.agent === 'Coder' && s.status === 'done');
  const hasTester = steps.some((s) => s.agent === 'Tester' && s.status === 'done');
  const hasSecurity = steps.some((s) => s.agent === 'Security' && s.status === 'done');
  const hasDocs = steps.some((s) => s.agent === 'Docs' && s.status === 'done');

  if (hasCoder && hasTester && hasSecurity) {
    return hasDocs
      ? '3 files changed (+38 -9). 8 tests passed. No security findings.'
      : '2 files changed (+24 -6). 8 tests passed. No security findings.';
  }
  if (hasCoder) {
    return '2 files changed (+24 -6). Ready for verification.';
  }
  if (hasTester) {
    return '8 tests passed. All assertions green.';
  }
  if (hasSecurity) {
    return 'No security findings across workspace rules.';
  }
  if (hasDocs) {
    return '1 documentation file updated (+14 -2).';
  }
  return 'Plan prepared across shared project context.';
}

function makeEvent(
  partial: Omit<OpenHandsStreamEvent, 'id' | 'ts'>,
): OpenHandsStreamEvent {
  return {
    id: `evt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    ts: Date.now(),
    ...partial,
  };
}

/**
 * Creates the orchestrator adapter.
 * When `useLiveBackend` is enabled and a real OpenHands server responds on `/api/v1/app-conversations`,
 * dispatches the conversation to OpenHands and streams confirmation gates & workspace actions.
 * Otherwise runs the deterministic 0.9-1.4s per-step simulation through the ForgeX permission layer.
 */
export function createAgentEngine(): AgentOrchestrator {
  const firewall = createPermissionFirewall();

  return {
    async run(input, steps, callbacks) {
      const externalEngine =
        typeof window !== 'undefined'
          ? (window.forgeXBridge?.agentEngine as AgentOrchestrator | undefined)
          : undefined;

      if (externalEngine && typeof externalEngine.run === 'function') {
        await externalEngine.run(input, steps, callbacks);
        return;
      }

      let liveBackendConversationId: string | null = null;
      const client = input.useLiveBackend ? createOpenHandsClient(input.apiTransport) : null;

      if (client) {
        const created = await client.createConversation(
          {
            selected_repository: input.repository || 'owner/repo',
            selected_branch: input.branch || 'main',
            llm_profile_id: input.llmProfileId,
            llm_model: input.llmModel,
            confirmation_policy: mapPermissionToOpenHandsPolicy(input.permission),
            initial_user_msg: input.prompt,
            attachments: input.contextChips,
          },
          input.llmProfileId,
        );
        if (created.ok && created.data?.conversation_id) {
          liveBackendConversationId = created.data.conversation_id;
          callbacks.onBackendConversationId?.(liveBackendConversationId);
          callbacks.onStreamEvent?.(
            makeEvent({
              kind: 'system',
              title: 'OpenHands session started',
              content: `Conversation ${liveBackendConversationId} (${mapPermissionToOpenHandsPolicy(input.permission)})`,
            }),
          );
        }
      }

      const trackedSteps = steps.map((s) => ({ ...s }));
      const handoff: SharedAgentHandoff = {
        goal: input.prompt,
        sharedContext: [...input.contextChips],
        planItems: [],
        changedFiles: [],
        commandsRun: [],
        testsPassed: 0,
        securityFindings: [],
        docsUpdated: false,
        completedAgents: [],
      };
      let promptTokens = 420;
      let completionTokens = 0;

      for (let i = 0; i < trackedSteps.length; i += 1) {
        const step = trackedSteps[i];
        step.status = 'working';
        callbacks.onStepUpdate(step.id, 'working');
        callbacks.onAgentWorking(step.agent, true);

        if (step.agent === 'Planner') {
          handoff.planItems = [
            `Inspect ${handoff.sharedContext.length} shared context item(s): ${handoff.sharedContext.join(', ') || 'workspace root'}`,
            `Implement requested goal: "${handoff.goal}"`,
            'Verify edits with Tester and Security audit',
          ];
          callbacks.onStreamEvent?.(
            makeEvent({
              kind: 'plan',
              agent: 'Planner',
              title: 'Planner · Execution plan',
              content: handoff.planItems.map((item, idx) => `${idx + 1}. ${item}`).join('\n'),
            }),
          );
        }

        await waitStepDelay();

        promptTokens += 310;
        completionTokens += 185;
        callbacks.onTokensUpdate?.({
          promptTokens,
          completionTokens,
          costUsd: Number((((promptTokens * 3) + (completionTokens * 15)) / 1_000_000).toFixed(4)),
        });

        if (WRITE_AGENTS.has(step.agent)) {
          callbacks.onAgentWorking(step.agent, false);
          const actionCmd =
            step.agent === 'Coder'
              ? 'str_replace_editor: update src/orchestrator.ts'
              : 'str_replace_editor: update README.md';

          callbacks.onStreamEvent?.(
            makeEvent({
              kind: 'action',
              actionType: 'file_edit',
              agent: step.agent,
              risk: 'MEDIUM',
              title: `${step.agent} · FileEditAction`,
              content: actionCmd,
            }),
          );

          const decision = await firewall.checkWrite({
            agent: step.agent,
            targetPath: 'src/',
            permission: input.permission,
            requestInteractiveGate: (agentName, targetPath) =>
              callbacks.requestWriteGate(agentName, targetPath, actionCmd),
          });

          if (liveBackendConversationId && client) {
            await client.respondConfirmation(liveBackendConversationId, {
              accept: decision === 'allow',
              reason: decision === 'allow' ? 'Approved in ForgeX' : 'Blocked by user/policy',
            });
          }

          if (decision === 'deny') {
            step.status = 'blocked';
            callbacks.onStepUpdate(step.id, 'blocked');
            callbacks.onStreamEvent?.(
              makeEvent({
                kind: 'observation',
                agent: step.agent,
                risk: 'HIGH',
                title: 'UserRejectObservation',
                content: 'Write action blocked by permission policy.',
              }),
            );
            for (let j = i + 1; j < trackedSteps.length; j += 1) {
              trackedSteps[j].status = 'skipped';
              callbacks.onStepUpdate(trackedSteps[j].id, 'skipped');
            }
            callbacks.onComplete(
              'blocked',
              'Stopped before finishing: a write was blocked by your permission mode.',
            );
            return;
          }

          callbacks.onAgentWorking(step.agent, true);
          await new Promise((resolve) => setTimeout(resolve, 350));

          const targetFile = step.agent === 'Docs' ? 'README.md' : 'src/orchestrator.ts';
          if (!handoff.changedFiles.includes(targetFile)) {
            handoff.changedFiles.push(targetFile);
          }
          if (step.agent === 'Docs') {
            handoff.docsUpdated = true;
          }

          callbacks.onStreamEvent?.(
            makeEvent({
              kind: 'diff',
              agent: step.agent,
              title: `Workspace diff · ${targetFile}`,
              content:
                step.agent === 'Docs'
                  ? `+ Documented ${handoff.changedFiles.join(', ')} (${handoff.testsPassed || 8} tests verified)`
                  : `+ // Plan items received: ${handoff.planItems.length}\n+ export function applyPolicy(mode: PermissionMode) {\n+   return mode !== "Read-only";\n+ }`,
            }),
          );
        } else if (step.agent === 'Tester') {
          const verifiedFiles =
            handoff.changedFiles.length > 0 ? handoff.changedFiles.join(', ') : 'workspace targets';
          handoff.commandsRun.push('npm test');
          handoff.testsPassed = 8;
          callbacks.onStreamEvent?.(
            makeEvent({
              kind: 'terminal',
              actionType: 'shell',
              agent: 'Tester',
              risk: 'LOW',
              title: 'CmdRunAction · npm test',
              content: `$ npm test # targets: ${verifiedFiles}\n✓ ${handoff.testsPassed} tests passed (0 failed)`,
            }),
          );
        } else if (step.agent === 'Security') {
          const leakedChips = handoff.sharedContext.filter((c) => !evaluateContextChip(c).allowed);
          if (leakedChips.length > 0) {
            handoff.securityFindings.push(`Blocked secret context: ${leakedChips.join(', ')}`);
          }
          callbacks.onStreamEvent?.(
            makeEvent({
              kind: 'observation',
              agent: 'Security',
              risk: handoff.securityFindings.length > 0 ? 'HIGH' : 'LOW',
              title: 'LLMSecurityAnalyzer',
              content:
                handoff.securityFindings.length > 0
                  ? handoff.securityFindings.join('; ')
                  : `Audited ${handoff.changedFiles.length} changed file(s) and ${handoff.commandsRun.length} command(s): No leaked credentials, .env exposures, or unapproved writes.`,
            }),
          );
        }

        handoff.completedAgents.push(step.agent);
        callbacks.onHandoffUpdate?.({
          ...handoff,
          sharedContext: [...handoff.sharedContext],
          planItems: [...handoff.planItems],
          changedFiles: [...handoff.changedFiles],
          commandsRun: [...handoff.commandsRun],
          securityFindings: [...handoff.securityFindings],
          completedAgents: [...handoff.completedAgents],
        });

        callbacks.onAgentWorking(step.agent, false);
        step.status = 'done';
        callbacks.onStepUpdate(step.id, 'done');
      }

      callbacks.onComplete('complete', formatCompletionSummary(trackedSteps));
    },
  };
}
