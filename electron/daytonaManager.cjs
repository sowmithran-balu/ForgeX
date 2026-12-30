const { Daytona } = require('@daytona/sdk');

function createDaytonaManager({ secretsStore, onLog }) {
  let activeSandbox = null;
  let activeClient = null;
  let activePreviewUrl = null;

  function log(stream, text) {
    if (typeof onLog === 'function') {
      onLog(stream, secretsStore.redactSecrets(String(text)));
    }
  }

  function buildClient({ apiUrl, target }) {
    const apiKey = secretsStore.getExtraSecretDecrypted('daytonaApiKey');
    if (!apiKey) {
      throw new Error('DAYTONA_API_KEY is not set. Save your Daytona API key in ForgeX first.');
    }
    return new Daytona({
      apiKey,
      apiUrl: apiUrl || 'https://app.daytona.io/api',
      target: target || undefined,
    });
  }

  async function testConnection({ apiUrl, target } = {}) {
    let client = null;
    try {
      client = buildClient({ apiUrl, target });
      const info = await client.v2.currentApiKey();
      return {
        ok: true,
        keyName: info.name || 'Daytona API Key',
        organizationId: info.organizationId || undefined,
      };
    } catch (err) {
      return {
        ok: false,
        error: secretsStore.redactSecrets(
          err && err.message ? err.message : 'Daytona authentication failed',
        ),
      };
    } finally {
      if (client) {
        try {
          await client.close();
        } catch {
          // ignore
        }
      }
    }
  }

  async function provisionOpenHandsSandbox({
    apiUrl,
    target,
    image,
    envMap = {},
    port = 8000,
  } = {}) {
    await stopSandbox();

    const client = buildClient({ apiUrl, target });
    activeClient = client;

    log('system', `Provisioning Daytona sandbox (target=${target || 'default'})...`);
    const createOpts = {
      env: envMap,
      labels: { app: 'forgex', runtime: 'openhands' },
      region: target || undefined,
    };

    const sandbox = image
      ? await client.v2.create(image, createOpts)
      : await client.v2.create(createOpts);
    activeSandbox = sandbox;

    log('system', `Daytona sandbox created: ${sandbox.id}. Starting OpenHands Agent Canvas...`);
    await sandbox.process.start(
      `nohup npx --yes @openhands/agent-canvas --port ${Number(port) || 8000} > /tmp/openhands.log 2>&1 &`,
    );

    const signed = await sandbox.ports.signedPreviewLink(Number(port) || 8000, {
      expiresInSeconds: 3600,
    });
    activePreviewUrl = signed.url;
    log('system', `Daytona preview URL ready: ${activePreviewUrl}`);

    return {
      ok: true,
      sandboxId: sandbox.id,
      previewUrl: activePreviewUrl,
      state: sandbox.state,
    };
  }

  async function execCommand(command) {
    if (!activeSandbox) {
      return { ok: false, error: 'No active Daytona sandbox' };
    }
    try {
      const res = await activeSandbox.exec(command);
      return {
        ok: res.exitCode === 0,
        exitCode: res.exitCode,
        output: secretsStore.redactSecrets(res.output || res.stdout || res.stderr || ''),
      };
    } catch (err) {
      return {
        ok: false,
        error: secretsStore.redactSecrets(err && err.message ? err.message : 'Execution failed'),
      };
    }
  }

  async function stopSandbox() {
    if (activeSandbox) {
      const id = activeSandbox.id;
      try {
        await activeSandbox.delete();
        log('system', `Daytona sandbox ${id} deleted.`);
      } catch (err) {
        log(
          'error',
          `Failed deleting Daytona sandbox ${id}: ${err && err.message ? err.message : 'unknown'}`,
        );
      }
      activeSandbox = null;
      activePreviewUrl = null;
    }
    if (activeClient) {
      try {
        await activeClient.close();
      } catch {
        // ignore
      }
      activeClient = null;
    }
  }

  function getActiveInfo() {
    return {
      sandboxId: activeSandbox ? activeSandbox.id : null,
      previewUrl: activePreviewUrl,
    };
  }

  return {
    testConnection,
    provisionOpenHandsSandbox,
    execCommand,
    stopSandbox,
    getActiveInfo,
  };
}

module.exports = { createDaytonaManager };
