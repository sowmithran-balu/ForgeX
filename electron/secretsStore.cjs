const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const INTEGRATION_PROVIDERS = ['github', 'gitlab', 'bitbucket', 'slack', 'linear', 'jira'];

function createSecretsStore({ userDataDir, safeStorage }) {
  const vaultPath = path.join(userDataDir, 'forgex-vault.enc.json');
  const fallbackKeyPath = path.join(userDataDir, 'forgex-vault.key');

  function getOrCreateFallbackKey() {
    if (fs.existsSync(fallbackKeyPath)) {
      return fs.readFileSync(fallbackKeyPath);
    }
    fs.mkdirSync(path.dirname(fallbackKeyPath), { recursive: true });
    const key = crypto.randomBytes(32);
    fs.writeFileSync(fallbackKeyPath, key, { mode: 0o600 });
    return key;
  }

  function encryptValue(plainText) {
    if (safeStorage && typeof safeStorage.isEncryptionAvailable === 'function' && safeStorage.isEncryptionAvailable()) {
      const buf = safeStorage.encryptString(plainText);
      return { mode: 'safeStorage', payload: buf.toString('base64') };
    }
    const key = getOrCreateFallbackKey();
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const encrypted = Buffer.concat([cipher.update(plainText, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return {
      mode: 'aes-256-gcm',
      payload: Buffer.concat([iv, tag, encrypted]).toString('base64'),
    };
  }

  function decryptValue(entry) {
    if (!entry || !entry.payload) return '';
    if (entry.mode === 'safeStorage') {
      if (!safeStorage || typeof safeStorage.decryptString !== 'function') {
        return '';
      }
      return safeStorage.decryptString(Buffer.from(entry.payload, 'base64'));
    }
    if (entry.mode === 'aes-256-gcm') {
      const raw = Buffer.from(entry.payload, 'base64');
      const iv = raw.subarray(0, 12);
      const tag = raw.subarray(12, 28);
      const ciphertext = raw.subarray(28);
      const key = getOrCreateFallbackKey();
      const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
      decipher.setAuthTag(tag);
      return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
    }
    return '';
  }

  function readVault() {
    try {
      if (!fs.existsSync(vaultPath)) {
        return {
          llmProfiles: {},
          remoteApiKey: null,
          customSecrets: {},
          integrations: {},
          extras: {},
        };
      }
      const parsed = JSON.parse(fs.readFileSync(vaultPath, 'utf8'));
      return {
        llmProfiles: parsed.llmProfiles || {},
        remoteApiKey: parsed.remoteApiKey || null,
        customSecrets: parsed.customSecrets || {},
        integrations: parsed.integrations || {},
        extras: parsed.extras || {},
      };
    } catch {
      return {
        llmProfiles: {},
        remoteApiKey: null,
        customSecrets: {},
        integrations: {},
        extras: {},
      };
    }
  }

  function writeVault(vault) {
    fs.mkdirSync(path.dirname(vaultPath), { recursive: true });
    fs.writeFileSync(vaultPath, JSON.stringify(vault, null, 2), { encoding: 'utf8', mode: 0o600 });
  }

  function maskSecret(plain) {
    if (!plain) return '';
    if (plain.length <= 6) return '••••••';
    return `${plain.slice(0, 3)}••••${plain.slice(-4)}`;
  }

  function isEncryptionKeychainBacked() {
    return Boolean(safeStorage && typeof safeStorage.isEncryptionAvailable === 'function' && safeStorage.isEncryptionAvailable());
  }

  function setLlmKey(profileId, apiKey) {
    const vault = readVault();
    if (!apiKey) {
      delete vault.llmProfiles[profileId];
    } else {
      vault.llmProfiles[profileId] = encryptValue(apiKey);
    }
    writeVault(vault);
    return apiKey ? maskSecret(apiKey) : '';
  }

  function getLlmKeyDecrypted(profileId) {
    const vault = readVault();
    return decryptValue(vault.llmProfiles[profileId]);
  }

  function setRemoteApiKey(apiKey) {
    const vault = readVault();
    vault.remoteApiKey = apiKey ? encryptValue(apiKey) : null;
    writeVault(vault);
    return apiKey ? maskSecret(apiKey) : '';
  }

  function getRemoteApiKeyDecrypted() {
    const vault = readVault();
    return decryptValue(vault.remoteApiKey);
  }

  function setIntegrationToken(provider, token) {
    if (!INTEGRATION_PROVIDERS.includes(provider)) {
      throw new Error(`Unsupported integration provider: ${provider}`);
    }
    const vault = readVault();
    if (!token) {
      delete vault.integrations[provider];
    } else {
      vault.integrations[provider] = encryptValue(token);
    }
    writeVault(vault);
    return token ? maskSecret(token) : '';
  }

  function getIntegrationTokenDecrypted(provider) {
    const vault = readVault();
    return decryptValue(vault.integrations[provider]);
  }

  function setExtraSecret(keyName, value) {
    const vault = readVault();
    if (!value) {
      delete vault.extras[keyName];
    } else {
      vault.extras[keyName] = encryptValue(value);
    }
    writeVault(vault);
    return value ? maskSecret(value) : '';
  }

  function getExtraSecretDecrypted(keyName) {
    const vault = readVault();
    return decryptValue(vault.extras[keyName]);
  }

  function setCustomSecret(name, value) {
    const cleanName = String(name || '').trim();
    if (!cleanName || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(cleanName)) {
      throw new Error('Secret name must match [A-Za-z_][A-Za-z0-9_]*');
    }
    const vault = readVault();
    vault.customSecrets[cleanName] = {
      ...encryptValue(String(value || '')),
      updatedAt: Date.now(),
    };
    writeVault(vault);
  }

  function deleteCustomSecret(name) {
    const vault = readVault();
    delete vault.customSecrets[name];
    writeVault(vault);
  }

  function listCustomSecretsMetadata() {
    const vault = readVault();
    return Object.entries(vault.customSecrets).map(([name, entry]) => ({
      name,
      updatedAt: entry.updatedAt || Date.now(),
    }));
  }

  function getMaskedSummary() {
    const vault = readVault();
    const llmMasks = {};
    for (const [id, entry] of Object.entries(vault.llmProfiles)) {
      llmMasks[id] = maskSecret(decryptValue(entry));
    }
    const integrationMasks = {};
    for (const provider of INTEGRATION_PROVIDERS) {
      integrationMasks[provider] = vault.integrations[provider]
        ? maskSecret(decryptValue(vault.integrations[provider]))
        : '';
    }
    const extraMasks = {};
    for (const [k, entry] of Object.entries(vault.extras)) {
      extraMasks[k] = maskSecret(decryptValue(entry));
    }
    return {
      keychainBacked: isEncryptionKeychainBacked(),
      llmMasks,
      remoteApiKeyMask: vault.remoteApiKey ? maskSecret(decryptValue(vault.remoteApiKey)) : '',
      integrationMasks,
      extraMasks,
      customSecrets: listCustomSecretsMetadata(),
    };
  }

  function getAllDecryptedSecretsForEnv(activeProfileId) {
    const vault = readVault();
    const env = {};
    if (activeProfileId && vault.llmProfiles[activeProfileId]) {
      const llmKey = decryptValue(vault.llmProfiles[activeProfileId]);
      if (llmKey) env.LLM_API_KEY = llmKey;
    }
    const github = decryptValue(vault.integrations.github);
    if (github) env.GITHUB_TOKEN = github;
    const gitlab = decryptValue(vault.integrations.gitlab);
    if (gitlab) env.GITLAB_TOKEN = gitlab;
    const bitbucket = decryptValue(vault.integrations.bitbucket);
    if (bitbucket) env.BITBUCKET_TOKEN = bitbucket;
    const searchKey = decryptValue(vault.extras.searchApiKey);
    if (searchKey) env.SEARCH_API_KEY = searchKey;
    const daytonaKey = decryptValue(vault.extras.daytonaApiKey);
    if (daytonaKey) env.DAYTONA_API_KEY = daytonaKey;
    for (const [name, entry] of Object.entries(vault.customSecrets)) {
      const val = decryptValue(entry);
      if (val) env[name] = val;
    }
    return env;
  }

  function collectAllRawSecrets() {
    const vault = readVault();
    const raw = [];
    for (const entry of Object.values(vault.llmProfiles)) {
      const v = decryptValue(entry);
      if (v && v.length >= 4) raw.push(v);
    }
    if (vault.remoteApiKey) {
      const v = decryptValue(vault.remoteApiKey);
      if (v && v.length >= 4) raw.push(v);
    }
    for (const entry of Object.values(vault.integrations)) {
      const v = decryptValue(entry);
      if (v && v.length >= 4) raw.push(v);
    }
    for (const entry of Object.values(vault.extras)) {
      const v = decryptValue(entry);
      if (v && v.length >= 4) raw.push(v);
    }
    for (const entry of Object.values(vault.customSecrets)) {
      const v = decryptValue(entry);
      if (v && v.length >= 4) raw.push(v);
    }
    return raw;
  }

  function redactSecrets(input) {
    if (typeof input !== 'string' || !input) return input;
    let output = input;
    for (const secret of collectAllRawSecrets()) {
      output = output.split(secret).join('[REDACTED]');
    }
    output = output.replace(/\b(sk-[A-Za-z0-9_-]{8,}|ghp_[A-Za-z0-9]{10,}|github_pat_[A-Za-z0-9_]{10,}|glpat-[A-Za-z0-9_-]{10,}|oh-[A-Za-z0-9_-]{8,})\b/g, '[REDACTED]');
    return output;
  }

  return {
    isEncryptionKeychainBacked,
    setLlmKey,
    getLlmKeyDecrypted,
    setRemoteApiKey,
    getRemoteApiKeyDecrypted,
    setIntegrationToken,
    getIntegrationTokenDecrypted,
    setExtraSecret,
    getExtraSecretDecrypted,
    setCustomSecret,
    deleteCustomSecret,
    listCustomSecretsMetadata,
    getMaskedSummary,
    getAllDecryptedSecretsForEnv,
    redactSecrets,
  };
}

module.exports = { createSecretsStore };
