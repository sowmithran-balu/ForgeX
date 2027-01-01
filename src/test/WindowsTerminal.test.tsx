// @vitest-environment node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import WebSocket from 'ws';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { createPtyHost } = require('../../scripts/ptyHost.cjs');
const {
  discoverClonedRepos,
  listWorkspaceTree,
  getReposDetailedStatus,
} = require('../../scripts/workspaceBridge.cjs');

function stripAnsi(input: string): string {
  return input
    .replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, '')
    .replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g, '');
}

async function connectWsClient(
  wsUrl: string,
  sessionId: string,
  clientId: string,
  kind: 'forgex' | 'wt',
) {
  const url = `${wsUrl}?sessionId=${encodeURIComponent(sessionId)}&clientId=${encodeURIComponent(clientId)}&kind=${kind}&cols=120&rows=30`;
  const ws = new WebSocket(url);
  const messages: Record<string, unknown>[] = [];
  let outputBuffer = '';

  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('WS connect timeout')), 5000);
    ws.on('message', (raw) => {
      const msg = JSON.parse(String(raw)) as Record<string, unknown>;
      messages.push(msg);
      if (msg.type === 'ready') {
        if (typeof msg.replay === 'string') outputBuffer += msg.replay;
        clearTimeout(timer);
        resolve();
      } else if (msg.type === 'data' && typeof msg.data === 'string') {
        outputBuffer += msg.data;
      }
    });
    ws.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });

  const waitForOutput = async (needle: string, timeoutMs = 20_000) => {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      if (stripAnsi(outputBuffer).includes(needle)) return stripAnsi(outputBuffer);
      await new Promise((r) => setTimeout(r, 80));
    }
    throw new Error(
      `Timed out waiting for "${needle}". Captured tail:\n${stripAnsi(outputBuffer).slice(-1200)}`,
    );
  };

  return {
    ws,
    messages,
    getOutput: () => stripAnsi(outputBuffer),
    clearOutput: () => {
      outputBuffer = '';
    },
    sendData: (data: string) => ws.send(JSON.stringify({ type: 'data', data })),
    resize: (cols: number, rows: number) =>
      ws.send(JSON.stringify({ type: 'resize', cols, rows })),
    lock: (acquire: boolean) => ws.send(JSON.stringify({ type: 'lock', acquire })),
    waitForOutput,
  };
}

describe('Native Windows ConPTY Shared Terminal & Cloned Repos', () => {
  const ptyHost = createPtyHost({ initialDir: process.cwd() });
  let wsUrl = '';
  let tempSandboxDir = '';

  beforeAll(async () => {
    wsUrl = await ptyHost.startStandaloneWsServer();
    tempSandboxDir = fs.mkdtempSync(path.join(os.tmpdir(), 'forgex-conpty-'));
  });

  afterAll(() => {
    ptyHost.closeAll();
    fs.rmSync(tempSandboxDir, { recursive: true, force: true });
  });

  it('discovers all cloned repositories cleanly and lists fast scoped trees', async () => {
    const repos = discoverClonedRepos(process.cwd());
    expect(repos.length).toBeGreaterThanOrEqual(1);
    expect(repos[0].name).toBe('ForgeX');

    const integrationsDir = path.join(process.cwd(), 'integrations');
    if (fs.existsSync(integrationsDir)) {
      expect(repos.length).toBeGreaterThan(5);
      const sample = repos.find((r: { id: string }) => r.id !== 'root');
      expect(sample).toBeDefined();
      const tree = listWorkspaceTree(sample.path);
      expect(tree.ok).toBe(true);
      expect(tree.nodes.length).toBeGreaterThan(0);

      const statuses = await getReposDetailedStatus(process.cwd());
      expect(statuses.length).toBe(repos.length);
    }
  }, 15_000);

  it('executes native Windows PowerShell commands, piping, chaining, resize, Ctrl+C, interactive input, and bidirectional shared ForgeX + wt.exe file sync', async () => {
    const session = ptyHost.createSession({
      cwd: process.cwd(),
      shell: 'powershell',
      cols: 120,
      rows: 30,
    });
    expect(session.ok).toBe(true);
    expect(session.pid).toBeGreaterThan(0);

    const forgexClient = await connectWsClient(wsUrl, session.sessionId, 'forgex-1', 'forgex');
    const wtClient = await connectWsClient(wsUrl, session.sessionId, 'wt-1', 'wt');

    // Verify both clients are attached to the exact same shell PID
    const info = ptyHost.getSessionInfo(session.sessionId);
    expect(info.pid).toBe(session.pid);
    expect(info.clients.length).toBe(2);

    // Wait for initial PowerShell prompt before typing
    await forgexClient.waitForOutput('PS ');

    // 1. Native Windows commands, pipeline, redirection, env vars, and CMD && chaining
    forgexClient.clearOutput();
    wtClient.clearOutput();
    forgexClient.sendData(
      'Write-Output ("EXEC_" + "POL:" + (Get-ExecutionPolicy)); Write-Output ("GCI_" + "COUNT:" + (Get-ChildItem | Measure-Object).Count); git status -sb; Write-Output ("PATH_" + "LEN:" + $env:PATH.Length); Write-Output ("NODE_" + "VER:" + (node -v)); Write-Output ("PY_" + "VER:" + (python --version 2>&1)); ipconfig | Select-String "Windows IP" | Select-Object -First 1; cmd /c "echo CHAIN_1 && echo CHAIN_2"; Write-Output ("STEP1_" + "DONE")\r',
    );
    await wtClient.waitForOutput('STEP1_DONE');
    const out1 = wtClient.getOutput();
    expect(out1).toContain('EXEC_POL:');
    expect(out1).toContain('GCI_COUNT:');
    expect(out1).toContain('NODE_VER:v26.');
    expect(out1).toContain('PY_VER:Python 3.');
    expect(out1).toContain('CHAIN_1');

    // 2. Get-Process, Get-Service, winget check
    forgexClient.clearOutput();
    forgexClient.sendData(
      'Write-Output ("PROC_" + "PID:" + (Get-Process -Id $PID).Id); Write-Output ("SVC_" + "NAME:" + (Get-Service | Select-Object -First 1).Name); Write-Output ("WIN" + "GET:" + (Get-Command winget).Name)\r',
    );
    await forgexClient.waitForOutput('WINGET:winget.exe');
    expect(forgexClient.getOutput()).toContain(`PROC_PID:${session.pid}`);

    // 3. Terminal resize propagates to ConPTY
    forgexClient.resize(135, 38);
    await new Promise((r) => setTimeout(r, 200));
    forgexClient.clearOutput();
    forgexClient.sendData(
      'Write-Output ("CONPTY_" + "SIZE:" + $Host.UI.RawUI.WindowSize.Width + "x" + $Host.UI.RawUI.WindowSize.Height)\r',
    );
    await forgexClient.waitForOutput('CONPTY_SIZE:135x38');

    // 4. Interactive keyboard prompt + Ctrl+C interrupt on long-running process
    wtClient.clearOutput();
    forgexClient.clearOutput();
    wtClient.sendData(
      'node -e "process.stdout.write(\'ENTER_\'+\'NAME:\'); process.stdin.once(\'data\', d => { console.log(\'GOT_\'+d.toString().trim()); setInterval(() => {}, 1000); });"\r',
    );
    await forgexClient.waitForOutput('ENTER_NAME:');
    forgexClient.sendData('ForgeXUser\r');
    await wtClient.waitForOutput('GOT_ForgeXUser');

    // Interrupt running Node process with Ctrl+C (\x03)
    forgexClient.sendData('\x03');
    await new Promise((r) => setTimeout(r, 400));
    forgexClient.clearOutput();
    wtClient.clearOutput();
    forgexClient.sendData('Write-Output ("AFTER_CTRL_" + "C_OK")\r');
    await wtClient.waitForOutput('AFTER_CTRL_C_OK');

    // 5. Input arbitration lock: when ForgeX locks input, wt.exe input is rejected cleanly
    forgexClient.lock(true);
    await new Promise((r) => setTimeout(r, 120));
    wtClient.sendData('Write-Output "SHOULD_NOT_RUN"\r');
    await new Promise((r) => setTimeout(r, 150));
    const rejected = wtClient.messages.some((m) => m.type === 'input-rejected');
    expect(rejected).toBe(true);
    forgexClient.lock(false);

    // 6. Bidirectional file creation between wt.exe and ForgeX explorer
    const fileFromWt = path.join(tempSandboxDir, 'created-in-wt.txt');
    const fileFromFx = path.join(tempSandboxDir, 'created-in-forgex.txt');

    wtClient.clearOutput();
    forgexClient.clearOutput();
    wtClient.sendData(
      `Set-Content -Path '${fileFromWt}' -Value 'hello-from-wt'; Write-Output ('WT_FILE_' + 'WRITTEN')\r`,
    );
    await forgexClient.waitForOutput('WT_FILE_WRITTEN');
    expect(fs.existsSync(fileFromWt)).toBe(true);
    const treeCheck = listWorkspaceTree(tempSandboxDir, { workspaceRoot: tempSandboxDir });
    expect(treeCheck.files).toContain('created-in-wt.txt');

    forgexClient.sendData(
      `Set-Content -Path '${fileFromFx}' -Value ('hello-' + 'from-forgex'); Write-Output ('FX_FILE_' + 'WRITTEN')\r`,
    );
    await wtClient.waitForOutput('FX_FILE_WRITTEN');
    wtClient.clearOutput();
    wtClient.sendData(`Get-Content '${fileFromFx}'\r`);
    await wtClient.waitForOutput('hello-from-forgex');

    forgexClient.ws.close();
    wtClient.ws.close();
  }, 45_000);
});
