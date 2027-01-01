const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const { resolveWorkspaceRoot } = require('./pathValidator.cjs');

// Ports reserved for ForgeX / OpenHands hosts — never allocated to user projects
const FORGEX_RESERVED_PORTS = new Set([5173, 5174, 8000]);
const DEFAULT_PORT_START = 5201;
const DEFAULT_PORT_END = 5999;

function probeTcpBind(port, host) {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.unref();
    srv.once('error', () => resolve(false));
    srv.once('listening', () => {
      srv.close(() => resolve(true));
    });
    srv.listen(port, host);
  });
}

async function isPortAvailable(port) {
  const num = Number(port);
  if (!Number.isInteger(num) || num < 1024 || num > 65535) return false;
  if (FORGEX_RESERVED_PORTS.has(num)) return false;
  const ipv4Ok = await probeTcpBind(num, '127.0.0.1');
  if (!ipv4Ok) return false;
  // Also check wildcard IPv4 in case an external process bound 0.0.0.0
  const anyOk = await probeTcpBind(num, '0.0.0.0');
  return anyOk;
}

function getProjectConfigPaths(projectDir) {
  const forgexDir = path.join(projectDir, '.forgex');
  return {
    forgexDir,
    configPath: path.join(forgexDir, 'project.json'),
    logPath: path.join(forgexDir, 'run.log'),
  };
}

function readProjectConfig(projectDir) {
  const { configPath } = getProjectConfigPaths(projectDir);
  if (!fs.existsSync(configPath)) return null;
  try {
    return JSON.parse(fs.readFileSync(configPath, 'utf8'));
  } catch {
    return null;
  }
}

function writeProjectConfig(projectDir, data) {
  const { forgexDir, configPath, logPath } = getProjectConfigPaths(projectDir);
  fs.mkdirSync(forgexDir, { recursive: true });
  const payload = {
    ...data,
    logPath,
    updatedAt: Date.now(),
  };
  fs.writeFileSync(configPath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
  return payload;
}

function collectClaimedPorts(workspaceRoot, excludeProjectDir) {
  const claimed = new Set(FORGEX_RESERVED_PORTS);
  const excludeResolved = excludeProjectDir ? path.resolve(excludeProjectDir) : '';
  const projectsRoot = path.join(path.resolve(workspaceRoot), 'projects');
  if (!fs.existsSync(projectsRoot)) return claimed;

  try {
    const entries = fs.readdirSync(projectsRoot, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const dir = path.resolve(projectsRoot, entry.name);
      if (dir === excludeResolved) continue;
      const cfg = readProjectConfig(dir);
      if (cfg && Number.isInteger(cfg.port)) {
        claimed.add(cfg.port);
      }
    }
  } catch {
    // ignore
  }
  return claimed;
}

function killDescendantProcessesWindows(rootShellPid) {
  if (!rootShellPid || process.platform !== 'win32') return [];
  const killed = [];
  try {
    const psScript = [
      `$rootPid = ${Number(rootShellPid)};`,
      `$procs = Get-CimInstance Win32_Process | Select-Object ProcessId, ParentProcessId;`,
      `$queue = [System.Collections.Generic.Queue[int]]::new();`,
      `$queue.Enqueue($rootPid);`,
      `$children = @();`,
      `while ($queue.Count -gt 0) {`,
      `  $cur = $queue.Dequeue();`,
      `  foreach ($p in $procs) {`,
      `    if ($p.ParentProcessId -eq $cur -and $p.ProcessId -ne $rootPid) {`,
      `      $children += [int]$p.ProcessId;`,
      `      $queue.Enqueue([int]$p.ProcessId);`,
      `    }`,
      `  }`,
      `}`,
      `foreach ($cid in ($children | Select-Object -Unique)) {`,
      `  Stop-Process -Id $cid -Force -ErrorAction SilentlyContinue;`,
      `  Write-Output $cid;`,
      `}`,
    ].join(' ');
    const out = execFileSync(
      'powershell.exe',
      ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', psScript],
      { encoding: 'utf8', windowsHide: true, timeout: 5000 },
    );
    for (const line of String(out || '').split(/\r?\n/)) {
      const pidNum = Number(line.trim());
      if (Number.isInteger(pidNum) && pidNum > 0) killed.push(pidNum);
    }
  } catch {
    // fallback: Ctrl+C already dispatched
  }
  return killed;
}

function createProjectRuntimeManager({
  terminalManager,
  workspaceRoot = process.cwd(),
  onProjectStatus,
} = {}) {
  const projectRuns = new Map(); // resolvedProjectDir -> runtime state

  function emit(state) {
    if (typeof onProjectStatus === 'function') {
      onProjectStatus({ ...state });
    }
  }

  function buildProjectEnv(projectDir, port) {
    const name = path.basename(projectDir);
    return {
      PORT: String(port),
      FORGEX_PROJECT_PORT: String(port),
      FORGEX_PROJECT_NAME: name,
      FORGEX_PROJECT_DIR: projectDir,
      HOST: '127.0.0.1',
    };
  }

  async function ensureProjectPort(projectDir, { keepIfOwnedActive = true } = {}) {
    const resolvedDir = resolveWorkspaceRoot(projectDir, workspaceRoot);
    const existingConfig = readProjectConfig(resolvedDir);
    const claimed = collectClaimedPorts(workspaceRoot, resolvedDir);
    const active = projectRuns.get(resolvedDir);

    // Also exclude ports currently tracked active in memory by other projects
    for (const [otherDir, st] of projectRuns.entries()) {
      if (otherDir !== resolvedDir && st.port) {
        claimed.add(st.port);
      }
    }

    const savedPort = existingConfig?.port;
    if (
      keepIfOwnedActive &&
      active &&
      active.running &&
      Number.isInteger(active.port) &&
      !claimed.has(active.port)
    ) {
      return {
        port: active.port,
        previousPort: savedPort ?? active.port,
        reassigned: false,
        previewUrl: `http://127.0.0.1:${active.port}`,
      };
    }

    if (
      Number.isInteger(savedPort) &&
      !claimed.has(savedPort) &&
      (await isPortAvailable(savedPort))
    ) {
      const savedPreview = `http://127.0.0.1:${savedPort}`;
      writeProjectConfig(resolvedDir, {
        ...(existingConfig || {}),
        name: path.basename(resolvedDir),
        port: savedPort,
        previewUrl: savedPreview,
        env: buildProjectEnv(resolvedDir, savedPort),
      });
      return {
        port: savedPort,
        previousPort: savedPort,
        reassigned: false,
        previewUrl: savedPreview,
      };
    }

    let chosenPort = null;
    for (let candidate = DEFAULT_PORT_START; candidate <= DEFAULT_PORT_END; candidate += 1) {
      if (claimed.has(candidate)) continue;
      if (await isPortAvailable(candidate)) {
        chosenPort = candidate;
        break;
      }
    }
    if (!chosenPort) {
      throw new Error('No free local ports available in range 5201-5999.');
    }

    const previewUrl = `http://127.0.0.1:${chosenPort}`;
    writeProjectConfig(resolvedDir, {
      ...(existingConfig || {}),
      name: path.basename(resolvedDir),
      port: chosenPort,
      previewUrl,
      env: buildProjectEnv(resolvedDir, chosenPort),
    });

    return {
      port: chosenPort,
      previousPort: savedPort ?? null,
      reassigned: Boolean(savedPort && savedPort !== chosenPort),
      reason:
        savedPort && savedPort !== chosenPort
          ? `Port ${savedPort} was busy or reserved; switched to free port ${chosenPort}.`
          : undefined,
      previewUrl,
    };
  }

  function appendLog(projectDir, line) {
    try {
      const { forgexDir, logPath } = getProjectConfigPaths(projectDir);
      fs.mkdirSync(forgexDir, { recursive: true });
      fs.appendFileSync(logPath, `${line}\n`, 'utf8');
    } catch {
      // ignore log errors
    }
  }

  function resolveSessionForProject(projectDir, port, { sessionId, shell = 'powershell' } = {}) {
    const resolvedDir = resolveWorkspaceRoot(projectDir, workspaceRoot);
    const { logPath } = getProjectConfigPaths(resolvedDir);
    const envVars = buildProjectEnv(resolvedDir, port);

    if (sessionId && terminalManager) {
      const info = terminalManager.getSessionInfo(sessionId);
      if (info && info.ok && path.resolve(info.cwd) === path.resolve(resolvedDir)) {
        if (typeof terminalManager.setSessionLogging === 'function') {
          terminalManager.setSessionLogging(sessionId, logPath);
        }
        return info;
      }
    }

    const created = terminalManager.createSession({
      cwd: resolvedDir,
      shell,
      title: path.basename(resolvedDir),
      env: envVars,
      logFile: logPath,
    });
    return created;
  }

  function buildWebCommandForProject({ projectDir, port, shell = 'powershell', entryFile, scriptName }) {
    const pkgPath = path.join(projectDir, 'package.json');
    let pkgScripts = {};
    if (fs.existsSync(pkgPath)) {
      try {
        const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
        if (pkg && typeof pkg.scripts === 'object' && pkg.scripts) {
          pkgScripts = pkg.scripts;
        }
      } catch {
        // ignore invalid package.json
      }
    }

    const chosenScript = scriptName || (pkgScripts.dev ? 'dev' : pkgScripts.start ? 'start' : null);
    const envPrefixPs = `$env:PORT='${port}'; $env:FORGEX_PROJECT_PORT='${port}'; $env:HOST='127.0.0.1'`;
    const envPrefixCmd = `set PORT=${port} && set FORGEX_PROJECT_PORT=${port} && set HOST=127.0.0.1`;
    const envPrefixBash = `export PORT=${port} FORGEX_PROJECT_PORT=${port} HOST=127.0.0.1`;

    const wrapWithEnv = (cmd) => {
      if (shell === 'powershell' || shell === 'pwsh') return `${envPrefixPs}; ${cmd}`;
      if (shell === 'cmd') return `${envPrefixCmd} && ${cmd}`;
      return `${envPrefixBash} && ${cmd}`;
    };

    if (chosenScript && pkgScripts[chosenScript]) {
      const scriptBody = String(pkgScripts[chosenScript]);
      const isVite = /\bvite\b/i.test(scriptBody);
      const baseCmd = isVite
        ? `npm run ${chosenScript} -- --port ${port} --host 127.0.0.1 --strictPort`
        : `npm run ${chosenScript}`;
      return { command: wrapWithEnv(baseCmd), kind: 'npm', target: chosenScript };
    }

    const relEntry = entryFile || (fs.existsSync(path.join(projectDir, 'server.js'))
      ? 'server.js'
      : fs.existsSync(path.join(projectDir, 'index.js'))
        ? 'index.js'
        : fs.existsSync(path.join(projectDir, 'app.py'))
          ? 'app.py'
          : fs.existsSync(path.join(projectDir, 'server.py'))
            ? 'server.py'
            : fs.existsSync(path.join(projectDir, 'index.html'))
              ? 'index.html'
              : null);

    if (!relEntry) {
      return null;
    }

    const ext = path.extname(relEntry).toLowerCase();
    const fullEntry = path.join(projectDir, relEntry);
    const quotedEntry =
      shell === 'cmd' ? `"${fullEntry}"` : `'${fullEntry.replace(/'/g, "''")}'`;

    if (ext === '.html') {
      return {
        command: wrapWithEnv(`python -m http.server ${port} --bind 127.0.0.1`),
        kind: 'static-html',
        target: relEntry,
      };
    }
    if (ext === '.py') {
      return {
        command: wrapWithEnv(`python ${quotedEntry}`),
        kind: 'python-web',
        target: relEntry,
      };
    }
    if (ext === '.js' || ext === '.mjs' || ext === '.cjs') {
      return {
        command: wrapWithEnv(`node ${quotedEntry}`),
        kind: 'node-web',
        target: relEntry,
      };
    }

    return null;
  }

  function stopProject(projectDir) {
    const resolvedDir = resolveWorkspaceRoot(projectDir, workspaceRoot);
    const existing = projectRuns.get(resolvedDir);
    if (!existing) {
      return { ok: true, stopped: false, projectDir: resolvedDir };
    }

    if (existing.sessionId && terminalManager) {
      const info = terminalManager.getSessionInfo(existing.sessionId);
      if (info && info.ok) {
        try {
          terminalManager.write(existing.sessionId, '\x03');
        } catch {
          // ignore
        }
        const killedChildren = killDescendantProcessesWindows(info.pid);
        appendLog(
          resolvedDir,
          `[${new Date().toISOString()}] Stopped project process tree (session=${existing.sessionId}, shellPid=${info.pid}, killedChildren=[${killedChildren.join(',')}])`,
        );
      }
    }

    const nextState = {
      ...existing,
      running: false,
      stoppedAt: Date.now(),
    };
    projectRuns.set(resolvedDir, nextState);
    emit(nextState);
    return { ok: true, stopped: true, ...nextState };
  }

  async function startOrRunProject({
    projectDir,
    sessionId,
    shell = 'powershell',
    entryFile,
    scriptName,
    explicitCommand,
  }) {
    const resolvedDir = resolveWorkspaceRoot(projectDir, workspaceRoot);
    // Stop any previous run inside THIS project's process tree only
    const prev = projectRuns.get(resolvedDir);
    if (prev && prev.running) {
      stopProject(resolvedDir);
    }

    const alloc = await ensureProjectPort(resolvedDir, { keepIfOwnedActive: false });
    const sessionInfo = resolveSessionForProject(resolvedDir, alloc.port, {
      sessionId: sessionId || prev?.sessionId,
      shell,
    });
    const { logPath } = getProjectConfigPaths(resolvedDir);
    const resolvedShell = sessionInfo.shell || shell || 'powershell';

    let plan = null;
    if (explicitCommand) {
      const envPrefix =
        resolvedShell === 'cmd'
          ? `set PORT=${alloc.port} && set FORGEX_PROJECT_PORT=${alloc.port} && `
          : resolvedShell === 'powershell' || resolvedShell === 'pwsh'
            ? `$env:PORT='${alloc.port}'; $env:FORGEX_PROJECT_PORT='${alloc.port}'; `
            : `export PORT=${alloc.port} FORGEX_PROJECT_PORT=${alloc.port} && `;
      plan = { command: `${envPrefix}${explicitCommand}`, kind: 'custom', target: entryFile || 'custom' };
    } else {
      plan = buildWebCommandForProject({
        projectDir: resolvedDir,
        port: alloc.port,
        shell: resolvedShell,
        entryFile,
        scriptName,
      });
    }

    if (!plan) {
      throw new Error(`No runnable web entry or script found in ${path.basename(resolvedDir)}.`);
    }

    appendLog(
      resolvedDir,
      `[${new Date().toISOString()}] Starting in ${resolvedDir} on ${alloc.previewUrl} (session=${sessionInfo.sessionId}, shellPid=${sessionInfo.pid}): ${plan.command}`,
    );

    const state = {
      ok: true,
      projectName: path.basename(resolvedDir),
      projectDir: resolvedDir,
      sessionId: sessionInfo.sessionId,
      pid: sessionInfo.pid,
      cwd: sessionInfo.cwd || resolvedDir,
      port: alloc.port,
      previousPort: alloc.previousPort,
      reassigned: alloc.reassigned,
      reason: alloc.reason,
      previewUrl: alloc.previewUrl,
      logPath,
      command: plan.command,
      running: true,
      startedAt: Date.now(),
    };
    projectRuns.set(resolvedDir, state);
    emit(state);

    terminalManager.write(sessionInfo.sessionId, `${plan.command}\r`);
    return state;
  }

  async function restartProject(opts) {
    const resolvedDir = resolveWorkspaceRoot(opts.projectDir, workspaceRoot);
    stopProject(resolvedDir);
    await new Promise((r) => setTimeout(r, 250));
    return startOrRunProject(opts);
  }

  function getProjectState(projectDir) {
    const resolvedDir = resolveWorkspaceRoot(projectDir, workspaceRoot);
    const active = projectRuns.get(resolvedDir);
    const cfg = readProjectConfig(resolvedDir);
    const { logPath } = getProjectConfigPaths(resolvedDir);
    return {
      ok: true,
      projectName: path.basename(resolvedDir),
      projectDir: resolvedDir,
      port: active?.port ?? cfg?.port ?? null,
      previewUrl: active?.previewUrl ?? cfg?.previewUrl ?? null,
      sessionId: active?.sessionId ?? null,
      pid: active?.pid ?? null,
      cwd: active?.cwd ?? resolvedDir,
      logPath,
      running: Boolean(active?.running),
    };
  }

  return {
    isPortAvailable,
    readProjectConfig,
    writeProjectConfig,
    ensureProjectPort,
    startOrRunProject,
    stopProject,
    restartProject,
    getProjectState,
    killDescendantProcessesWindows,
    listActiveProjects: () => Array.from(projectRuns.values()),
  };
}

module.exports = {
  FORGEX_RESERVED_PORTS,
  isPortAvailable,
  readProjectConfig,
  writeProjectConfig,
  killDescendantProcessesWindows,
  createProjectRuntimeManager,
};
