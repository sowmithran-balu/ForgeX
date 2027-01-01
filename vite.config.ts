import { createRequire } from 'node:module';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

const require = createRequire(import.meta.url);
const {
  discoverClonedRepos,
  listWorkspaceTree,
  readWorkspaceFile,
  writeWorkspaceFile,
  createWorkspaceDirectory,
  createWorkspaceProject,
  openWorkspaceInVsCode,
  getReposDetailedStatus,
  syncAllClonedRepos,
} = require('./scripts/workspaceBridge.cjs');
const { createTerminalManager } = require('./electron/terminalManager.cjs');
const { createTaskService } = require('./electron/taskService.cjs');
const { createDiagnosticsService } = require('./electron/diagnosticsService.cjs');
const { createProjectRuntimeManager } = require('./electron/projectRuntime.cjs');

function readJsonBody(
  req: { on: (ev: string, cb: (c: Buffer) => void) => void },
): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? (JSON.parse(raw) as Record<string, unknown>) : {});
      } catch (err) {
        reject(err);
      }
    });
  });
}

function forgeXWorkspacePlugin() {
  const diagnosticsService = createDiagnosticsService({
    workspaceRoot: process.cwd(),
  });
  const terminalManager = createTerminalManager({
    initialDir: process.cwd(),
    onData: (payload: { data?: string }) => diagnosticsService.ingestOutput(payload.data),
  });
  const taskService = createTaskService({
    terminalManager,
    diagnosticsService,
    initialDir: process.cwd(),
  });
  const projectRuntime = createProjectRuntimeManager({
    terminalManager,
    workspaceRoot: process.cwd(),
  });

  return {
    name: 'forgex-workspace-bridge',
    configureServer(server: {
      httpServer: unknown;
      middlewares: {
        use: (
          path: string,
          handler: (
            req: { method?: string; url?: string; on: (ev: string, cb: (c: Buffer) => void) => void },
            res: {
              statusCode: number;
              setHeader: (k: string, v: string) => void;
              end: (body: string) => void;
            },
          ) => void,
        ) => void;
      };
    }) {
      if (server.httpServer) {
        terminalManager.attachToHttpServer(server.httpServer, '/__forgex/pty');
      }

      server.middlewares.use('/__forgex/workspace/repos', async (req, res) => {
        const parsed = new URL(req.url || '/', 'http://localhost');
        const withStatus = parsed.searchParams.get('status') === '1';
        res.setHeader('Content-Type', 'application/json');
        if (withStatus) {
          const repos = await getReposDetailedStatus(process.cwd());
          res.end(JSON.stringify({ ok: true, repos }));
        } else {
          const repos = discoverClonedRepos(process.cwd());
          res.end(JSON.stringify({ ok: true, repos }));
        }
      });

      server.middlewares.use('/__forgex/workspace/sync-repos', async (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end(JSON.stringify({ ok: false, error: 'Method not allowed' }));
          return;
        }
        const results = await syncAllClonedRepos(process.cwd());
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ ok: true, results }));
      });

      server.middlewares.use('/__forgex/workspace/files', (req, res) => {
        const parsed = new URL(req.url || '/', 'http://localhost');
        const rootDir = parsed.searchParams.get('rootDir') || undefined;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify(listWorkspaceTree(rootDir)));
      });

      server.middlewares.use('/__forgex/workspace/file', (req, res) => {
        const parsed = new URL(req.url || '/', 'http://localhost');
        const filePath = parsed.searchParams.get('path') || '';
        const rootDir = parsed.searchParams.get('rootDir') || undefined;
        res.setHeader('Content-Type', 'application/json');
        try {
          const result = readWorkspaceFile(rootDir, filePath);
          res.statusCode = result.ok ? 200 : 404;
          res.end(JSON.stringify(result));
        } catch (err) {
          res.statusCode = 403;
          res.end(
            JSON.stringify({ ok: false, error: err instanceof Error ? err.message : 'Access denied' }),
          );
        }
      });

      server.middlewares.use('/__forgex/workspace/write', async (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end(JSON.stringify({ ok: false, error: 'Method not allowed' }));
          return;
        }
        try {
          const body = await readJsonBody(req);
          const result = writeWorkspaceFile(
            typeof body.rootDir === 'string' ? body.rootDir : undefined,
            String(body.filePath || ''),
            typeof body.content === 'string' ? body.content : '',
          );
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify(result));
        } catch (err) {
          res.statusCode = 400;
          res.setHeader('Content-Type', 'application/json');
          res.end(
            JSON.stringify({ ok: false, error: err instanceof Error ? err.message : 'Write failed' }),
          );
        }
      });

      server.middlewares.use('/__forgex/workspace/create-dir', async (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end(JSON.stringify({ ok: false, error: 'Method not allowed' }));
          return;
        }
        try {
          const body = await readJsonBody(req);
          const result = createWorkspaceDirectory(
            typeof body.rootDir === 'string' ? body.rootDir : undefined,
            String(body.dirPath || ''),
          );
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify(result));
        } catch (err) {
          res.statusCode = 400;
          res.setHeader('Content-Type', 'application/json');
          res.end(
            JSON.stringify({
              ok: false,
              error: err instanceof Error ? err.message : 'Create directory failed',
            }),
          );
        }
      });

      server.middlewares.use('/__forgex/workspace/create-project', async (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end(JSON.stringify({ ok: false, error: 'Method not allowed' }));
          return;
        }
        try {
          const body = await readJsonBody(req);
          const result = createWorkspaceProject({
            rootDir: typeof body.rootDir === 'string' ? body.rootDir : undefined,
            projectName: String(body.projectName || ''),
            parentFolder: typeof body.parentFolder === 'string' ? body.parentFolder : 'projects',
            template: typeof body.template === 'string' ? body.template : 'node',
            description: typeof body.description === 'string' ? body.description : '',
            initGit: Boolean(body.initGit),
          });
          res.setHeader('Content-Type', 'application/json');
          res.statusCode = result.ok ? 200 : 400;
          res.end(JSON.stringify(result));
        } catch (err) {
          res.statusCode = 400;
          res.setHeader('Content-Type', 'application/json');
          res.end(
            JSON.stringify({
              ok: false,
              error: err instanceof Error ? err.message : 'Project creation failed',
            }),
          );
        }
      });

      server.middlewares.use('/__forgex/workspace/open-vscode', async (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end(JSON.stringify({ ok: false, error: 'Method not allowed' }));
          return;
        }
        try {
          const body = await readJsonBody(req);
          const result = openWorkspaceInVsCode(
            typeof body.rootDir === 'string' ? body.rootDir : process.cwd(),
            Array.isArray(body.orderedFiles) ? (body.orderedFiles as string[]) : [],
          );
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify(result));
        } catch (err) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json');
          res.end(
            JSON.stringify({
              ok: false,
              error: err instanceof Error ? err.message : 'Failed to launch VS Code',
            }),
          );
        }
      });

      server.middlewares.use('/__forgex/workspace/terminal/shells', (_req, res) => {
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ ok: true, shells: terminalManager.detectAvailableShells() }));
      });

      server.middlewares.use('/__forgex/workspace/terminal/session', async (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end(JSON.stringify({ ok: false, error: 'Method not allowed' }));
          return;
        }
        try {
          const body = await readJsonBody(req);
          const result = terminalManager.createSession(body);
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify(result));
        } catch (err) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ ok: false, error: err instanceof Error ? err.message : 'Error' }));
        }
      });

      server.middlewares.use('/__forgex/workspace/terminal/info', (req, res) => {
        const parsed = new URL(req.url || '/', 'http://localhost');
        const sessionId = parsed.searchParams.get('sessionId') || '';
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify(terminalManager.getSessionInfo(sessionId)));
      });

      server.middlewares.use('/__forgex/workspace/terminal/write', async (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end(JSON.stringify({ ok: false, error: 'Method not allowed' }));
          return;
        }
        try {
          const body = await readJsonBody(req);
          const result = terminalManager.write(String(body.sessionId || ''), String(body.data ?? ''));
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify(result));
        } catch (err) {
          res.statusCode = 400;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ ok: false, error: err instanceof Error ? err.message : 'Error' }));
        }
      });

      server.middlewares.use('/__forgex/workspace/terminal/resize', async (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end(JSON.stringify({ ok: false, error: 'Method not allowed' }));
          return;
        }
        try {
          const body = await readJsonBody(req);
          const result = terminalManager.resize(
            String(body.sessionId || ''),
            Number(body.cols || 120),
            Number(body.rows || 24),
          );
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify(result));
        } catch (err) {
          res.statusCode = 400;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ ok: false, error: err instanceof Error ? err.message : 'Error' }));
        }
      });

      server.middlewares.use('/__forgex/workspace/terminal/rename', async (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end(JSON.stringify({ ok: false, error: 'Method not allowed' }));
          return;
        }
        try {
          const body = await readJsonBody(req);
          const result = terminalManager.rename(String(body.sessionId || ''), String(body.title || ''));
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify(result));
        } catch (err) {
          res.statusCode = 400;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ ok: false, error: err instanceof Error ? err.message : 'Error' }));
        }
      });

      server.middlewares.use('/__forgex/workspace/terminal/restart', async (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end(JSON.stringify({ ok: false, error: 'Method not allowed' }));
          return;
        }
        try {
          const body = await readJsonBody(req);
          const result = terminalManager.restart(
            String(body.sessionId || ''),
            (body.opts as Record<string, unknown>) || {},
          );
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify(result));
        } catch (err) {
          res.statusCode = 400;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ ok: false, error: err instanceof Error ? err.message : 'Error' }));
        }
      });

      server.middlewares.use('/__forgex/workspace/terminal/close', async (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end(JSON.stringify({ ok: false, error: 'Method not allowed' }));
          return;
        }
        try {
          const body = await readJsonBody(req);
          const result = terminalManager.kill(String(body.sessionId || ''));
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify(result));
        } catch (err) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ ok: false, error: err instanceof Error ? err.message : 'Error' }));
        }
      });

      server.middlewares.use('/__forgex/workspace/terminal/open-wt', async (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end(JSON.stringify({ ok: false, error: 'Method not allowed' }));
          return;
        }
        try {
          const body = await readJsonBody(req);
          const result = terminalManager.openWindowsTerminalForSession(body);
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify(result));
        } catch (err) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ ok: false, error: err instanceof Error ? err.message : 'Error' }));
        }
      });

      server.middlewares.use('/__forgex/run/project', (req, res) => {
        const parsed = new URL(req.url || '/', 'http://localhost');
        const rootDir = parsed.searchParams.get('rootDir') || undefined;
        res.setHeader('Content-Type', 'application/json');
        try {
          res.end(JSON.stringify({ ok: true, ...taskService.detectProjectConfig(rootDir) }));
        } catch (err) {
          res.statusCode = 400;
          res.end(JSON.stringify({ ok: false, error: err instanceof Error ? err.message : 'Error' }));
        }
      });

      server.middlewares.use('/__forgex/run/file', async (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end(JSON.stringify({ ok: false, error: 'Method not allowed' }));
          return;
        }
        try {
          const body = await readJsonBody(req);
          const result = taskService.runFile(body);
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify(result));
        } catch (err) {
          res.statusCode = 400;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ ok: false, error: err instanceof Error ? err.message : 'Error' }));
        }
      });

      server.middlewares.use('/__forgex/run/rerun', async (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end(JSON.stringify({ ok: false, error: 'Method not allowed' }));
          return;
        }
        try {
          const body = await readJsonBody(req);
          const result = taskService.rerunLast(body);
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify(result));
        } catch (err) {
          res.statusCode = 400;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ ok: false, error: err instanceof Error ? err.message : 'Error' }));
        }
      });

      server.middlewares.use('/__forgex/run/stop', async (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end(JSON.stringify({ ok: false, error: 'Method not allowed' }));
          return;
        }
        try {
          const body = await readJsonBody(req);
          const result = taskService.stop({ sessionId: String(body.sessionId || '') });
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify(result));
        } catch (err) {
          res.statusCode = 400;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ ok: false, error: err instanceof Error ? err.message : 'Error' }));
        }
      });

      server.middlewares.use('/__forgex/run/project-start', async (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end(JSON.stringify({ ok: false, error: 'Method not allowed' }));
          return;
        }
        try {
          const body = await readJsonBody(req);
          const result = await projectRuntime.startOrRunProject({
            projectDir: typeof body.projectDir === 'string' ? body.projectDir : undefined,
            sessionId: typeof body.sessionId === 'string' ? body.sessionId : undefined,
            shell: typeof body.shell === 'string' ? body.shell : 'powershell',
            entryFile: typeof body.entryFile === 'string' ? body.entryFile : undefined,
            scriptName: typeof body.scriptName === 'string' ? body.scriptName : undefined,
            explicitCommand: typeof body.explicitCommand === 'string' ? body.explicitCommand : undefined,
          });
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify(result));
        } catch (err) {
          res.statusCode = 400;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ ok: false, error: err instanceof Error ? err.message : 'Project start failed' }));
        }
      });

      server.middlewares.use('/__forgex/run/project-stop', async (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end(JSON.stringify({ ok: false, error: 'Method not allowed' }));
          return;
        }
        try {
          const body = await readJsonBody(req);
          const result = projectRuntime.stopProject(
            typeof body.projectDir === 'string' ? body.projectDir : undefined,
          );
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify(result));
        } catch (err) {
          res.statusCode = 400;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ ok: false, error: err instanceof Error ? err.message : 'Project stop failed' }));
        }
      });

      server.middlewares.use('/__forgex/run/project-restart', async (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end(JSON.stringify({ ok: false, error: 'Method not allowed' }));
          return;
        }
        try {
          const body = await readJsonBody(req);
          const result = await projectRuntime.restartProject({
            projectDir: typeof body.projectDir === 'string' ? body.projectDir : undefined,
            sessionId: typeof body.sessionId === 'string' ? body.sessionId : undefined,
            shell: typeof body.shell === 'string' ? body.shell : 'powershell',
            entryFile: typeof body.entryFile === 'string' ? body.entryFile : undefined,
            scriptName: typeof body.scriptName === 'string' ? body.scriptName : undefined,
            explicitCommand: typeof body.explicitCommand === 'string' ? body.explicitCommand : undefined,
          });
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify(result));
        } catch (err) {
          res.statusCode = 400;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ ok: false, error: err instanceof Error ? err.message : 'Project restart failed' }));
        }
      });

      server.middlewares.use('/__forgex/run/project-state', (req, res) => {
        const parsed = new URL(req.url || '/', 'http://localhost');
        const projectDir = parsed.searchParams.get('projectDir') || undefined;
        res.setHeader('Content-Type', 'application/json');
        try {
          res.end(JSON.stringify(projectRuntime.getProjectState(projectDir)));
        } catch (err) {
          res.statusCode = 400;
          res.end(JSON.stringify({ ok: false, error: err instanceof Error ? err.message : 'Error' }));
        }
      });

      server.middlewares.use('/__forgex/diagnostics/list', (_req, res) => {
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ ok: true, problems: diagnosticsService.getProblems() }));
      });

      server.middlewares.use('/__forgex/diagnostics/clear', (req, res) => {
        if (req.method === 'POST') diagnosticsService.clear();
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ ok: true, problems: diagnosticsService.getProblems() }));
      });
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), forgeXWorkspacePlugin()],
  server: {
    watch: {
      ignored: ['**/integrations/**', '**/node_modules/**', '**/.git/**', '**/dist/**'],
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/test/**/*.test.{ts,tsx}'],
    globals: true,
  },
});
