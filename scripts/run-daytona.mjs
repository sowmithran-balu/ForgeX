import fs from 'node:fs';
import path from 'node:path';
import { Daytona } from '@daytona/sdk';

const IGNORE_DIRS = new Set(['node_modules', 'dist', '.git', '.tmp']);

function collectProjectFiles(rootDir, currentDir = rootDir, acc = {}) {
  for (const entry of fs.readdirSync(currentDir, { withFileTypes: true })) {
    if (IGNORE_DIRS.has(entry.name)) continue;
    if (entry.name.startsWith('forgex-vault.')) continue;

    const fullPath = path.join(currentDir, entry.name);
    if (entry.isDirectory()) {
      collectProjectFiles(rootDir, fullPath, acc);
    } else if (entry.isFile()) {
      const rel = path.relative(rootDir, fullPath).replace(/\\/g, '/');
      acc[`/workspace/forgex/${rel}`] = fs.readFileSync(fullPath);
    }
  }
  return acc;
}

async function main() {
  const apiKey = process.env.DAYTONA_API_KEY;
  if (!apiKey) {
    console.error('Missing DAYTONA_API_KEY environment variable.');
    console.error('Usage: set DAYTONA_API_KEY=your-key && npm run daytona:run');
    process.exit(1);
  }

  const apiUrl = process.env.DAYTONA_API_URL || 'https://app.daytona.io/api';
  const region = process.env.DAYTONA_TARGET || undefined;

  const daytona = new Daytona({ apiKey, apiUrl });
  console.log('Connecting to Daytona...');
  const keyInfo = await daytona.v2.currentApiKey();
  console.log(`Authenticated with Daytona key: ${keyInfo.name || 'active'}`);

  const sandbox = await daytona.v2.create({
    labels: { app: 'forgex' },
    region,
  });
  console.log(`Daytona sandbox created: ${sandbox.id}`);

  const cleanup = async () => {
    console.log(`\nCleaning up Daytona sandbox ${sandbox.id}...`);
    try {
      await sandbox.delete();
      await daytona.close();
    } catch {
      // ignore
    }
    process.exit(0);
  };

  process.on('SIGINT', () => void cleanup());
  process.on('SIGTERM', () => void cleanup());

  await sandbox.exec('mkdir -p /workspace/forgex');
  const files = collectProjectFiles(process.cwd());
  console.log(`Uploading ${Object.keys(files).length} ForgeX project files...`);
  await sandbox.fs.writeMany(files);

  console.log('Installing dependencies & building ForgeX in Daytona sandbox...');
  const buildRes = await sandbox.exec(
    'cd /workspace/forgex && npm install --no-audit --no-fund && npm run build',
  );
  if (buildRes.exitCode !== 0) {
    console.error('Build failed in Daytona sandbox:\n', buildRes.output);
    await cleanup();
    return;
  }

  console.log('Starting ForgeX preview server on port 4173...');
  await sandbox.process.start(
    'cd /workspace/forgex && nohup npx vite preview --host 0.0.0.0 --port 4173 > /tmp/forgex.log 2>&1 &',
  );

  const preview = await sandbox.ports.signedPreviewLink(4173, {
    expiresInSeconds: 3600,
  });
  console.log(`\nForgeX is live on Daytona:\n  ${preview.url}\n`);
  console.log('Press Ctrl+C to stop and delete the Daytona sandbox.');

  // Keep process alive until Ctrl+C
  setInterval(() => {}, 60_000);
}

main().catch((err) => {
  console.error('Daytona run failed:', err?.message || err);
  process.exit(1);
});
