const { execFileSync, spawn } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const pty = require('node-pty');
const WebSocket = require('ws');
const {
  assertBoundedInt,
  assertString,
  resolveWorkspaceRoot,
} = require('./pathValidator.cjs');

const MAX_REPLAY_BYTES = 64 * 1024;
const VALID_SHELLS = new Set(['auto', 'powershell', 'pwsh', 'cmd', 'git-bash', 'wsl']);

function commandExistsOnWindows(exeName) {
  if (process.platform !== 'win32') return fs.existsSync(exeName);
  try {
    execFileSync('where.exe', [exeName], { stdio: 'ignore', windowsHide: true });
    return true;
  } catch {
    return false;
  }
}

function findGitBashPath() {
  if (process.platform !== 'win32') return null;
  const candidates = [
    process.env.GIT_BASH_PATH,
    'C:\\Program Files\\Git\\bin\\bash.exe',
    'C:\\Program Files (x86)\\Git\\bin\\bash.exe',
    path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Git', 'bin', 'bash.exe'),
  ].filter(Boolean);

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

function detectAvailableShells() {
  if (process.platform !== 'win32') {
    return [{ id: 'powershell', label: 'Default Shell', exe: process.env.SHELL || 'bash' }];
  }

  const shells = [];
  const hasPwsh = commandExistsOnWindows('pwsh.exe');
  if (hasPwsh) {
    shells.push({ id: 'pwsh', label: 'PowerShell 7 (pwsh)', exe: 'pwsh.exe' });
  }
  shells.push({
    id: 'powershell',
    label: hasPwsh ? 'Windows PowerShell 5.1' : 'PowerShell (powershell.exe)',
    exe: 'powershell.exe',
  });
  shells.push({ id: 'cmd', label: 'Command Prompt (cmd.exe)', exe: 'cmd.exe' });

  const gitBash = findGitBashPath();
  if (gitBash) {
    shells.push({ id: 'git-bash', label: 'Git Bash', exe: gitBash });
  }

  if (commandExistsOnWindows('wsl.exe')) {
    shells.push({ id: 'wsl', label: 'WSL', exe: 'wsl.exe' });
  }

  return shells;
}

function resolveShellExecutable(requestedShell = 'auto') {
  if (process.platform !== 'win32') {
    return { exe: process.env.SHELL || 'bash', args: [], shell: 'powershell' };
  }

  const shell = VALID_SHELLS.has(requestedShell) ? requestedShell : 'auto';
  const hasPwsh = commandExistsOnWindows('pwsh.exe');

  if (shell === 'auto') {
    return hasPwsh
      ? { exe: 'pwsh.exe', args: ['-NoLogo'], shell: 'pwsh' }
      : { exe: 'powershell.exe', args: ['-NoLogo'], shell: 'powershell' };
  }
  if (shell === 'pwsh') {
    if (!hasPwsh) {
      throw new Error('PowerShell 7 (pwsh.exe) is not installed on this machine.');
    }
    return { exe: 'pwsh.exe', args: ['-NoLogo'], shell: 'pwsh' };
  }
  if (shell === 'powershell') {
    return { exe: 'powershell.exe', args: ['-NoLogo'], shell: 'powershell' };
  }
  if (shell === 'cmd') {
    return { exe: 'cmd.exe', args: [], shell: 'cmd' };
  }
  if (shell === 'git-bash') {
    const gitBash = findGitBashPath();
    if (!gitBash) {
      throw new Error('Git Bash was not found. Install Git for Windows to use Git Bash.');
    }
    return { exe: gitBash, args: ['--login', '-i'], shell: 'git-bash' };
  }
  if (shell === 'wsl') {
    if (!commandExistsOnWindows('wsl.exe')) {
      throw new Error('WSL (wsl.exe) is not installed on this machine.');
    }
    return { exe: 'wsl.exe', args: [], shell: 'wsl' };
  }
  return { exe: 'powershell.exe', args: ['-NoLogo'], shell: 'powershell' };
}

function killProcessTreeWindows(pid) {
  if (!pid || process.platform !== 'win32') return;
  try {
    execFileSync('taskkill.exe', ['/PID', String(pid), '/T', '/F'], {
      stdio: 'ignore',
      windowsHide: true,
    });
  } catch {
    // Process may have already exited
  }
}

function createTerminalManager({ initialDir = process.cwd(), onData, onExit } = {}) {
  const sessions = new Map();
  const wss = new WebSocket.Server({ noServer: true });
  let standaloneServer = null;
  let wsEndpointUrl = null;
  let lastWtAutoLaunch = { key: '', ts: 0 };

  function appendReplay(session, chunk) {
    session.replayBuffer += chunk;
    if (session.replayBuffer.length > MAX_REPLAY_BYTES) {
      session.replayBuffer = session.replayBuffer.slice(-MAX_REPLAY_BYTES);
    }
  }

  function sendJson(ws, payload) {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }

  function broadcastJson(session, payload) {
    const raw = JSON.stringify(payload);
    for (const client of session.clients.values()) {
      if (client.ws.readyState === WebSocket.OPEN) {
        client.ws.send(raw);
      }
    }
  }

  function broadcastClientsState(session) {
    const clients = Array.from(session.clients.values()).map((c) => ({
      clientId: c.clientId,
      kind: c.kind,
      cols: c.cols,
      rows: c.rows,
      connectedAt: c.connectedAt,
      lastInputAt: c.lastInputAt,
    }));
    broadcastJson(session, {
      type: 'clients',
      sessionId: session.id,
      shell: session.shell,
      title: session.title,
      cwd: session.cwd,
      pid: session.pty.pid,
      activeWriterId: session.activeWriterId,
      lockedBy: session.lockedBy,
      clients,
    });
  }

  function createSession(options = {}) {
    const requestedShell =
      typeof options.shell === 'string' && VALID_SHELLS.has(options.shell)
        ? options.shell
        : 'auto';
    const safeCols = assertBoundedInt(options.cols, 'cols', 20, 400, 120);
    const safeRows = assertBoundedInt(options.rows, 'rows', 5, 150, 30);
    const startDir = resolveWorkspaceRoot(options.cwd, initialDir);
    const resolved = resolveShellExecutable(requestedShell);
    const id = `pty-${crypto.randomUUID().slice(0, 8)}`;
    const title =
      typeof options.title === 'string' && options.title.trim()
        ? options.title.trim().slice(0, 60)
        : resolved.shell;

    const customEnv = {};
    if (options.env && typeof options.env === 'object') {
      for (const [k, v] of Object.entries(options.env)) {
        if (typeof k === 'string' && typeof v === 'string') {
          customEnv[k] = v;
        }
      }
    }
    const sessionEnv = Object.keys(customEnv).length > 0 ? { ...process.env, ...customEnv } : process.env;
    const logFile = typeof options.logFile === 'string' && options.logFile ? options.logFile : null;

    const ptyProc = pty.spawn(resolved.exe, resolved.args, {
      name: 'xterm-256color',
      cols: safeCols,
      rows: safeRows,
      cwd: startDir,
      env: sessionEnv,
      useConpty: process.platform === 'win32',
    });

    const session = {
      id,
      title,
      shell: resolved.shell,
      exe: resolved.exe,
      cwd: startDir,
      pty: ptyProc,
      cols: safeCols,
      rows: safeRows,
      customEnv,
      logFile,
      replayBuffer: '',
      clients: new Map(),
      activeWriterId: null,
      lockedBy: null,
      exited: false,
      exitCode: null,
      createdAt: Date.now(),
    };

    ptyProc.onData((data) => {
      appendReplay(session, data);
      if (session.logFile) {
        try {
          const cleanLog = String(data).replace(
            /[\u001b\u009b][[()#;?]*(?:[0-9]{1,4}(?:;[0-9]{0,4})*)?[0-9A-ORZcf-nqry=><~]/g,
            '',
          );
          fs.mkdirSync(path.dirname(session.logFile), { recursive: true });
          fs.appendFileSync(session.logFile, cleanLog, 'utf8');
        } catch {
          // ignore log append failure
        }
      }
      broadcastJson(session, { type: 'data', data });
      if (typeof onData === 'function') {
        onData({ sessionId: session.id, data });
      }
    });

    ptyProc.onExit(({ exitCode, signal }) => {
      session.exited = true;
      session.exitCode = exitCode;
      broadcastJson(session, { type: 'exit', exitCode, signal });
      if (typeof onExit === 'function') {
        onExit({ sessionId: session.id, exitCode, signal });
      }
    });

    sessions.set(id, session);

    return {
      ok: true,
      sessionId: id,
      title: session.title,
      shell: session.shell,
      exe: session.exe,
      pid: ptyProc.pid,
      cwd: session.cwd,
      cols: session.cols,
      rows: session.rows,
      wsUrl: wsEndpointUrl,
      availableShells: detectAvailableShells(),
      windowsTerminalAvailable:
        process.platform === 'win32' && commandExistsOnWindows('wt.exe'),
    };
  }

  function writeToSession(sessionId, data) {
    const cleanId = assertString(sessionId, 'sessionId', { maxLength: 128 });
    const text = assertString(data, 'data', { maxLength: 65536, allowEmpty: true });
    const session = sessions.get(cleanId);
    if (!session) {
      throw new Error(`Terminal session not found: ${cleanId}`);
    }
    if (session.exited) {
      return { ok: false, error: 'Terminal process has exited' };
    }
    session.pty.write(text);
    return { ok: true };
  }

  function resizeSession(sessionId, cols, rows) {
    const cleanId = assertString(sessionId, 'sessionId', { maxLength: 128 });
    const safeCols = assertBoundedInt(cols, 'cols', 20, 400, 120);
    const safeRows = assertBoundedInt(rows, 'rows', 5, 150, 30);
    const session = sessions.get(cleanId);
    if (!session) {
      return { ok: false, error: 'Terminal session not found' };
    }
    if (session.exited) {
      return { ok: false, error: 'Terminal process has exited' };
    }
    session.cols = safeCols;
    session.rows = safeRows;
    try {
      session.pty.resize(safeCols, safeRows);
      return { ok: true, cols: safeCols, rows: safeRows };
    } catch (err) {
      return { ok: false, error: err?.message || 'Resize failed' };
    }
  }

  function renameSession(sessionId, title) {
    const cleanId = assertString(sessionId, 'sessionId', { maxLength: 128 });
    const cleanTitle = assertString(title, 'title', { maxLength: 80 }).trim();
    const session = sessions.get(cleanId);
    if (!session) {
      return { ok: false, error: 'Terminal session not found' };
    }
    session.title = cleanTitle;
    broadcastClientsState(session);
    return { ok: true, title: cleanTitle };
  }

  function setSessionLogging(sessionId, logFile) {
    const cleanId = assertString(sessionId, 'sessionId', { maxLength: 128 });
    const session = sessions.get(cleanId);
    if (!session) return { ok: false, error: 'PTY session not found' };
    session.logFile = logFile || null;
    return { ok: true, logFile: session.logFile };
  }

  function getSessionInfo(sessionId) {
    const session = sessions.get(sessionId);
    if (!session) return { ok: false, error: 'PTY session not found' };
    return {
      ok: true,
      sessionId: session.id,
      title: session.title,
      shell: session.shell,
      exe: session.exe,
      pid: session.pty.pid,
      cwd: session.cwd,
      cols: session.cols,
      rows: session.rows,
      logFile: session.logFile || null,
      exited: session.exited,
      exitCode: session.exitCode,
      activeWriterId: session.activeWriterId,
      lockedBy: session.lockedBy,
      wsUrl: wsEndpointUrl,
      clients: Array.from(session.clients.values()).map((c) => ({
        clientId: c.clientId,
        kind: c.kind,
        cols: c.cols,
        rows: c.rows,
        connectedAt: c.connectedAt,
        lastInputAt: c.lastInputAt,
      })),
    };
  }

  function killSession(sessionId) {
    const cleanId = assertString(sessionId, 'sessionId', { maxLength: 128 });
    const session = sessions.get(cleanId);
    if (!session) return { ok: true };
    const pid = session.pty?.pid;
    try {
      session.pty.kill();
    } catch {
      // ignore
    }
    killProcessTreeWindows(pid);
    for (const client of session.clients.values()) {
      try {
        client.ws.close();
      } catch {
        // ignore
      }
    }
    sessions.delete(cleanId);
    return { ok: true };
  }

  function restartSession(sessionId, overrides = {}) {
    const existing = sessions.get(sessionId);
    const opts = existing
      ? {
          cwd: overrides.cwd || existing.cwd,
          shell: overrides.shell || existing.shell,
          cols: overrides.cols || existing.cols,
          rows: overrides.rows || existing.rows,
          title: overrides.title || existing.title,
          env: overrides.env || existing.customEnv,
          logFile: overrides.logFile || existing.logFile,
        }
      : overrides;
    if (existing) {
      killSession(sessionId);
    }
    return createSession(opts);
  }

  function attachWsClient(ws, { sessionId, clientId, kind = 'forgex', cols, rows }) {
    const session = sessions.get(sessionId);
    if (!session) {
      sendJson(ws, { type: 'error', error: `Session ${sessionId} not found` });
      ws.close();
      return;
    }

    const cid = clientId || `${kind}-${crypto.randomUUID().slice(0, 6)}`;
    const client = {
      clientId: cid,
      kind: kind === 'wt' ? 'wt' : 'forgex',
      ws,
      cols: Math.max(20, Math.min(400, Number(cols) || session.cols)),
      rows: Math.max(5, Math.min(150, Number(rows) || session.rows)),
      connectedAt: Date.now(),
      lastInputAt: 0,
    };

    session.clients.set(cid, client);

    sendJson(ws, {
      type: 'ready',
      sessionId: session.id,
      clientId: cid,
      title: session.title,
      shell: session.shell,
      pid: session.pty.pid,
      cwd: session.cwd,
      cols: session.cols,
      rows: session.rows,
      replay: session.replayBuffer,
    });

    if (session.exited) {
      sendJson(ws, { type: 'exit', exitCode: session.exitCode ?? 0 });
    }

    broadcastClientsState(session);

    ws.on('message', (rawMsg) => {
      let msg = null;
      try {
        msg = JSON.parse(String(rawMsg));
      } catch {
        return;
      }
      if (!msg || typeof msg !== 'object') return;

      if (msg.type === 'data' && typeof msg.data === 'string') {
        if (session.exited) return;

        if (session.lockedBy && session.lockedBy !== cid) {
          sendJson(ws, {
            type: 'input-rejected',
            lockedBy: session.lockedBy,
            reason: `Input locked by ${session.lockedBy}`,
          });
          return;
        }

        client.lastInputAt = Date.now();
        if (session.activeWriterId !== cid) {
          session.activeWriterId = cid;
          if (client.cols !== session.cols || client.rows !== session.rows) {
            session.cols = client.cols;
            session.rows = client.rows;
            try {
              session.pty.resize(client.cols, client.rows);
            } catch {
              // ignore
            }
          }
          broadcastClientsState(session);
        }

        session.pty.write(msg.data);
        return;
      }

      if (msg.type === 'resize') {
        const nextCols = Math.max(20, Math.min(400, Number(msg.cols) || session.cols));
        const nextRows = Math.max(5, Math.min(150, Number(msg.rows) || session.rows));
        client.cols = nextCols;
        client.rows = nextRows;

        const canResize =
          !session.activeWriterId ||
          session.activeWriterId === cid ||
          session.clients.size <= 1;

        if (canResize && !session.exited && (nextCols !== session.cols || nextRows !== session.rows)) {
          session.cols = nextCols;
          session.rows = nextRows;
          try {
            session.pty.resize(nextCols, nextRows);
          } catch {
            // ignore
          }
        }
        return;
      }

      if (msg.type === 'lock') {
        if (msg.acquire) {
          if (!session.lockedBy || session.lockedBy === cid || msg.force) {
            session.lockedBy = cid;
            session.activeWriterId = cid;
          }
        } else if (session.lockedBy === cid || msg.force) {
          session.lockedBy = null;
        }
        broadcastClientsState(session);
      }
    });

    ws.on('close', () => {
      session.clients.delete(cid);
      if (session.lockedBy === cid) {
        session.lockedBy = null;
      }
      if (session.activeWriterId === cid) {
        const remaining = Array.from(session.clients.keys());
        session.activeWriterId = remaining[0] || null;
      }
      broadcastClientsState(session);
    });
  }

  function handleUpgrade(req, socket, head, prefix = '/__forgex/pty') {
    const parsed = new URL(req.url || '/', 'http://127.0.0.1');
    if (parsed.pathname !== prefix) return false;

    wss.handleUpgrade(req, socket, head, (ws) => {
      attachWsClient(ws, {
        sessionId: parsed.searchParams.get('sessionId') || '',
        clientId: parsed.searchParams.get('clientId') || '',
        kind: parsed.searchParams.get('kind') || 'forgex',
        cols: parsed.searchParams.get('cols'),
        rows: parsed.searchParams.get('rows'),
      });
    });
    return true;
  }

  function resolveHttpHost(addr) {
    if (!addr || typeof addr !== 'object') return 'localhost';
    const raw = addr.address;
    if (!raw || raw === '::' || raw === '::1') return 'localhost';
    if (raw === '0.0.0.0') return '127.0.0.1';
    return raw;
  }

  function resolveNodeBinary() {
    if (!process.versions.electron) return process.execPath;
    if (process.platform === 'win32') {
      try {
        const found = execFileSync('where.exe', ['node.exe'], {
          encoding: 'utf8',
          windowsHide: true,
        })
          .split(/\r?\n/)
          .map((l) => l.trim())
          .find(Boolean);
        if (found) return found;
      } catch {
        // fallback below
      }
    }
    return 'node';
  }

  function attachToHttpServer(httpServer, pathPrefix = '/__forgex/pty') {
    const addr = httpServer.address();
    if (addr && typeof addr === 'object' && addr.port) {
      wsEndpointUrl = `ws://${resolveHttpHost(addr)}:${addr.port}${pathPrefix}`;
    } else {
      httpServer.once('listening', () => {
        const a = httpServer.address();
        if (a && typeof a === 'object' && a.port) {
          wsEndpointUrl = `ws://${resolveHttpHost(a)}:${a.port}${pathPrefix}`;
        }
      });
    }

    httpServer.on('upgrade', (req, socket, head) => {
      handleUpgrade(req, socket, head, pathPrefix);
    });
  }

  function startStandaloneWsServer() {
    if (standaloneServer) return Promise.resolve(wsEndpointUrl);
    const http = require('node:http');
    return new Promise((resolve) => {
      const server = http.createServer();
      server.on('upgrade', (req, socket, head) => {
        const handled = handleUpgrade(req, socket, head, '/pty');
        if (!handled) socket.destroy();
      });
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        const port = typeof addr === 'object' && addr ? addr.port : 0;
        standaloneServer = server;
        wsEndpointUrl = `ws://127.0.0.1:${port}/pty`;
        resolve(wsEndpointUrl);
      });
    });
  }

  function openWindowsTerminalForSession({
    sessionId,
    cwd,
    shell = 'auto',
    attachShared = true,
    force = false,
  } = {}) {
    if (process.platform !== 'win32') {
      return {
        ok: false,
        error: 'Windows Terminal (wt.exe) is only available on Windows',
      };
    }

    const session = sessionId ? sessions.get(sessionId) : null;
    const targetDir = resolveWorkspaceRoot((session && session.cwd) || cwd, initialDir);
    const resolvedShell = resolveShellExecutable((session && session.shell) || shell);
    const targetSessionId = session ? session.id : sessionId;

    const launchKey = `${targetSessionId || targetDir}|${resolvedShell.shell}`;
    const now = Date.now();
    if (!force && lastWtAutoLaunch.key === launchKey && now - lastWtAutoLaunch.ts < 4000) {
      return {
        ok: true,
        alreadyOpen: true,
        sessionId: targetSessionId,
        cwd: targetDir,
        shell: resolvedShell.shell,
        launcher: 'wt.exe',
      };
    }
    lastWtAutoLaunch = { key: launchKey, ts: now };

    if (!force && session) {
      const hasWt = Array.from(session.clients.values()).some((c) => c.kind === 'wt');
      if (hasWt) {
        return {
          ok: true,
          alreadyOpen: true,
          sessionId: session.id,
          cwd: targetDir,
          shell: resolvedShell.shell,
          launcher: 'wt.exe',
        };
      }
    }

    const hasWtExe = commandExistsOnWindows('wt.exe');
    const attachScript = path.resolve(__dirname, '..', 'scripts', 'wtAttachClient.cjs');
    const nodeRunner = resolveNodeBinary();

    const commandArgs =
      attachShared && targetSessionId && wsEndpointUrl && fs.existsSync(attachScript)
        ? [
            nodeRunner,
            attachScript,
            '--url',
            wsEndpointUrl,
            '--session',
            targetSessionId,
            '--cwd',
            targetDir,
            '--shell',
            resolvedShell.shell,
          ]
        : [resolvedShell.exe, ...resolvedShell.args];

    if (hasWtExe) {
      const title = `ForgeX (${resolvedShell.shell})`;
      const wtArgs = [
        '-w',
        'forgex',
        'new-tab',
        '-d',
        targetDir,
        '--title',
        title,
        ...commandArgs,
      ];
      try {
        const child = spawn('wt.exe', wtArgs, {
          detached: true,
          stdio: 'ignore',
          windowsHide: false,
        });
        child.on('error', () => {
          const fallback = spawn('powershell.exe', ['-NoExit'], {
            cwd: targetDir,
            detached: true,
            stdio: 'ignore',
            windowsHide: false,
          });
          fallback.on('error', () => {});
          fallback.unref();
        });
        child.unref();
        return {
          ok: true,
          sessionId: targetSessionId,
          cwd: targetDir,
          shell: resolvedShell.shell,
          wsUrl: wsEndpointUrl,
          launcher: 'wt.exe',
        };
      } catch (err) {
        return {
          ok: false,
          error: err?.message || 'Failed to launch Windows Terminal',
        };
      }
    }

    // Fallback to powershell.exe directly when wt.exe is not installed
    try {
      const fallback = spawn('powershell.exe', ['-NoExit'], {
        cwd: targetDir,
        detached: true,
        stdio: 'ignore',
        windowsHide: false,
      });
      fallback.unref();
      return {
        ok: true,
        sessionId: targetSessionId,
        cwd: targetDir,
        shell: 'powershell',
        launcher: 'powershell.exe',
      };
    } catch (err) {
      return {
        ok: false,
        error: err?.message || 'Failed to launch PowerShell',
      };
    }
  }

  function closeAll() {
    for (const id of Array.from(sessions.keys())) {
      killSession(id);
    }
    if (standaloneServer) {
      try {
        standaloneServer.close();
      } catch {
        // ignore
      }
      standaloneServer = null;
    }
  }

  return {
    detectAvailableShells,
    resolveShellExecutable,
    create: createSession,
    createSession,
    write: writeToSession,
    resize: resizeSession,
    rename: renameSession,
    kill: killSession,
    closeSession: killSession,
    restart: restartSession,
    getSessionInfo,
    setSessionLogging,
    attachToHttpServer,
    startStandaloneWsServer,
    handleUpgrade,
    closeAll,
    openWindowsTerminal: openWindowsTerminalForSession,
    openWindowsTerminalForSession,
    getSessionsCount: () => sessions.size,
  };
}

module.exports = {
  createTerminalManager,
  createPtyHost: createTerminalManager,
  detectAvailableShells,
  resolveShellExecutable,
};
