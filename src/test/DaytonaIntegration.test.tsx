// @vitest-environment node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { afterEach, describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { createSecretsStore } = require('../../electron/secretsStore.cjs');
const { createDaytonaManager } = require('../../electron/daytonaManager.cjs');

describe('Daytona Key Storage & Manager', () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    for (const dir of tempDirs) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
    tempDirs.length = 0;
  });

  it('encrypts DAYTONA_API_KEY in vault, injects it into sandbox env, and redacts it from logs', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'forgex-daytona-'));
    tempDirs.push(dir);
    const secretsStore = createSecretsStore({ userDataDir: dir, safeStorage: null });

    const rawDaytonaKey = 'dtn_test_key_secret_123456';
    const masked = secretsStore.setExtraSecret('daytonaApiKey', rawDaytonaKey);
    expect(masked).toBe('dtn••••3456');

    const env = secretsStore.getAllDecryptedSecretsForEnv('profile-default');
    expect(env.DAYTONA_API_KEY).toBe(rawDaytonaKey);

    const vaultFile = fs.readFileSync(path.join(dir, 'forgex-vault.enc.json'), 'utf8');
    expect(vaultFile).not.toContain(rawDaytonaKey);

    const redacted = secretsStore.redactSecrets(`Failed using ${rawDaytonaKey}`);
    expect(redacted).toBe('Failed using [REDACTED]');
  });

  it('fails clearly when DAYTONA_API_KEY is missing before provisioning', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'forgex-daytona-'));
    tempDirs.push(dir);
    const secretsStore = createSecretsStore({ userDataDir: dir, safeStorage: null });
    const daytonaManager = createDaytonaManager({
      secretsStore,
      onLog: () => {},
    });

    const res = await daytonaManager.testConnection();
    expect(res.ok).toBe(false);
    expect(res.error).toContain('DAYTONA_API_KEY is not set');
  });
});
