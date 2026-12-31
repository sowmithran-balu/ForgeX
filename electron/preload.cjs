const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('forgeXBridge', {
  isElectron: true,
  storage: {
    load: () => ipcRenderer.invoke('forgex:storage:load'),
    save: (data) => ipcRenderer.invoke('forgex:storage:save', data),
  },
  secrets: {
    getSummary: () => ipcRenderer.invoke('openhands:secrets:summary'),
    setLlmKey: (profileId, apiKey) =>
      ipcRenderer.invoke('openhands:secrets:setLlmKey', { profileId, apiKey }),
    setRemoteKey: (apiKey) =>
      ipcRenderer.invoke('openhands:secrets:setRemoteKey', { apiKey }),
    setIntegrationToken: (provider, token) =>
      ipcRenderer.invoke('openhands:secrets:setIntegrationToken', { provider, token }),
    setExtraSecret: (keyName, value) =>
      ipcRenderer.invoke('openhands:secrets:setExtraSecret', { keyName, value }),
    setCustomSecret: (name, value) =>
      ipcRenderer.invoke('openhands:secrets:setCustomSecret', { name, value }),
    deleteCustomSecret: (name) =>
      ipcRenderer.invoke('openhands:secrets:deleteCustomSecret', { name }),
    testIntegration: (provider) =>
      ipcRenderer.invoke('openhands:integrations:test', { provider }),
  },
  backend: {
    getStatus: () => ipcRenderer.invoke('openhands:backend:status'),
    getLogs: () => ipcRenderer.invoke('openhands:backend:logs'),
    detectDocker: () => ipcRenderer.invoke('openhands:backend:detectDocker'),
    checkHealth: () => ipcRenderer.invoke('openhands:backend:health'),
    start: (config) => ipcRenderer.invoke('openhands:backend:start', config),
    stop: () => ipcRenderer.invoke('openhands:backend:stop'),
    restart: (config) => ipcRenderer.invoke('openhands:backend:restart', config),
    updateConfig: (config) => ipcRenderer.invoke('openhands:backend:updateConfig', config),
    pickProjectsDir: () => ipcRenderer.invoke('openhands:backend:pickProjectsDir'),
    onEvent: (listener) => {
      const handler = (_event, payload) => listener(payload);
      ipcRenderer.on('openhands:backend:event', handler);
      return () => ipcRenderer.removeListener('openhands:backend:event', handler);
    },
  },
  api: {
    request: (req) => ipcRenderer.invoke('openhands:api:request', req),
    connectWs: (conversationId) =>
      ipcRenderer.invoke('openhands:ws:connect', { conversationId }),
    disconnectWs: (conversationId) =>
      ipcRenderer.invoke('openhands:ws:disconnect', { conversationId }),
    onWsEvent: (listener) => {
      const handler = (_event, payload) => listener(payload);
      ipcRenderer.on('openhands:ws:event', handler);
      return () => ipcRenderer.removeListener('openhands:ws:event', handler);
    },
  },
  daytona: {
    test: (opts) => ipcRenderer.invoke('openhands:daytona:test', opts),
    exec: (command) => ipcRenderer.invoke('openhands:daytona:exec', { command }),
    stop: () => ipcRenderer.invoke('openhands:daytona:stop'),
    getInfo: () => ipcRenderer.invoke('openhands:daytona:info'),
  },
  workspace: {
    listRepos: (withStatus = false) =>
      ipcRenderer.invoke('forgex:workspace:listRepos', { withStatus }),
    syncRepos: () => ipcRenderer.invoke('forgex:workspace:syncRepos'),
    listFiles: (rootDir) => ipcRenderer.invoke('forgex:workspace:listFiles', { rootDir }),
    readFile: (rootDir, filePath) =>
      ipcRenderer.invoke('forgex:workspace:readFile', { rootDir, filePath }),
    writeFile: (rootDir, filePath, content) =>
      ipcRenderer.invoke('forgex:workspace:writeFile', { rootDir, filePath, content }),
    createDir: (rootDir, dirPath) =>
      ipcRenderer.invoke('forgex:workspace:createDir', { rootDir, dirPath }),
    createProject: (opts) => ipcRenderer.invoke('forgex:workspace:createProject', opts),
    openInVsCode: (rootDir, orderedFiles) =>
      ipcRenderer.invoke('forgex:workspace:openVsCode', { rootDir, orderedFiles }),
  },
  terminal: {
    shells: () => ipcRenderer.invoke('forgex:terminal:shells'),
    create: (opts) => ipcRenderer.invoke('forgex:terminal:create', opts),
    createSession: (opts) => ipcRenderer.invoke('forgex:terminal:createSession', opts),
    write: (sessionId, data) => ipcRenderer.invoke('forgex:terminal:write', { sessionId, data }),
    resize: (sessionId, cols, rows) =>
      ipcRenderer.invoke('forgex:terminal:resize', { sessionId, cols, rows }),
    rename: (sessionId, title) => ipcRenderer.invoke('forgex:terminal:rename', { sessionId, title }),
    kill: (sessionId) => ipcRenderer.invoke('forgex:terminal:kill', { sessionId }),
    closeSession: (sessionId) => ipcRenderer.invoke('forgex:terminal:closeSession', { sessionId }),
    restart: (sessionId, opts) =>
      ipcRenderer.invoke('forgex:terminal:restart', { sessionId, opts }),
    onData: (listener) => {
      const handler = (_event, payload) => listener(payload);
      ipcRenderer.on('forgex:terminal:data', handler);
      return () => ipcRenderer.removeListener('forgex:terminal:data', handler);
    },
    onExit: (listener) => {
      const handler = (_event, payload) => listener(payload);
      ipcRenderer.on('forgex:terminal:exit', handler);
      return () => ipcRenderer.removeListener('forgex:terminal:exit', handler);
    },
    getSessionInfo: (sessionId) =>
      ipcRenderer.invoke('forgex:terminal:getSessionInfo', { sessionId }),
    openWindowsTerminal: (opts) =>
      ipcRenderer.invoke('forgex:terminal:openWindowsTerminal', opts),
  },
  run: {
    detectProject: (rootDir) => ipcRenderer.invoke('forgex:run:detectProject', { rootDir }),
    file: (opts) => ipcRenderer.invoke('forgex:run:file', opts),
    rerun: (opts) => ipcRenderer.invoke('forgex:run:rerun', opts),
    stop: (sessionId) => ipcRenderer.invoke('forgex:run:stop', { sessionId }),
    projectStart: (opts) => ipcRenderer.invoke('forgex:run:projectStart', opts),
    projectStop: (projectDir) => ipcRenderer.invoke('forgex:run:projectStop', { projectDir }),
    projectRestart: (opts) => ipcRenderer.invoke('forgex:run:projectRestart', opts),
    projectState: (projectDir) => ipcRenderer.invoke('forgex:run:projectState', { projectDir }),
    onProjectStatus: (listener) => {
      const handler = (_event, payload) => listener(payload);
      ipcRenderer.on('forgex:run:projectStatus', handler);
      return () => ipcRenderer.removeListener('forgex:run:projectStatus', handler);
    },
    onStatus: (listener) => {
      const handler = (_event, payload) => listener(payload);
      ipcRenderer.on('forgex:run:status', handler);
      return () => ipcRenderer.removeListener('forgex:run:status', handler);
    },
  },
  diagnostics: {
    list: () => ipcRenderer.invoke('forgex:diagnostics:list'),
    clear: () => ipcRenderer.invoke('forgex:diagnostics:clear'),
    onChange: (listener) => {
      const handler = (_event, problems) => listener(problems);
      ipcRenderer.on('forgex:diagnostics:changed', handler);
      return () => ipcRenderer.removeListener('forgex:diagnostics:changed', handler);
    },
  },
});
