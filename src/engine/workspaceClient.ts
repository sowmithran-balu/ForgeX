export type TerminalShellId = 'powershell' | 'pwsh' | 'cmd' | 'git-bash' | 'wsl';

export interface TerminalShellDescriptor {
  id: TerminalShellId;
  label: string;
  exe: string;
}

export type ProjectTemplateId =
  | 'empty'
  | 'python'
  | 'node'
  | 'typescript'
  | 'react-vite'
  | 'java'
  | 'c'
  | 'cpp';

export interface CreateProjectResult {
  ok: boolean;
  projectName?: string;
  projectDir?: string;
  relativeDir?: string;
  template?: string;
  filesCreated?: string[];
  entryFile?: string;
  setupCommand?: string | null;
  error?: string;
}

export interface ProjectRuntimeState {
  ok: boolean;
  projectName?: string;
  projectDir?: string;
  sessionId?: string | null;
  pid?: number | null;
  cwd?: string;
  port?: number | null;
  previousPort?: number | null;
  reassigned?: boolean;
  reason?: string;
  previewUrl?: string | null;
  logPath?: string;
  command?: string;
  running?: boolean;
  error?: string;
}

export interface DiagnosticProblem {
  id: string;
  file: string;
  line: number;
  column: number;
  severity: 'error' | 'warning';
  source: string;
  message: string;
}

export interface ProjectTasksSummary {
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
}

export interface ClonedRepoInfo {
  id: string;
  name: string;
  path: string;
  branch: string;
  hasGit: boolean;
  hasPackageJson: boolean;
  hasPyproject: boolean;
  dirtyCount?: number;
  clean?: boolean;
  summary?: string;
}

export interface WorkspaceTreeNode {
  path: string;
  name: string;
  kind: 'dir' | 'file';
  depth: number;
}

export interface WorkspaceTreeResult {
  ok: boolean;
  rootDir?: string;
  rootName?: string;
  nodes: WorkspaceTreeNode[];
  files: string[];
  error?: string;
}

const FALLBACK_NODES: WorkspaceTreeNode[] = [
  { path: 'electron/', name: 'electron', kind: 'dir', depth: 0 },
  { path: 'electron/main.cjs', name: 'main.cjs', kind: 'file', depth: 1 },
  { path: 'electron/daytonaManager.cjs', name: 'daytonaManager.cjs', kind: 'file', depth: 1 },
  { path: 'src/', name: 'src', kind: 'dir', depth: 0 },
  { path: 'src/App.tsx', name: 'App.tsx', kind: 'file', depth: 1 },
  { path: 'src/main.tsx', name: 'main.tsx', kind: 'file', depth: 1 },
  { path: 'package.json', name: 'package.json', kind: 'file', depth: 0 },
  { path: 'README.md', name: 'README.md', kind: 'file', depth: 0 },
];

export const workspaceClient = {
  async listRepos(withStatus = false): Promise<{ ok: boolean; repos: ClonedRepoInfo[] }> {
    if (typeof window !== 'undefined' && window.forgeXBridge?.workspace?.listRepos) {
      return window.forgeXBridge.workspace.listRepos(withStatus);
    }
    if (typeof window !== 'undefined' && typeof fetch === 'function') {
      try {
        const res = await fetch(
          `/__forgex/workspace/repos${withStatus ? '?status=1' : ''}`,
        );
        if (res.ok) {
          return (await res.json()) as { ok: boolean; repos: ClonedRepoInfo[] };
        }
      } catch {
        // Offline / test fallback
      }
    }
    return {
      ok: true,
      repos: [
        {
          id: 'root',
          name: 'ForgeX',
          path: 'C:\\Users\\Mithran.B\\ForgeX',
          branch: 'main',
          hasGit: true,
          hasPackageJson: true,
          hasPyproject: false,
        },
      ],
    };
  },

  async syncAllRepos(): Promise<{
    ok: boolean;
    results: { id: string; name: string; ok: boolean; message: string }[];
  }> {
    if (typeof window !== 'undefined' && window.forgeXBridge?.workspace?.syncRepos) {
      return window.forgeXBridge.workspace.syncRepos();
    }
    if (typeof window !== 'undefined' && typeof fetch === 'function') {
      try {
        const res = await fetch('/__forgex/workspace/sync-repos', { method: 'POST' });
        if (res.ok) {
          return (await res.json()) as {
            ok: boolean;
            results: { id: string; name: string; ok: boolean; message: string }[];
          };
        }
      } catch {
        // ignore
      }
    }
    return { ok: false, results: [] };
  },

  async listFiles(rootDir?: string): Promise<WorkspaceTreeResult> {
    if (typeof window !== 'undefined' && window.forgeXBridge?.workspace) {
      const res = await window.forgeXBridge.workspace.listFiles(rootDir);
      if (res.ok) {
        return {
          ok: true,
          rootDir: res.rootDir,
          rootName: res.rootName,
          nodes: res.nodes ?? res.files.map((f) => ({
            path: f,
            name: f.replace(/\/$/, '').split('/').pop() || f,
            kind: f.endsWith('/') ? 'dir' : 'file',
            depth: f.replace(/\/$/, '').split('/').length - 1,
          })),
          files: res.files,
        };
      }
    }

    if (typeof window !== 'undefined' && typeof fetch === 'function') {
      try {
        const qs = rootDir ? `?rootDir=${encodeURIComponent(rootDir)}` : '';
        const res = await fetch(`/__forgex/workspace/files${qs}`);
        if (res.ok) {
          const data = (await res.json()) as WorkspaceTreeResult;
          if (data.ok && Array.isArray(data.nodes)) {
            return data;
          }
        }
      } catch {
        // Offline / test environment fallback
      }
    }

    return {
      ok: true,
      rootName: 'ForgeX',
      nodes: FALLBACK_NODES,
      files: FALLBACK_NODES.map((n) => n.path),
    };
  },

  async readFile(
    rootDir: string | undefined,
    filePath: string,
  ): Promise<{ ok: boolean; content?: string; error?: string }> {
    if (typeof window !== 'undefined' && window.forgeXBridge?.workspace) {
      return window.forgeXBridge.workspace.readFile(rootDir, filePath);
    }

    if (typeof window !== 'undefined' && typeof fetch === 'function') {
      try {
        const rootQs = rootDir ? `&rootDir=${encodeURIComponent(rootDir)}` : '';
        const res = await fetch(
          `/__forgex/workspace/file?path=${encodeURIComponent(filePath)}${rootQs}`,
        );
        if (res.ok) {
          return (await res.json()) as { ok: boolean; content?: string; error?: string };
        }
      } catch {
        // Fallback below
      }
    }

    return {
      ok: false,
      error: `Preview unavailable for ${filePath}`,
    };
  },

  async writeFile(
    rootDir: string | undefined,
    filePath: string,
    content: string,
  ): Promise<{ ok: boolean; path?: string; bytes?: number; error?: string }> {
    if (typeof window !== 'undefined' && window.forgeXBridge?.workspace?.writeFile) {
      return window.forgeXBridge.workspace.writeFile(rootDir, filePath, content);
    }

    if (typeof window !== 'undefined' && typeof fetch === 'function') {
      try {
        const res = await fetch('/__forgex/workspace/write', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ rootDir, filePath, content }),
        });
        return (await res.json()) as { ok: boolean; path?: string; bytes?: number; error?: string };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : `Failed saving ${filePath}`,
        };
      }
    }

    return { ok: false, error: `Save unavailable for ${filePath}` };
  },

  async createDirectory(
    rootDir: string | undefined,
    dirPath: string,
  ): Promise<{ ok: boolean; path?: string; error?: string }> {
    if (typeof window !== 'undefined' && window.forgeXBridge?.workspace?.createDir) {
      return window.forgeXBridge.workspace.createDir(rootDir, dirPath);
    }
    if (typeof window !== 'undefined' && typeof fetch === 'function') {
      try {
        const res = await fetch('/__forgex/workspace/create-dir', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ rootDir, dirPath }),
        });
        return (await res.json()) as { ok: boolean; path?: string; error?: string };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Failed creating directory' };
      }
    }
    return { ok: false, error: 'Create directory unavailable' };
  },

  async createProject(opts: {
    rootDir?: string;
    projectName: string;
    parentFolder?: string;
    template: ProjectTemplateId;
    description?: string;
    initGit?: boolean;
  }): Promise<CreateProjectResult> {
    if (typeof window !== 'undefined' && window.forgeXBridge?.workspace?.createProject) {
      return window.forgeXBridge.workspace.createProject(opts);
    }
    if (typeof window !== 'undefined' && typeof fetch === 'function') {
      try {
        const res = await fetch('/__forgex/workspace/create-project', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(opts),
        });
        return (await res.json()) as CreateProjectResult;
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Failed creating project' };
      }
    }
    return { ok: false, error: 'Project creation bridge unavailable' };
  },

  async openInVsCode(
    rootDir?: string,
    orderedFiles: string[] = [],
  ): Promise<{ ok: boolean; target?: string; openedFiles?: string[]; error?: string }> {
    if (typeof window !== 'undefined' && window.forgeXBridge?.workspace) {
      return window.forgeXBridge.workspace.openInVsCode(rootDir, orderedFiles);
    }

    if (typeof window !== 'undefined' && typeof fetch === 'function') {
      try {
        const res = await fetch('/__forgex/workspace/open-vscode', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ rootDir, orderedFiles }),
        });
        if (res.ok) {
          return (await res.json()) as {
            ok: boolean;
            target?: string;
            openedFiles?: string[];
          };
        }
      } catch {
        // Fall through to vscode:// protocol
      }
    }

    if (typeof window !== 'undefined' && orderedFiles[0]) {
      window.open(`vscode://file/${encodeURI(orderedFiles[0])}`, '_self');
    }
    return { ok: true, openedFiles: orderedFiles };
  },

  async listAvailableShells(): Promise<TerminalShellDescriptor[]> {
    if (typeof window !== 'undefined' && window.forgeXBridge?.terminal?.shells) {
      const res = await window.forgeXBridge.terminal.shells();
      if (res.ok && Array.isArray(res.shells) && res.shells.length > 0) {
        return res.shells;
      }
    }
    if (typeof window !== 'undefined' && typeof fetch === 'function') {
      try {
        const res = await fetch('/__forgex/workspace/terminal/shells');
        if (res.ok) {
          const data = (await res.json()) as { ok: boolean; shells?: TerminalShellDescriptor[] };
          if (data.ok && Array.isArray(data.shells) && data.shells.length > 0) {
            return data.shells;
          }
        }
      } catch {
        // Offline fallback below
      }
    }
    return [
      { id: 'powershell', label: 'Windows PowerShell', exe: 'powershell.exe' },
      { id: 'cmd', label: 'Command Prompt', exe: 'cmd.exe' },
    ];
  },

  async createTerminalSession(opts?: {
    cwd?: string;
    shell?: 'auto' | TerminalShellId;
    cols?: number;
    rows?: number;
    title?: string;
  }): Promise<{
    ok: boolean;
    sessionId?: string;
    title?: string;
    shell: TerminalShellId;
    exe?: string;
    pid?: number;
    cwd?: string;
    wsUrl?: string | null;
    availableShells?: TerminalShellDescriptor[] | TerminalShellId[];
    windowsTerminalAvailable?: boolean;
    error?: string;
  }> {
    const requestedShell = opts?.shell ?? 'auto';
    if (typeof window !== 'undefined' && window.forgeXBridge?.terminal) {
      const fn =
        window.forgeXBridge.terminal.create || window.forgeXBridge.terminal.createSession;
      return fn({
        cwd: opts?.cwd,
        shell: requestedShell,
        cols: opts?.cols,
        rows: opts?.rows,
        title: opts?.title,
      });
    }
    if (typeof window !== 'undefined' && typeof fetch === 'function') {
      try {
        const res = await fetch('/__forgex/workspace/terminal/session', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            cwd: opts?.cwd,
            shell: requestedShell,
            cols: opts?.cols,
            rows: opts?.rows,
            title: opts?.title,
          }),
        });
        if (res.ok) {
          return (await res.json()) as {
            ok: boolean;
            sessionId: string;
            title?: string;
            shell: TerminalShellId;
            exe?: string;
            pid?: number;
            cwd: string;
            wsUrl?: string | null;
            availableShells?: TerminalShellDescriptor[];
            windowsTerminalAvailable?: boolean;
          };
        }
      } catch {
        // Offline / test fallback
      }
    }
    return {
      ok: true,
      sessionId: `local-${requestedShell}`,
      title: requestedShell,
      shell: requestedShell === 'auto' ? 'powershell' : requestedShell,
      cwd: opts?.cwd || 'C:\\Users\\Mithran.B\\ForgeX',
      availableShells: [
        { id: 'powershell', label: 'Windows PowerShell', exe: 'powershell.exe' },
        { id: 'cmd', label: 'Command Prompt', exe: 'cmd.exe' },
      ],
    };
  },

  async writeTerminal(sessionId: string, data: string): Promise<{ ok: boolean; error?: string }> {
    if (typeof window !== 'undefined' && window.forgeXBridge?.terminal?.write) {
      return window.forgeXBridge.terminal.write(sessionId, data);
    }
    if (typeof window !== 'undefined' && typeof fetch === 'function') {
      try {
        const res = await fetch('/__forgex/workspace/terminal/write', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sessionId, data }),
        });
        return (await res.json()) as { ok: boolean; error?: string };
      } catch {
        // ignore
      }
    }
    return { ok: false, error: 'Terminal write unavailable' };
  },

  async resizeTerminal(
    sessionId: string,
    cols: number,
    rows: number,
  ): Promise<{ ok: boolean; error?: string }> {
    if (typeof window !== 'undefined' && window.forgeXBridge?.terminal?.resize) {
      return window.forgeXBridge.terminal.resize(sessionId, cols, rows);
    }
    if (typeof window !== 'undefined' && typeof fetch === 'function') {
      try {
        const res = await fetch('/__forgex/workspace/terminal/resize', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sessionId, cols, rows }),
        });
        return (await res.json()) as { ok: boolean; error?: string };
      } catch {
        // ignore
      }
    }
    return { ok: true };
  },

  async renameTerminal(
    sessionId: string,
    title: string,
  ): Promise<{ ok: boolean; title?: string; error?: string }> {
    if (typeof window !== 'undefined' && window.forgeXBridge?.terminal?.rename) {
      return window.forgeXBridge.terminal.rename(sessionId, title);
    }
    if (typeof window !== 'undefined' && typeof fetch === 'function') {
      try {
        const res = await fetch('/__forgex/workspace/terminal/rename', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sessionId, title }),
        });
        return (await res.json()) as { ok: boolean; title?: string; error?: string };
      } catch {
        // ignore
      }
    }
    return { ok: true, title };
  },

  async restartTerminalSession(
    sessionId: string,
    opts?: { cwd?: string; shell?: 'auto' | TerminalShellId; cols?: number; rows?: number; title?: string },
  ) {
    if (typeof window !== 'undefined' && window.forgeXBridge?.terminal?.restart) {
      return window.forgeXBridge.terminal.restart(sessionId, opts);
    }
    if (typeof window !== 'undefined' && typeof fetch === 'function') {
      try {
        const res = await fetch('/__forgex/workspace/terminal/restart', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sessionId, opts }),
        });
        if (res.ok) {
          return (await res.json()) as {
            ok: boolean;
            sessionId?: string;
            shell?: TerminalShellId;
            pid?: number;
            cwd?: string;
            wsUrl?: string | null;
            error?: string;
          };
        }
      } catch {
        // ignore
      }
    }
    return workspaceClient.createTerminalSession(opts);
  },

  subscribeTerminalEvents(handlers: {
    onData?: (payload: { sessionId: string; data: string }) => void;
    onExit?: (payload: { sessionId: string; exitCode: number; signal?: number }) => void;
  }): () => void {
    const cleanups: (() => void)[] = [];
    if (typeof window !== 'undefined' && window.forgeXBridge?.terminal) {
      if (handlers.onData && window.forgeXBridge.terminal.onData) {
        cleanups.push(window.forgeXBridge.terminal.onData(handlers.onData));
      }
      if (handlers.onExit && window.forgeXBridge.terminal.onExit) {
        cleanups.push(window.forgeXBridge.terminal.onExit(handlers.onExit));
      }
    }
    return () => {
      for (const off of cleanups) off();
    };
  },

  /**
   * Run a one-shot command in the workspace terminal.
   *
   * Native execution is exposed by the Electron terminal bridge. Browser
   * previews have no PTY host for one-shot commands, so they get an explicit
   * echo response instead of pretending the command ran.
   */
  async execTerminalCommand(opts: {
    sessionId?: string;
    command: string;
    cwd?: string;
    shell?: TerminalShellId;
  }): Promise<{
    ok: boolean;
    sessionId?: string;
    cwd?: string;
    output?: string;
    error?: string;
    exitCode?: number;
  }> {
    interface ExecBridge {
      execTerminalCommand?: (args: {
        sessionId?: string;
        command: string;
        cwd?: string;
        shell?: TerminalShellId;
      }) => Promise<{
        ok: boolean;
        sessionId?: string;
        cwd?: string;
        output?: string;
        error?: string;
        exitCode?: number;
      }>;
    }

    const terminalBridge = (
      typeof window !== 'undefined' ? window.forgeXBridge?.terminal : undefined
    ) as ExecBridge | undefined;

    if (terminalBridge?.execTerminalCommand) {
      return terminalBridge.execTerminalCommand(opts);
    }

    return {
      ok: false,
      sessionId: opts.sessionId,
      cwd: opts.cwd,
      output: `$ ${opts.command}\nTerminal command execution is unavailable in browser preview.`,
      error: 'Terminal command execution is unavailable in browser preview',
    };
  },

  async closeTerminalSession(sessionId: string): Promise<{ ok: boolean }> {
    if (typeof window !== 'undefined' && window.forgeXBridge?.terminal) {
      const fn = window.forgeXBridge.terminal.kill || window.forgeXBridge.terminal.closeSession;
      return fn(sessionId);
    }
    if (typeof window !== 'undefined' && typeof fetch === 'function') {
      try {
        const res = await fetch('/__forgex/workspace/terminal/close', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sessionId }),
        });
        if (res.ok) return (await res.json()) as { ok: boolean };
      } catch {
        // ignore
      }
    }
    return { ok: true };
  },

  async openWindowsTerminal(opts?: {
    sessionId?: string;
    cwd?: string;
    shell?: 'auto' | TerminalShellId;
    force?: boolean;
  }): Promise<{
    ok: boolean;
    alreadyOpen?: boolean;
    sessionId?: string;
    cwd?: string;
    wsUrl?: string | null;
    launcher?: string;
    error?: string;
  }> {
    if (typeof window !== 'undefined' && window.forgeXBridge?.terminal) {
      return window.forgeXBridge.terminal.openWindowsTerminal(opts);
    }
    if (typeof window !== 'undefined' && typeof fetch === 'function') {
      try {
        const res = await fetch('/__forgex/workspace/terminal/open-wt', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(opts || {}),
        });
        if (res.ok) {
          return (await res.json()) as {
            ok: boolean;
            alreadyOpen?: boolean;
            sessionId?: string;
            cwd?: string;
            wsUrl?: string | null;
            launcher?: string;
            error?: string;
          };
        }
      } catch {
        // Ignore
      }
    }
      return { ok: false, error: 'Windows Terminal bridge unavailable' };
    },

  async detectProjectTasks(rootDir?: string): Promise<ProjectTasksSummary> {
    if (typeof window !== 'undefined' && window.forgeXBridge?.run?.detectProject) {
      return window.forgeXBridge.run.detectProject(rootDir);
    }
    if (typeof window !== 'undefined' && typeof fetch === 'function') {
      try {
        const qs = rootDir ? `?rootDir=${encodeURIComponent(rootDir)}` : '';
        const res = await fetch(`/__forgex/run/project${qs}`);
        if (res.ok) return (await res.json()) as ProjectTasksSummary;
      } catch {
        // ignore
      }
    }
    return { ok: false, error: 'Project detector unavailable' };
  },

  async runCode(opts: {
    sessionId: string;
    rootDir?: string;
    filePath?: string;
    scriptName?: string;
    scriptKind?: 'npm' | 'maven' | 'gradle';
    overrideTaskLabel?: string;
    initiator?: 'user' | 'agent';
    approved?: boolean;
  }) {
    if (typeof window !== 'undefined' && window.forgeXBridge?.run?.file) {
      return window.forgeXBridge.run.file(opts);
    }
    if (typeof window !== 'undefined' && typeof fetch === 'function') {
      try {
        const res = await fetch('/__forgex/run/file', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(opts),
        });
        return (await res.json()) as {
          ok: boolean;
          blocked?: boolean;
          runId?: string;
          command?: string;
          language?: string;
          error?: string;
        };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Run failed' };
      }
    }
    return { ok: false, error: 'Run bridge unavailable' };
  },

  async rerunCode(sessionId?: string) {
    if (typeof window !== 'undefined' && window.forgeXBridge?.run?.rerun) {
      return window.forgeXBridge.run.rerun({ sessionId });
    }
    if (typeof window !== 'undefined' && typeof fetch === 'function') {
      try {
        const res = await fetch('/__forgex/run/rerun', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sessionId }),
        });
        return (await res.json()) as { ok: boolean; runId?: string; command?: string; error?: string };
      } catch {
        // ignore
      }
    }
    return { ok: false, error: 'Re-run unavailable' };
  },

  async stopCodeRun(sessionId: string) {
    if (typeof window !== 'undefined' && window.forgeXBridge?.run?.stop) {
      return window.forgeXBridge.run.stop(sessionId);
    }
    if (typeof window !== 'undefined' && typeof fetch === 'function') {
      try {
        const res = await fetch('/__forgex/run/stop', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sessionId }),
        });
        return (await res.json()) as { ok: boolean; error?: string };
      } catch {
        // ignore
      }
    }
    return { ok: false };
  },

  async startProjectRun(opts: {
    projectDir: string;
    sessionId?: string;
    shell?: string;
    entryFile?: string;
    scriptName?: string;
    explicitCommand?: string;
  }): Promise<ProjectRuntimeState> {
    if (typeof window !== 'undefined' && window.forgeXBridge?.run?.projectStart) {
      return window.forgeXBridge.run.projectStart(opts);
    }
    if (typeof window !== 'undefined' && typeof fetch === 'function') {
      try {
        const res = await fetch('/__forgex/run/project-start', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(opts),
        });
        return (await res.json()) as ProjectRuntimeState;
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Project start failed' };
      }
    }
    return { ok: false, error: 'Project runtime unavailable' };
  },

  async stopProjectRun(projectDir: string): Promise<{ ok: boolean; stopped?: boolean; error?: string }> {
    if (typeof window !== 'undefined' && window.forgeXBridge?.run?.projectStop) {
      return window.forgeXBridge.run.projectStop(projectDir);
    }
    if (typeof window !== 'undefined' && typeof fetch === 'function') {
      try {
        const res = await fetch('/__forgex/run/project-stop', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ projectDir }),
        });
        return (await res.json()) as { ok: boolean; stopped?: boolean; error?: string };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Project stop failed' };
      }
    }
    return { ok: false, error: 'Project stop unavailable' };
  },

  async restartProjectRun(opts: {
    projectDir: string;
    sessionId?: string;
    shell?: string;
    entryFile?: string;
    scriptName?: string;
    explicitCommand?: string;
  }): Promise<ProjectRuntimeState> {
    if (typeof window !== 'undefined' && window.forgeXBridge?.run?.projectRestart) {
      return window.forgeXBridge.run.projectRestart(opts);
    }
    if (typeof window !== 'undefined' && typeof fetch === 'function') {
      try {
        const res = await fetch('/__forgex/run/project-restart', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(opts),
        });
        return (await res.json()) as ProjectRuntimeState;
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Project restart failed' };
      }
    }
    return { ok: false, error: 'Project restart unavailable' };
  },

  async getProjectRuntimeState(projectDir?: string): Promise<ProjectRuntimeState> {
    if (typeof window !== 'undefined' && window.forgeXBridge?.run?.projectState) {
      return window.forgeXBridge.run.projectState(projectDir);
    }
    if (typeof window !== 'undefined' && typeof fetch === 'function') {
      try {
        const qs = projectDir ? `?projectDir=${encodeURIComponent(projectDir)}` : '';
        const res = await fetch(`/__forgex/run/project-state${qs}`);
        if (res.ok) return (await res.json()) as ProjectRuntimeState;
      } catch {
        // ignore
      }
    }
    return { ok: false };
  },

  async listProblems(): Promise<DiagnosticProblem[]> {
    if (typeof window !== 'undefined' && window.forgeXBridge?.diagnostics?.list) {
      const res = await window.forgeXBridge.diagnostics.list();
      return res.ok ? res.problems : [];
    }
    if (typeof window !== 'undefined' && typeof fetch === 'function') {
      try {
        const res = await fetch('/__forgex/diagnostics/list');
        if (res.ok) {
          const data = (await res.json()) as { ok: boolean; problems: DiagnosticProblem[] };
          return data.ok ? data.problems : [];
        }
      } catch {
        // ignore
      }
    }
    return [];
  },

  async clearProblems() {
    if (typeof window !== 'undefined' && window.forgeXBridge?.diagnostics?.clear) {
      return window.forgeXBridge.diagnostics.clear();
    }
    if (typeof window !== 'undefined' && typeof fetch === 'function') {
      try {
        await fetch('/__forgex/diagnostics/clear', { method: 'POST' });
      } catch {
        // ignore
      }
    }
    return { ok: true, problems: [] };
  },

  subscribeDiagnostics(listener: (problems: DiagnosticProblem[]) => void): () => void {
    if (typeof window !== 'undefined' && window.forgeXBridge?.diagnostics?.onChange) {
      return window.forgeXBridge.diagnostics.onChange(listener);
    }
    return () => {};
  },
};
