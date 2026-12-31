const { spawnSync } = require('node:child_process');
const WebSocket = require('ws');

function parseArgs(argv) {
  const out = {};
  for (let i = 2; i < argv.length; i += 1) {
    const key = argv[i];
    if (key === '--url' && argv[i + 1]) {
      out.url = argv[++i];
    } else if (key === '--session' && argv[i + 1]) {
      out.session = argv[++i];
    } else if (key === '--client' && argv[i + 1]) {
      out.client = argv[++i];
    } else if (key === '--cwd' && argv[i + 1]) {
      out.cwd = argv[++i];
    } else if (key === '--shell' && argv[i + 1]) {
      out.shell = argv[++i];
    }
  }
  return out;
}

function launchFallbackShell(cwd, shellName, reason) {
  if (reason) {
    console.error(`\r\n[ForgeX Shared Terminal] ${reason}`);
    console.error('[ForgeX Shared Terminal] Starting local Windows PowerShell in workspace...\r\n');
  }
  const exe = shellName === 'cmd' ? 'cmd.exe' : 'powershell.exe';
  const args = shellName === 'cmd' ? [] : ['-NoLogo', '-NoExit'];
  const res = spawnSync(exe, args, {
    cwd: cwd || process.cwd(),
    stdio: 'inherit',
  });
  process.exit(res.status ?? 0);
}

function connectToForgeX({ url, session, client, cwd, shell }, attempt = 0) {
  const cols = process.stdout.columns || 120;
  const rows = process.stdout.rows || 30;
  const clientId = client || `wt-${process.pid}`;
  const wsUrl = `${url}?sessionId=${encodeURIComponent(session)}&clientId=${encodeURIComponent(clientId)}&kind=wt&cols=${cols}&rows=${rows}`;

  const ws = new WebSocket(wsUrl);
  let restored = false;
  let receivedReady = false;
  let exitedCleanly = false;
  let stdinHandler = null;
  let resizeHandler = null;

  const restoreStdin = () => {
    if (restored) return;
    restored = true;
    try {
      if (stdinHandler) process.stdin.removeListener('data', stdinHandler);
      if (resizeHandler) process.stdout.removeListener('resize', resizeHandler);
      if (process.stdin.isTTY && typeof process.stdin.setRawMode === 'function') {
        process.stdin.setRawMode(false);
      }
      process.stdin.pause();
    } catch {
      // ignore
    }
  };

  ws.on('open', () => {
    if (process.stdin.isTTY && typeof process.stdin.setRawMode === 'function') {
      process.stdin.setRawMode(true);
    }
    process.stdin.resume();

    stdinHandler = (chunk) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'data', data: chunk.toString('utf8') }));
      }
    };
    resizeHandler = () => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(
          JSON.stringify({
            type: 'resize',
            cols: process.stdout.columns || 120,
            rows: process.stdout.rows || 30,
          }),
        );
      }
    };

    process.stdin.on('data', stdinHandler);
    process.stdout.on('resize', resizeHandler);
  });

  ws.on('message', (raw) => {
    let msg = null;
    try {
      msg = JSON.parse(String(raw));
    } catch {
      return;
    }
    if (!msg || typeof msg !== 'object') return;

    if (msg.type === 'ready') {
      receivedReady = true;
      if (typeof msg.replay === 'string' && msg.replay.length > 0) {
        process.stdout.write(msg.replay);
      }
      return;
    }

    if (msg.type === 'data' && typeof msg.data === 'string') {
      process.stdout.write(msg.data);
      return;
    }

    if (msg.type === 'input-rejected' && msg.reason) {
      process.stderr.write(`\r\n[ForgeX Arbitration] ${msg.reason}\r\n`);
      return;
    }

    if (msg.type === 'error') {
      restoreStdin();
      ws.close();
      launchFallbackShell(cwd, shell, msg.error || 'Shared terminal session ended');
      return;
    }

    if (msg.type === 'exit') {
      exitedCleanly = true;
      restoreStdin();
      ws.close();
      process.exit(Number(msg.exitCode) || 0);
    }
  });

  ws.on('close', () => {
    restoreStdin();
    if (exitedCleanly) {
      process.exit(0);
    }
    if (!receivedReady && attempt < 3) {
      setTimeout(() => {
        connectToForgeX({ url, session, client: clientId, cwd, shell }, attempt + 1);
      }, 300);
      return;
    }
    launchFallbackShell(cwd, shell, 'Disconnected from ForgeX terminal session');
  });

  ws.on('error', (err) => {
    restoreStdin();
    if (!receivedReady && attempt < 3) {
      setTimeout(() => {
        connectToForgeX({ url, session, client: clientId, cwd, shell }, attempt + 1);
      }, 300);
      return;
    }
    launchFallbackShell(cwd, shell, err?.message || 'Could not reach ForgeX terminal bridge');
  });

  process.on('SIGINT', () => {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'data', data: '\x03' }));
    }
  });
}

function main() {
  const args = parseArgs(process.argv);
  if (!args.url || !args.session) {
    launchFallbackShell(args.cwd, args.shell, 'Missing --url or --session arguments.');
    return;
  }
  connectToForgeX(args, 0);
}

main();
