const { app, BrowserWindow, ipcMain, safeStorage, dialog } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { createSecretsStore } = require('./secretsStore.cjs');
const { createDaytonaManager } = require('./daytonaManager.cjs');
const { createBackendManager } = require('./backendManager.cjs');
const { createProxyClient } = require('./proxyClient.cjs');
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
} = require('../scripts/workspaceBridge.cjs');
const { createTerminalManager } = require('./terminalManager.cjs');
const { createTaskService } = require('./taskService.cjs');
const { createDiagnosticsService } = require('./diagnosticsService.cjs');
const { createProjectRuntimeManager } = require('./projectRuntime.cjs');
const { assertBoundedInt, assertString } = require('./pathValidator.cjs');

let mainWindow = null;

function getDataFilePath() {
  return path.join(app.getPath('userData'), 'forgex-state.json');
}

function readPersistedData() {
  try {
    const filePath = getDataFilePath();
    if (!fs.existsSync(filePath)) return null;
    return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
  } catch {
    return null;
  }
}

function writePersistedData(payload) {
  try {
    const filePath = getDataFilePath();
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(payload, null, 2), 'utf-8');
    return true;
  } catch {
    return false;
  }
}

function sendToRenderer(channel, payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, payload);
  }
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1320,
    height: 860,
    minWidth: 360,
    minHeight: 540,
    backgroundColor: '#0a0a0a',
    title: 'ForgeX',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    mainWindow.loadURL(devUrl);
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }
}

app.whenReady().then(() => {
  const secretsStore = createSecretsStore({
    userDataDir: app.getPath('userData'),
    safeStorage,
  });

  const daytonaManager = createDaytonaManager({
    secretsStore,
    onLog: (stream, line) =>
      sendToRenderer('openhands:backend:event', {
        type: 'log',
        payload: { ts: Date.now(), stream, line },
      }),
  });

  const backendManager = createBackendManager({
    secretsStore,
    daytonaManager,
    onEvent: (event) => sendToRenderer('openhands:backend:event', event),
  });

  const proxyClient = createProxyClient({
    backendManager,
    secretsStore,
    onWsEvent: (event) => sendToRenderer('openhands:ws:event', event),
  });

  const diagnosticsService = createDiagnosticsService({
    workspaceRoot: process.cwd(),
    onChange: (problems) => sendToRenderer('forgex:diagnostics:changed', problems),
  });

  const terminalManager = createTerminalManager({
    initialDir: process.cwd(),
    onData: (payload) => {
      sendToRenderer('forgex:terminal:data', payload);
      diagnosticsService.ingestOutput(payload.data);
    },
    onExit: (payload) => sendToRenderer('forgex:terminal:exit', payload),
  });
  void terminalManager.startStandaloneWsServer();

  const taskService = createTaskService({
    terminalManager,
    diagnosticsService,
    initialDir: process.cwd(),
    onStatus: (status) => sendToRenderer('forgex:run:status', status),
  });

  const projectRuntime = createProjectRuntimeManager({
    terminalManager,
    workspaceRoot: process.cwd(),
    onProjectStatus: (status) => sendToRenderer('forgex:run:projectStatus', status),
  });

  // Workspace storage
  ipcMain.handle('forgex:storage:load', () => readPersistedData());
  ipcMain.handle('forgex:storage:save', (_event, payload) => writePersistedData(payload));

  // Secrets vault (OS keychain / safeStorage — never returns raw values after save)
  ipcMain.handle('openhands:secrets:summary', () => secretsStore.getMaskedSummary());
  ipcMain.handle('openhands:secrets:setLlmKey', (_e, { profileId, apiKey }) => ({
    masked: secretsStore.setLlmKey(profileId, apiKey),
  }));
  ipcMain.handle('openhands:secrets:setRemoteKey', (_e, { apiKey }) => ({
    masked: secretsStore.setRemoteApiKey(apiKey),
  }));
  ipcMain.handle('openhands:secrets:setIntegrationToken', (_e, { provider, token }) => ({
    masked: secretsStore.setIntegrationToken(provider, token),
  }));
  ipcMain.handle('openhands:secrets:setExtraSecret', (_e, { keyName, value }) => ({
    masked: secretsStore.setExtraSecret(keyName, value),
  }));
  ipcMain.handle('openhands:secrets:setCustomSecret', (_e, { name, value }) => {
    secretsStore.setCustomSecret(name, value);
    return secretsStore.listCustomSecretsMetadata();
  });
  ipcMain.handle('openhands:secrets:deleteCustomSecret', (_e, { name }) => {
    secretsStore.deleteCustomSecret(name);
    return secretsStore.listCustomSecretsMetadata();
  });

  // Integration connection check executed in main process so tokens never leave main
  ipcMain.handle('openhands:integrations:test', async (_e, { provider }) => {
    const token = secretsStore.getIntegrationTokenDecrypted(provider);
    if (!token) {
      return { ok: false, error: `No ${provider} token saved` };
    }
    try {
      if (provider === 'github') {
        const res = await fetch('https://api.github.com/user', {
          headers: { Authorization: `Bearer ${token}`, 'User-Agent': 'ForgeX' },
        });
        if (!res.ok) return { ok: false, error: `GitHub returned HTTP ${res.status}` };
        const user = await res.json();
        return { ok: true, account: user.login };
      }
      if (provider === 'gitlab') {
        const res = await fetch('https://gitlab.com/api/v4/user', {
          headers: { 'PRIVATE-TOKEN': token },
        });
        if (!res.ok) return { ok: false, error: `GitLab returned HTTP ${res.status}` };
        const user = await res.json();
        return { ok: true, account: user.username };
      }
      return { ok: true, account: `${provider} token stored` };
    } catch (err) {
      return {
        ok: false,
        error: secretsStore.redactSecrets(err && err.message ? err.message : 'Connection failed'),
      };
    }
  });

  // Managed backend lifecycle
  ipcMain.handle('openhands:backend:status', () => backendManager.getStatus());
  ipcMain.handle('openhands:backend:logs', () => backendManager.getLogs());
  ipcMain.handle('openhands:backend:detectDocker', () => backendManager.detectDocker());
  ipcMain.handle('openhands:backend:health', () => backendManager.checkHealth());
  ipcMain.handle('openhands:backend:start', (_e, config) => backendManager.start(config));
  ipcMain.handle('openhands:backend:stop', () => backendManager.stop());
  ipcMain.handle('openhands:backend:restart', (_e, config) => backendManager.restart(config));
  ipcMain.handle('openhands:backend:updateConfig', (_e, config) => backendManager.updateConfig(config));
  ipcMain.handle('openhands:backend:pickProjectsDir', async () => {
    const res = await dialog.showOpenDialog(mainWindow, {
      properties: ['openDirectory', 'createDirectory'],
    });
    if (res.canceled || res.filePaths.length === 0) return null;
    return res.filePaths[0];
  });

  // Daytona sandbox management
  ipcMain.handle('openhands:daytona:test', (_e, opts) => daytonaManager.testConnection(opts));
  ipcMain.handle('openhands:daytona:exec', (_e, { command }) =>
    daytonaManager.execCommand(command),
  );
  ipcMain.handle('openhands:daytona:stop', () => daytonaManager.stopSandbox());
  ipcMain.handle('openhands:daytona:info', () => daytonaManager.getActiveInfo());

  // Local workspace file inspection, cloned repo discovery & VS Code launch
  ipcMain.handle('forgex:workspace:listRepos', async (_e, { withStatus } = {}) => {
    try {
      const repos = withStatus
        ? await getReposDetailedStatus(process.cwd())
        : discoverClonedRepos(process.cwd());
      return { ok: true, repos };
    } catch (err) {
      return { ok: false, repos: [], error: err?.message || 'Failed listing repos' };
    }
  });

  ipcMain.handle('forgex:workspace:syncRepos', async () => {
    try {
      const results = await syncAllClonedRepos(process.cwd());
      return { ok: true, results };
    } catch (err) {
      return { ok: false, results: [], error: err?.message || 'Sync failed' };
    }
  });

  ipcMain.handle('forgex:workspace:listFiles', (_e, { rootDir } = {}) => {
    try {
      return listWorkspaceTree(rootDir);
    } catch (err) {
      return { ok: false, rootDir: process.cwd(), nodes: [], files: [], error: err?.message || 'Failed listing files' };
    }
  });

  ipcMain.handle('forgex:workspace:readFile', (_e, { rootDir, filePath } = {}) => {
    try {
      assertString(filePath, 'filePath', { maxLength: 1024 });
      return readWorkspaceFile(rootDir, filePath);
    } catch (err) {
      return { ok: false, error: err?.message || 'Unable to read file' };
    }
  });

  ipcMain.handle('forgex:workspace:writeFile', (_e, { rootDir, filePath, content } = {}) => {
    try {
      assertString(filePath, 'filePath', { maxLength: 1024 });
      if (typeof content !== 'string') {
        throw new Error('Invalid content: expected string');
      }
      return writeWorkspaceFile(rootDir, filePath, content);
    } catch (err) {
      return { ok: false, error: err?.message || 'Unable to write file' };
    }
  });

  ipcMain.handle('forgex:workspace:createDir', (_e, { rootDir, dirPath } = {}) => {
    try {
      assertString(dirPath, 'dirPath', { maxLength: 1024 });
      return createWorkspaceDirectory(rootDir, dirPath);
    } catch (err) {
      return { ok: false, error: err?.message || 'Unable to create directory' };
    }
  });

  ipcMain.handle('forgex:workspace:createProject', (_e, opts = {}) => {
    try {
      assertString(opts?.projectName, 'projectName', { maxLength: 100 });
      return createWorkspaceProject(opts || {});
    } catch (err) {
      return { ok: false, error: err?.message || 'Unable to create project' };
    }
  });

  ipcMain.handle('forgex:workspace:openVsCode', (_e, { rootDir, orderedFiles } = {}) => {
    try {
      return openWorkspaceInVsCode(rootDir, orderedFiles);
    } catch (err) {
      return { ok: false, error: err?.message || 'Failed to launch VS Code' };
    }
  });

  // Shared Windows ConPTY terminal & Windows Terminal (wt.exe) attachment
  ipcMain.handle('forgex:terminal:shells', () => {
    try {
      return { ok: true, shells: terminalManager.detectAvailableShells() };
    } catch (err) {
      return { ok: false, shells: [], error: err?.message || 'Failed detecting shells' };
    }
  });

  const handleCreateTerminal = async (_e, opts = {}) => {
    try {
      await terminalManager.startStandaloneWsServer();
      return terminalManager.createSession(opts || {});
    } catch (err) {
      return { ok: false, error: err?.message || 'Failed creating terminal session' };
    }
  };
  ipcMain.handle('forgex:terminal:create', handleCreateTerminal);
  ipcMain.handle('forgex:terminal:createSession', handleCreateTerminal);

  ipcMain.handle('forgex:terminal:write', (_e, { sessionId, data } = {}) => {
    try {
      return terminalManager.write(sessionId, data);
    } catch (err) {
      return { ok: false, error: err?.message || 'Write failed' };
    }
  });

  ipcMain.handle('forgex:terminal:resize', (_e, { sessionId, cols, rows } = {}) => {
    try {
      return terminalManager.resize(
        sessionId,
        assertBoundedInt(cols, 'cols', 20, 400, 120),
        assertBoundedInt(rows, 'rows', 5, 150, 24),
      );
    } catch (err) {
      return { ok: false, error: err?.message || 'Resize failed' };
    }
  });

  ipcMain.handle('forgex:terminal:rename', (_e, { sessionId, title } = {}) => {
    try {
      return terminalManager.rename(sessionId, title);
    } catch (err) {
      return { ok: false, error: err?.message || 'Rename failed' };
    }
  });

  const handleKillTerminal = (_e, { sessionId } = {}) => {
    try {
      return terminalManager.kill(sessionId);
    } catch (err) {
      return { ok: false, error: err?.message || 'Kill failed' };
    }
  };
  ipcMain.handle('forgex:terminal:kill', handleKillTerminal);
  ipcMain.handle('forgex:terminal:closeSession', handleKillTerminal);

  ipcMain.handle('forgex:terminal:restart', async (_e, { sessionId, opts } = {}) => {
    try {
      await terminalManager.startStandaloneWsServer();
      return terminalManager.restart(sessionId, opts || {});
    } catch (err) {
      return { ok: false, error: err?.message || 'Restart failed' };
    }
  });

  ipcMain.handle('forgex:terminal:getSessionInfo', (_e, { sessionId } = {}) => {
    try {
      return terminalManager.getSessionInfo(assertString(sessionId, 'sessionId', { maxLength: 128 }));
    } catch (err) {
      return { ok: false, error: err?.message || 'Session lookup failed' };
    }
  });

  ipcMain.handle('forgex:terminal:openWindowsTerminal', async (_e, opts = {}) => {
    try {
      await terminalManager.startStandaloneWsServer();
      return terminalManager.openWindowsTerminalForSession(opts || {});
    } catch (err) {
      return { ok: false, error: err?.message || 'Failed opening Windows Terminal' };
    }
  });

  // Code runner, project tasks & diagnostics
  ipcMain.handle('forgex:run:detectProject', (_e, { rootDir } = {}) => {
    try {
      return { ok: true, ...taskService.detectProjectConfig(rootDir) };
    } catch (err) {
      return { ok: false, error: err?.message || 'Failed scanning project tasks' };
    }
  });

  ipcMain.handle('forgex:run:file', (_e, opts = {}) => {
    try {
      return taskService.runFile(opts || {});
    } catch (err) {
      return { ok: false, error: err?.message || 'Failed running code' };
    }
  });

  ipcMain.handle('forgex:run:rerun', (_e, opts = {}) => {
    try {
      return taskService.rerunLast(opts || {});
    } catch (err) {
      return { ok: false, error: err?.message || 'Re-run failed' };
    }
  });

  ipcMain.handle('forgex:run:stop', (_e, { sessionId } = {}) => {
    try {
      return taskService.stop({ sessionId });
    } catch (err) {
      return { ok: false, error: err?.message || 'Stop failed' };
    }
  });

  ipcMain.handle('forgex:run:projectStart', async (_e, opts = {}) => {
    try {
      await terminalManager.startStandaloneWsServer();
      return await projectRuntime.startOrRunProject(opts || {});
    } catch (err) {
      return { ok: false, error: err?.message || 'Failed starting project runtime' };
    }
  });

  ipcMain.handle('forgex:run:projectStop', (_e, { projectDir } = {}) => {
    try {
      return projectRuntime.stopProject(projectDir);
    } catch (err) {
      return { ok: false, error: err?.message || 'Failed stopping project' };
    }
  });

  ipcMain.handle('forgex:run:projectRestart', async (_e, opts = {}) => {
    try {
      await terminalManager.startStandaloneWsServer();
      return await projectRuntime.restartProject(opts || {});
    } catch (err) {
      return { ok: false, error: err?.message || 'Failed restarting project' };
    }
  });

  ipcMain.handle('forgex:run:projectState', (_e, { projectDir } = {}) => {
    try {
      return projectRuntime.getProjectState(projectDir);
    } catch (err) {
      return { ok: false, error: err?.message || 'Failed reading project state' };
    }
  });

  ipcMain.handle('forgex:diagnostics:list', () => ({
    ok: true,
    problems: diagnosticsService.getProblems(),
  }));

  ipcMain.handle('forgex:diagnostics:clear', () => diagnosticsService.clear());

  // Authenticated HTTP + WS proxy
  ipcMain.handle('openhands:api:request', (_e, req) => proxyClient.apiRequest(req));
  ipcMain.handle('openhands:ws:connect', (_e, { conversationId }) =>
    proxyClient.connectConversationWs(conversationId),
  );
  ipcMain.handle('openhands:ws:disconnect', (_e, { conversationId }) =>
    proxyClient.disconnectConversationWs(conversationId),
  );

  app.on('before-quit', () => {
    proxyClient.disconnectAll();
    terminalManager.closeAll();
    void backendManager.stop();
  });

  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
