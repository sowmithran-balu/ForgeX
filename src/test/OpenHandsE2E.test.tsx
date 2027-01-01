// @vitest-environment node
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createOpenHandsClient } from '../api/openhandsClient';
import { buildPlannedSteps, createAgentEngine } from '../engine/agentEngine';

const require = createRequire(import.meta.url);
const { createSecretsStore } = require('../../electron/secretsStore.cjs');
const { createBackendManager } = require('../../electron/backendManager.cjs');
const { createProxyClient } = require('../../electron/proxyClient.cjs');

describe('OpenHands Real Local Server E2E Integration', () => {
  let server: http.Server;
  let port = 0;
  let tempDir = '';
  let confirmationCalls: { accept: boolean; reason?: string }[] = [];
  let savedSettingsBodies: Record<string, unknown>[] = [];
  let createdPrTitle = '';

  beforeAll(async () => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'forgex-e2e-'));

    server = http.createServer(async (req, res) => {
      const url = new URL(req.url || '/', `http://127.0.0.1:${port}`);
      const chunks: Buffer[] = [];
      for await (const c of req) chunks.push(c as Buffer);
      const rawBody = Buffer.concat(chunks).toString('utf8');
      const body = rawBody ? JSON.parse(rawBody) : undefined;

      res.setHeader('Content-Type', 'application/json');

      if (url.pathname === '/health' || url.pathname === '/ready') {
        res.end(JSON.stringify({ status: 'ok', ok: true }));
        return;
      }
      if (url.pathname === '/server_info') {
        res.end(JSON.stringify({ version: '1.55.0-e2e' }));
        return;
      }
      if (url.pathname === '/api/options/models') {
        res.end(
          JSON.stringify({
            models: ['openhands/claude-sonnet-4-5-20250929', 'openai/gpt-4.1'],
          }),
        );
        return;
      }
      if (url.pathname === '/api/settings' && req.method === 'POST') {
        savedSettingsBodies.push(body);
        res.end(JSON.stringify({ ok: true, message: 'Validated' }));
        return;
      }
      if (url.pathname === '/api/v1/app-conversations' && req.method === 'POST') {
        res.end(
          JSON.stringify({
            conversation_id: 'oh-conv-e2e-1',
            title: body?.initial_user_msg || 'Task',
            status: 'RUNNING',
          }),
        );
        return;
      }
      if (url.pathname === '/api/conversations/oh-conv-e2e-1/confirmation') {
        confirmationCalls.push(body);
        res.end(JSON.stringify({ ok: true }));
        return;
      }
      if (url.pathname === '/api/v1/app-conversations/oh-conv-e2e-1/git/diff') {
        res.end(
          JSON.stringify({
            diff: 'diff --git a/src/app.ts b/src/app.ts\n+console.log("ok");',
          }),
        );
        return;
      }
      if (url.pathname === '/api/conversations/oh-conv-e2e-1/git/pr') {
        createdPrTitle = body?.title || '';
        res.end(
          JSON.stringify({
            ok: true,
            number: 42,
            url: 'https://github.com/owner/repo/pull/42',
          }),
        );
        return;
      }
      res.statusCode = 404;
      res.end(JSON.stringify({ error: 'Not found' }));
    });

    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        port = typeof addr === 'object' && addr ? addr.port : 0;
        resolve();
      });
    });
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('stores LLM key encrypted, checks backend health, saves settings, runs task, approves gated write, and creates PR', async () => {
    const secretsStore = createSecretsStore({ userDataDir: tempDir, safeStorage: null });
    const events: unknown[] = [];
    const backendManager = createBackendManager({
      secretsStore,
      onEvent: (e: unknown) => events.push(e),
    });

    backendManager.updateConfig({ mode: 'remote', remoteUrl: `http://127.0.0.1:${port}` });
    const proxyClient = createProxyClient({
      backendManager,
      secretsStore,
      onWsEvent: () => { },
    });

    // 1. Save LLM key & verify encryption + redaction
    const rawLlmKey = 'sk-e2e-secret-llm-key-987654';
    const masked = secretsStore.setLlmKey('profile-default', rawLlmKey);
    expect(masked).toBe('sk-••••7654');
    const vaultRaw = fs.readFileSync(path.join(tempDir, 'forgex-vault.enc.json'), 'utf8');
    expect(vaultRaw).not.toContain(rawLlmKey);
    expect(secretsStore.redactSecrets(`Failed with ${rawLlmKey}`)).toBe('Failed with [REDACTED]');

    // 2. Check health against live local server
    const health = await backendManager.checkHealth();
    expect(health.ok).toBe(true);
    expect(health.serverVersion).toBe('1.55.0-e2e');

    // 3. Drive typed client through main-process proxyClient (injecting LLM key in main process)
    const client = createOpenHandsClient({
      request: (req) => proxyClient.apiRequest(req),
    });

    const models = await client.getSupportedModels();
    expect(models.ok).toBe(true);
    expect(models.data?.models).toContain('openhands/claude-sonnet-4-5-20250929');

    const saveRes = await client.saveSettings(
      {
        llm_model: 'openhands/claude-sonnet-4-5-20250929',
        confirmation_mode: true,
        security_analyzer: 'llm',
      },
      'profile-default',
    );
    expect(saveRes.ok).toBe(true);
    expect(savedSettingsBodies[0].llm_api_key).toBe(rawLlmKey);

    // 4. Run task end-to-end with Default confirmation gate approved
    const engine = createAgentEngine();
    const steps = buildPlannedSteps({
      prompt: 'Implement rate limit in src/',
      contextChips: ['@src/'],
      permission: 'Default',
      agentSelection: 'Auto',
      branch: 'main',
    });

    let gatePrompt = '';
    let finalStatus = '';
    let backendConvId = '';

    await engine.run(
      {
        prompt: 'Implement rate limit in src/',
        contextChips: ['@src/'],
        permission: 'Default',
        agentSelection: 'Auto',
        branch: 'main',
        llmProfileId: 'profile-default',
        llmModel: 'openhands/claude-sonnet-4-5-20250929',
        useLiveBackend: true,
        apiTransport: { request: (req) => proxyClient.apiRequest(req) },
      },
      steps,
      {
        onBackendConversationId: (id) => {
          backendConvId = id;
        },
        onStepUpdate: () => { },
        onAgentWorking: () => { },
        requestWriteGate: async (agent, target) => {
          gatePrompt = `${agent} -> ${target}`;
          return 'allow';
        },
        onComplete: (status) => {
          finalStatus = status;
        },
      },
    );

    expect(backendConvId).toBe('oh-conv-e2e-1');
    expect(gatePrompt).toBe('Coder -> src/');
    expect(confirmationCalls.length).toBe(1);
    expect(confirmationCalls[0].accept).toBe(true);
    expect(finalStatus).toBe('complete');

    // 5. Inspect diff and create PR
    const diffRes = await client.getGitDiff(backendConvId);
    expect(diffRes.ok).toBe(true);
    expect(diffRes.data?.diff).toContain('diff --git');

    const prRes = await client.createPullRequest(backendConvId, {
      provider: 'github',
      title: 'Add rate limit',
      body: 'Automated by ForgeX',
    });
    expect(prRes.ok).toBe(true);
    expect(prRes.data?.number).toBe(42);
    expect(createdPrTitle).toBe('Add rate limit');
  }, 15000);
});
