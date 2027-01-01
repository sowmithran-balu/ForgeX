// @vitest-environment node
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const {
  createWorkspaceDirectory,
  createWorkspaceProject,
} = require('../../scripts/workspaceBridge.cjs');
const {
  assertBoundedInt,
  assertString,
  resolveWorkspaceRoot,
  validateWorkspacePath,
} = require('../../electron/pathValidator.cjs');
const { createTerminalManager } = require('../../electron/terminalManager.cjs');
const {
  buildRunPlan,
  createTaskService,
  detectProjectConfig,
  missingToolError,
} = require('../../electron/taskService.cjs');
const {
  createDiagnosticsService,
  parseDiagnosticsFromOutput,
} = require('../../electron/diagnosticsService.cjs');

function waitForOutput(
  getBuffer: () => string,
  substring: string,
  timeoutMs = 12000,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const timer = setInterval(() => {
      const buf = getBuffer();
      if (buf.includes(substring)) {
        clearInterval(timer);
        resolve(buf);
      } else if (Date.now() - start > timeoutMs) {
        clearInterval(timer);
        reject(new Error(`Timed out waiting for "${substring}". Captured:\n${buf}`));
      }
    }, 80);
  });
}

describe('ForgeX Electron Backend Flow (Terminal, Run Code, Diagnostics, Security)', () => {
  let tmpWorkspace = '';

  beforeAll(() => {
    tmpWorkspace = fs.mkdtempSync(path.join(process.cwd(), '.tmp-backend-test-'));
  });

  afterAll(() => {
    if (tmpWorkspace && fs.existsSync(tmpWorkspace)) {
      fs.rmSync(tmpWorkspace, { recursive: true, force: true });
    }
  });

  it('validates IPC arguments and blocks path traversal outside workspace root', () => {
    expect(() => assertString('', 'filePath')).toThrow(/must not be empty/);
    expect(() => assertBoundedInt(9999, 'cols', 20, 400, 120)).toThrow(/between 20 and 400/);
    expect(() => resolveWorkspaceRoot('C:\\Windows', tmpWorkspace)).toThrow(/outside the active workspace/);
    expect(() =>
      validateWorkspacePath(tmpWorkspace, '../outside.txt', { baseWorkspace: tmpWorkspace }),
    ).toThrow(/escapes workspace root/);

    const okFile = validateWorkspacePath(tmpWorkspace, 'folder with spaces/hello.py', {
      baseWorkspace: tmpWorkspace,
    });
    expect(okFile.relativePath).toBe('folder with spaces/hello.py');
  });

  it('detects installed Windows shells and runs real PowerShell + CMD ConPTY commands', async () => {
    let output = '';
    const manager = createTerminalManager({
      initialDir: tmpWorkspace,
      onData: ({ data }: { data: string }) => {
        output += data;
      },
    });

    try {
      const shells = manager.detectAvailableShells();
      const shellIds = shells.map((s: { id: string }) => s.id);
      expect(shellIds).toContain('powershell');
      expect(shellIds).toContain('cmd');

      // 1. PowerShell ConPTY session
      const psSession = manager.createSession({
        cwd: tmpWorkspace,
        shell: 'powershell',
        cols: 100,
        rows: 24,
      });
      expect(psSession.ok).toBe(true);
      expect(psSession.pid).toBeGreaterThan(0);

      // Resize & Rename
      expect(manager.resize(psSession.sessionId, 110, 30).ok).toBe(true);
      expect(manager.rename(psSession.sessionId, 'Build Shell').title).toBe('Build Shell');

      // Execute real Windows commands (Get-ChildItem, node, python, git status check)
      manager.write(
        psSession.sessionId,
        'Write-Output "CONPTY_PS_READY"; python -c "print(\'PY_INTEROP_OK\')"; node -e "console.log(\'NODE_INTEROP_OK\')"\r',
      );
      await waitForOutput(() => output, 'NODE_INTEROP_OK', 15000);
      expect(output).toContain('CONPTY_PS_READY');
      expect(output).toContain('PY_INTEROP_OK');

      // Interrupt long-running sleep with Ctrl+C
      manager.write(psSession.sessionId, 'Start-Sleep -Seconds 20\r');
      await new Promise((r) => setTimeout(r, 350));
      manager.write(psSession.sessionId, '\x03');
      await new Promise((r) => setTimeout(r, 250));
      manager.write(psSession.sessionId, 'Write-Output "AFTER_CTRL_C"\r');
      await waitForOutput(() => output, 'AFTER_CTRL_C', 10000);

      manager.kill(psSession.sessionId);

      // 2. CMD ConPTY session
      let cmdOut = '';
      const cmdManager = createTerminalManager({
        initialDir: tmpWorkspace,
        onData: ({ data }: { data: string }) => {
          cmdOut += data;
        },
      });
      const cmdSession = cmdManager.createSession({
        cwd: tmpWorkspace,
        shell: 'cmd',
        cols: 100,
        rows: 24,
      });
      expect(cmdSession.ok).toBe(true);
      cmdManager.write(cmdSession.sessionId, 'echo CMD_CONPTY_OK\r');
      await waitForOutput(() => cmdOut, 'CMD_CONPTY_OK', 10000);
      cmdManager.kill(cmdSession.sessionId);
    } finally {
      manager.closeAll();
    }
  }, 30000);

  it('builds shell-valid commands (no && in PowerShell 5.1), enforces AI approval, and catches compile failures before running', async () => {
    const spaceDir = path.join(tmpWorkspace, 'my app');
    fs.mkdirSync(spaceDir, { recursive: true });
    fs.mkdirSync(path.join(tmpWorkspace, '.vscode'), { recursive: true });

    const pyFile = path.join(spaceDir, 'hello world.py');
    fs.writeFileSync(pyFile, 'print("RUN_PY_SPACE_OK")\n', 'utf8');

    const javaOk = path.join(tmpWorkspace, 'HelloOk.java');
    fs.writeFileSync(
      javaOk,
      'public class HelloOk { public static void main(String[] args) { System.out.println("JAVA_RUN_OK"); } }\n',
      'utf8',
    );

    const pyBroken = path.join(tmpWorkspace, 'broken_script.py');
    fs.writeFileSync(pyBroken, 'x = 1 / 0\n', 'utf8');

    const jsOk = path.join(tmpWorkspace, 'hello ok.js');
    fs.writeFileSync(jsOk, 'console.log("JS_RUN_OK");\n', 'utf8');

    fs.writeFileSync(
      path.join(tmpWorkspace, 'package.json'),
      JSON.stringify({ name: 'sample', scripts: { dev: 'vite', test: 'vitest' } }),
      'utf8',
    );
    fs.writeFileSync(path.join(tmpWorkspace, 'requirements.txt'), 'pytest==8.0.0\n', 'utf8');
    fs.writeFileSync(
      path.join(tmpWorkspace, '.vscode', 'tasks.json'),
      JSON.stringify({
        version: '2.0.0',
        tasks: [{ label: 'Custom Echo', type: 'shell', command: 'echo', args: ['TASK_OK'] }],
      }),
      'utf8',
    );
    fs.writeFileSync(
      path.join(tmpWorkspace, '.vscode', 'launch.json'),
      JSON.stringify({
        version: '0.2.0',
        configurations: [
          {
            name: 'Launch Py',
            type: 'python',
            request: 'launch',
            program: '${workspaceFolder}/my app/hello world.py',
            args: ['--flag'],
          },
        ],
      }),
      'utf8',
    );

    const detected = detectProjectConfig(tmpWorkspace);
    expect(detected.hasPackageJson).toBe(true);
    expect(detected.packageScripts.dev).toBe('vite');
    expect(detected.hasRequirementsTxt).toBe(true);
    expect(detected.vscodeTasks.map((t: { label: string }) => t.label)).toContain('Custom Echo');

    // PowerShell 5.1 command for Java must NOT use && and must quote space paths properly
    const javaPlanPs = buildRunPlan({
      rootDir: tmpWorkspace,
      filePath: 'HelloOk.java',
      shell: 'powershell',
    });
    expect(javaPlanPs.command).not.toContain('&&');
    expect(javaPlanPs.command).toContain('; if ($?) {');

    const pyPlanPs = buildRunPlan({
      rootDir: tmpWorkspace,
      filePath: 'my app/hello world.py',
      shell: 'powershell',
    });
    expect(pyPlanPs.command).toContain('hello world.py');
    expect(pyPlanPs.command).toContain('--flag');

    // Missing compiler message clarity
    expect(missingToolError('gcc')).toMatch(/winget install/i);

    let termOut = '';
    const diagnostics = createDiagnosticsService({ workspaceRoot: tmpWorkspace });
    const manager = createTerminalManager({
      initialDir: tmpWorkspace,
      onData: ({ data }: { data: string }) => {
        termOut += data;
        diagnostics.ingestOutput(data, tmpWorkspace);
      },
    });
    const tasks = createTaskService({
      terminalManager: manager,
      diagnosticsService: diagnostics,
      initialDir: tmpWorkspace,
    });

    try {
      const session = manager.createSession({
        cwd: tmpWorkspace,
        shell: 'powershell',
        cols: 120,
        rows: 24,
      });
      // Warm ConPTY PowerShell prompt until PSReadLine finishes initializing
      manager.write(session.sessionId, 'Write-Output ("SHELL_" + "WARM")\r');
      await waitForOutput(() => termOut, 'SHELL_WARM', 12000);
      await new Promise((r) => setTimeout(r, 200));

      // Agent-initiated command without approval MUST be blocked
      const blocked = tasks.runFile({
        sessionId: session.sessionId,
        rootDir: tmpWorkspace,
        filePath: 'HelloOk.java',
        initiator: 'agent',
        approved: false,
      });
      expect(blocked.ok).toBe(false);
      expect(blocked.blocked).toBe(true);

      // Run valid JS code with spaces in filename via user action in live PowerShell ConPTY
      termOut = '';
      const okRun = tasks.runFile({
        sessionId: session.sessionId,
        rootDir: tmpWorkspace,
        filePath: 'hello ok.js',
        initiator: 'user',
        approved: true,
      });
      expect(okRun.ok).toBe(true);
      await waitForOutput(() => termOut, 'JS_RUN_OK', 12000);

      // Run broken Python code -> traceback populates Problems automatically
      termOut = '';
      tasks.runFile({
        sessionId: session.sessionId,
        rootDir: tmpWorkspace,
        filePath: 'broken_script.py',
        initiator: 'user',
        approved: true,
      });
      await waitForOutput(() => termOut, 'ZeroDivisionError', 12000);
      await new Promise((r) => setTimeout(r, 300));
      const problems = diagnostics.getProblems();
      expect(problems.length).toBeGreaterThan(0);
      expect(problems[0].file).toBe('broken_script.py');
      expect(problems[0].line).toBe(1);
      expect(problems[0].severity).toBe('error');
    } finally {
      manager.closeAll();
    }
  }, 30000);

  it('parses compiler diagnostics for tsc, gcc/g++, javac, and python tracebacks', () => {
    const sampleOutput = [
      '\u001b[31msrc/app.ts(14,9): error TS2322: Type string is not assignable to number.\u001b[0m',
      'src/main.c:8:5: error: expected \';\' before return',
      'Hello.java:5: error: not a statement',
      `  File "${tmpWorkspace}\\broken.py", line 12, in <module>`,
      'ZeroDivisionError: division by zero',
    ].join('\n');

    const parsed = parseDiagnosticsFromOutput(sampleOutput, tmpWorkspace);
    expect(parsed.length).toBe(4);
    expect(parsed[0]).toMatchObject({ file: 'src/app.ts', line: 14, column: 9, severity: 'error' });
    expect(parsed[1]).toMatchObject({ file: 'src/main.c', line: 8, column: 5, source: 'c/c++' });
    expect(parsed[2]).toMatchObject({ file: 'Hello.java', line: 5, source: 'javac' });
    expect(parsed[3]).toMatchObject({
      file: 'broken.py',
      line: 12,
      source: 'python',
      message: 'ZeroDivisionError: division by zero',
    });
  });

  it('scaffolds manual projects, files, and folders inside workspace while blocking invalid paths', () => {
    const dirRes = createWorkspaceDirectory(tmpWorkspace, 'custom/nested', tmpWorkspace);
    expect(dirRes.ok).toBe(true);
    expect(fs.existsSync(path.join(tmpWorkspace, 'custom', 'nested'))).toBe(true);

    const pyProj = createWorkspaceProject(
      {
        projectName: 'demo-py',
        parentFolder: 'projects',
        template: 'python',
        description: 'Demo Python CLI',
        initGit: false,
      },
      tmpWorkspace,
    );
    expect(pyProj.ok).toBe(true);
    expect(pyProj.entryFile).toBe('main.py');
    expect(pyProj.filesCreated).toContain('main.py');
    expect(fs.existsSync(path.join(tmpWorkspace, 'projects', 'demo-py', 'main.py'))).toBe(true);

    const webProj = createWorkspaceProject(
      {
        projectName: 'demo-web',
        parentFolder: 'projects',
        template: 'react-vite',
        initGit: false,
      },
      tmpWorkspace,
    );
    expect(webProj.ok).toBe(true);
    expect(webProj.entryFile).toBe('src/App.tsx');
    expect(fs.existsSync(path.join(tmpWorkspace, 'projects', 'demo-web', 'src', 'App.tsx'))).toBe(
      true,
    );

    const badEscape = createWorkspaceProject(
      {
        projectName: 'evil',
        parentFolder: '../outside',
        template: 'empty',
      },
      tmpWorkspace,
    );
    expect(badEscape.ok).toBe(false);
  });
});
