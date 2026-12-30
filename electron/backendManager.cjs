const { spawn, execFile } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const IMAGES = {
  'docker-canvas': 'ghcr.io/openhands/agent-canvas:latest',
  'docker-server': 'ghcr.io/openhands/agent-server:latest',
  'npm-canvas': '@openhands/agent-canvas',
};

function execCheck(cmd, args, timeoutMs = 4000) {
  return new Promise((resolve) => {
    execFile(cmd, args, { timeout: timeoutMs }, (err, stdout, stderr) => {
      resolve({
        ok: !err,
        stdout: (stdout || '').trim(),
        stderr: (stderr || '').trim(),
        code: err ? err.code : 0,
      });
    });
  });
}

function createBackendManager({ secretsStore, daytonaManager, onEvent }) {
  let childProc = null;
  let activeContainerName = null;
  let logs = [];

  let state = {
    mode: 'auto', // 'auto' | 'docker-canvas' | 'npm-canvas' | 'docker-server' | 'daytona' | 'remote'
    resolvedDriver: null,
    status: 'stopped', // 'stopped' | 'starting' | 'running' | 'error'
    port: 8000,
    remoteUrl: 'https://app.all-hands.dev',
    daytonaApiUrl: 'https://app.daytona.io/api',
    daytonaTarget: 'us',
    daytonaSandboxId: null,
    daytonaPreviewUrl: null,
    projectsDir: path.join(os.homedir(), 'projects'),
    imageOrVersion: IMAGES['docker-canvas'],
    serverVersion: null,
    healthy: false,
    ready: false,
    lastError: null,
    dockerAvailable: null,
    dockerDaemonRunning: null,
    activeProfileId: null,
  };

  function pushLog(stream, rawLine) {
    const line = secretsStore.redactSecrets(String(rawLine || '').trimEnd());
    if (!line) return;
    const entry = { ts: Date.now(), stream, line };
    logs.push(entry);
    if (logs.length > 300) {
      logs = logs.slice(-300);
    }
    emit('log', entry);
  }

  function emit(type, payload) {
    if (typeof onEvent === 'function') {
      onEvent({ type, payload, status: getStatus() });
    }
  }

  function getStatus() {
    const resolvedBaseUrl =
      state.mode === 'remote'
        ? state.remoteUrl.replace(/\/+$/, '')
        : state.mode === 'daytona' && state.daytonaPreviewUrl
          ? state.daytonaPreviewUrl.replace(/\/+$/, '')
          : `http://127.0.0.1:${state.port}`;
    return {
      ...state,
      isRemote: state.mode === 'remote',
      baseUrl: resolvedBaseUrl,
    };
  }

  function getLogs() {
    return logs;
  }

  async function detectDocker() {
    const ver = await execCheck('docker', ['--version']);
    if (!ver.ok) {
      state.dockerAvailable = false;
      state.dockerDaemonRunning = false;
      return { installed: false, running: false, reason: 'Docker CLI not found on PATH. Install Docker Desktop or switch to @openhands/agent-canvas / Remote backend.' };
    }
    state.dockerAvailable = true;
    const info = await execCheck('docker', ['info', '--format', '{{.ServerVersion}}'], 5000);
    if (!info.ok) {
      state.dockerDaemonRunning = false;
      return {
        installed: true,
        running: false,
        reason: 'Docker is installed, but the Docker daemon is not running. Start Docker Desktop or use @openhands/agent-canvas / Remote backend.',
      };
    }
    state.dockerDaemonRunning = true;
    return { installed: true, running: true, version: info.stdout };
  }

  async function checkHealth() {
    const base = getStatus().baseUrl;
    const headers = {};
    if (state.mode === 'remote') {
      const apiKey = secretsStore.getRemoteApiKeyDecrypted();
      if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
    } else {
      const sessionKey = secretsStore.getExtraSecretDecrypted('sessionApiKey');
      if (sessionKey) headers['X-Session-API-Key'] = sessionKey;
    }

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3500);
      const healthRes = await fetch(`${base}/health`, { headers, signal: controller.signal });
      clearTimeout(timer);

      let ready = healthRes.ok;
      let serverVersion = state.serverVersion;

      if (healthRes.ok) {
        try {
          const readyRes = await fetch(`${base}/ready`, { headers });
          if (readyRes.ok) ready = true;
        } catch {
          // /ready optional on some canvas builds
        }
        try {
          const infoRes = await fetch(`${base}/server_info`, { headers });
          if (infoRes.ok) {
            const info = await infoRes.json();
            serverVersion = info.version || info.app_version || serverVersion;
          }
        } catch {
          // /server_info optional
        }
      }

      state.healthy = healthRes.ok;
      state.ready = ready;
      state.serverVersion = serverVersion;
      if (healthRes.ok && state.status === 'starting') {
        state.status = 'running';
      }
      if (healthRes.ok) state.lastError = null;
      emit('status', getStatus());
      return { ok: healthRes.ok, status: healthRes.status, ready, serverVersion };
    } catch (err) {
      state.healthy = false;
      state.ready = false;
      const msg = secretsStore.redactSecrets(err && err.message ? err.message : 'Health check failed');
      if (state.mode === 'remote') {
        state.lastError = msg;
      }
      emit('status', getStatus());
      return { ok: false, error: msg };
    }
  }

  async function spawnDocker(driver, envMap) {
    const image = IMAGES[driver];
    const projectsDir = state.projectsDir || path.join(os.homedir(), 'projects');
    fs.mkdirSync(projectsDir, { recursive: true });
    activeContainerName = `forgex-openhands-${Date.now()}`;

    const envArgs = [];
    for (const [k, v] of Object.entries(envMap)) {
      if (v) envArgs.push('-e', `${k}=${v}`);
    }

    const args = [
      'run',
      '--rm',
      '--name',
      activeContainerName,
      '-p',
      `127.0.0.1:${state.port}:8000`,
      '-v',
      'openhands-data:/home/openhands/.openhands',
      '-v',
      `${projectsDir}:/projects`,
      ...envArgs,
      image,
    ];

    state.resolvedDriver = driver;
    state.imageOrVersion = image;
    pushLog('system', `Starting ${driver} (${image}) on port ${state.port}...`);

    childProc = spawn('docker', args, { stdio: ['ignore', 'pipe', 'pipe'] });
    attachProcessListeners(childProc);
  }

  async function spawnNpmCanvas(envMap) {
    const projectsDir = state.projectsDir || path.join(os.homedir(), 'projects');
    fs.mkdirSync(projectsDir, { recursive: true });
    state.resolvedDriver = 'npm-canvas';
    state.imageOrVersion = IMAGES['npm-canvas'];
    pushLog('system', `Starting @openhands/agent-canvas on port ${state.port}...`);

    const npxCmd = process.platform === 'win32' ? 'npx.cmd' : 'npx';
    childProc = spawn(
      npxCmd,
      ['--yes', '@openhands/agent-canvas', '--port', String(state.port)],
      {
        cwd: projectsDir,
        env: { ...process.env, ...envMap, PORT: String(state.port) },
        stdio: ['ignore', 'pipe', 'pipe'],
      },
    );
    attachProcessListeners(childProc);
  }

  function attachProcessListeners(proc) {
    proc.stdout?.on('data', (chunk) => {
      for (const line of String(chunk).split(/\r?\n/)) {
        if (line) pushLog('stdout', line);
      }
    });
    proc.stderr?.on('data', (chunk) => {
      for (const line of String(chunk).split(/\r?\n/)) {
        if (line) pushLog('stderr', line);
      }
    });
    proc.on('error', (err) => {
      const msg = secretsStore.redactSecrets(err.message);
      state.status = 'error';
      state.healthy = false;
      state.lastError = msg;
      pushLog('error', `Process error: ${msg}`);
      emit('status', getStatus());
    });
    proc.on('exit', (code) => {
      pushLog('system', `Backend process exited with code ${code ?? 'null'}`);
      childProc = null;
      activeContainerName = null;
      if (state.status !== 'stopped') {
        state.status = code === 0 ? 'stopped' : 'error';
        state.healthy = false;
        state.ready = false;
        if (code && code !== 0 && !state.lastError) {
          state.lastError = `Backend exited with status ${code}`;
        }
        emit('status', getStatus());
      }
    });
  }

  async function start(config = {}) {
    await stop();

    if (config.mode) state.mode = config.mode;
    if (config.port) state.port = Number(config.port) || 8000;
    if (config.remoteUrl) state.remoteUrl = config.remoteUrl;
    if (config.daytonaApiUrl) state.daytonaApiUrl = config.daytonaApiUrl;
    if (config.daytonaTarget !== undefined) state.daytonaTarget = config.daytonaTarget;
    if (config.projectsDir) state.projectsDir = config.projectsDir;
    if (config.activeProfileId !== undefined) state.activeProfileId = config.activeProfileId;

    state.lastError = null;

    if (state.mode === 'daytona') {
      if (!daytonaManager) {
        state.status = 'error';
        state.lastError = 'Daytona manager not initialized';
        emit('status', getStatus());
        return getStatus();
      }
      state.resolvedDriver = 'daytona';
      state.imageOrVersion = `daytona:${state.daytonaTarget || 'default'}`;
      state.status = 'starting';
      emit('status', getStatus());
      try {
        if (!secretsStore.getExtraSecretDecrypted('sessionApiKey')) {
          secretsStore.setExtraSecret('sessionApiKey', `fx-${crypto.randomBytes(16).toString('hex')}`);
        }
        const envMap = {
          ...secretsStore.getAllDecryptedSecretsForEnv(state.activeProfileId),
          RUNTIME: 'daytona',
          SESSION_API_KEY: secretsStore.getExtraSecretDecrypted('sessionApiKey'),
        };
        const res = await daytonaManager.provisionOpenHandsSandbox({
          apiUrl: state.daytonaApiUrl,
          target: state.daytonaTarget,
          envMap,
          port: state.port,
        });
        state.daytonaSandboxId = res.sandboxId;
        state.daytonaPreviewUrl = res.previewUrl;
        const health = await checkHealth();
        state.status = 'running';
        state.healthy = health.ok || Boolean(res.previewUrl);
        state.ready = true;
        emit('status', getStatus());
        return getStatus();
      } catch (err) {
        const msg = secretsStore.redactSecrets(
          err && err.message ? err.message : 'Failed to start Daytona sandbox',
        );
        state.status = 'error';
        state.healthy = false;
        state.lastError = msg;
        pushLog('error', msg);
        emit('status', getStatus());
        return getStatus();
      }
    }

    if (state.mode === 'remote') {
      state.resolvedDriver = 'remote';
      state.imageOrVersion = state.remoteUrl;
      state.status = 'starting';
      emit('status', getStatus());
      const health = await checkHealth();
      state.status = health.ok ? 'running' : 'error';
      if (!health.ok) {
        state.lastError = health.error || 'Unable to reach remote OpenHands backend';
      }
      pushLog('system', health.ok ? `Connected to remote backend ${state.remoteUrl}` : `Remote connection failed: ${state.lastError}`);
      emit('status', getStatus());
      return getStatus();
    }

    if (!secretsStore.getExtraSecretDecrypted('sessionApiKey')) {
      secretsStore.setExtraSecret('sessionApiKey', `fx-${crypto.randomBytes(16).toString('hex')}`);
    }
    const envMap = {
      ...secretsStore.getAllDecryptedSecretsForEnv(state.activeProfileId),
      SESSION_API_KEY: secretsStore.getExtraSecretDecrypted('sessionApiKey'),
    };

    const dockerCheck = await detectDocker();
    let targetDriver = state.mode;
    if (targetDriver === 'auto') {
      if (dockerCheck.installed && dockerCheck.running) {
        targetDriver = 'docker-canvas';
      } else {
        pushLog('system', dockerCheck.reason);
        targetDriver = 'npm-canvas';
      }
    }

    if ((targetDriver === 'docker-canvas' || targetDriver === 'docker-server') && !dockerCheck.running) {
      state.status = 'error';
      state.healthy = false;
      state.lastError = dockerCheck.reason;
      pushLog('error', dockerCheck.reason);
      emit('status', getStatus());
      return getStatus();
    }

    state.status = 'starting';
    emit('status', getStatus());

    if (targetDriver === 'npm-canvas') {
      await spawnNpmCanvas(envMap);
    } else {
      await spawnDocker(targetDriver, envMap);
    }

    // Poll /health briefly without blocking long
    for (let i = 0; i < 6; i += 1) {
      await new Promise((r) => setTimeout(r, 400));
      if (!childProc) break;
      const res = await checkHealth();
      if (res.ok) break;
    }

    return getStatus();
  }

  async function stop() {
    state.status = 'stopped';
    state.healthy = false;
    state.ready = false;

    if (daytonaManager && state.daytonaSandboxId) {
      await daytonaManager.stopSandbox();
      state.daytonaSandboxId = null;
      state.daytonaPreviewUrl = null;
    }
    if (activeContainerName) {
      const container = activeContainerName;
      activeContainerName = null;
      await execCheck('docker', ['stop', container], 5000);
    }
    if (childProc) {
      try {
        childProc.kill('SIGTERM');
      } catch {
        // ignore
      }
      childProc = null;
    }
    emit('status', getStatus());
    return getStatus();
  }

  async function restart(config = {}) {
    await stop();
    return start(config);
  }

  function updateConfig(config = {}) {
    if (config.mode) state.mode = config.mode;
    if (config.port) state.port = Number(config.port) || 8000;
    if (config.remoteUrl) state.remoteUrl = config.remoteUrl;
    if (config.daytonaApiUrl) state.daytonaApiUrl = config.daytonaApiUrl;
    if (config.daytonaTarget !== undefined) state.daytonaTarget = config.daytonaTarget;
    if (config.projectsDir) state.projectsDir = config.projectsDir;
    if (config.activeProfileId !== undefined) state.activeProfileId = config.activeProfileId;
    emit('status', getStatus());
    return getStatus();
  }

  return {
    getStatus,
    getLogs,
    detectDocker,
    checkHealth,
    start,
    stop,
    restart,
    updateConfig,
  };
}

module.exports = { createBackendManager, IMAGES };
