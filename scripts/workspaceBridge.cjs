const { execFile, spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { validateWorkspacePath } = require('../electron/pathValidator.cjs');

const IGNORE_NAMES = new Set([
  'node_modules',
  '.git',
  'dist',
  'build',
  '.tmp',
  '.venv',
  'venv',
  '__pycache__',
  '.pytest_cache',
  '.mypy_cache',
  '.ruff_cache',
  '.next',
  '.react-router',
  '.turbo',
  'target',
]);

function sortEntriesLikeVsCode(entries) {
  return [...entries].sort((a, b) => {
    if (a.isDirectory() && !b.isDirectory()) return -1;
    if (!a.isDirectory() && b.isDirectory()) return 1;
    return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
  });
}

function readGitHeadBranch(repoDir) {
  try {
    const headPath = path.join(repoDir, '.git', 'HEAD');
    if (!fs.existsSync(headPath)) return null;
    const raw = fs.readFileSync(headPath, 'utf8').trim();
    if (raw.startsWith('ref: ')) {
      return raw.replace('ref: refs/heads/', '').trim();
    }
    return raw.slice(0, 8);
  } catch {
    return null;
  }
}

function discoverClonedRepos(workspaceRoot = process.cwd()) {
  const baseDir = path.resolve(workspaceRoot);
  const repos = [];
  const seen = new Set();

  const addRepoIfValid = (dirPath, label) => {
    const resolved = path.resolve(dirPath);
    if (seen.has(resolved) || !fs.existsSync(resolved)) return;
    const hasGit = fs.existsSync(path.join(resolved, '.git'));
    const hasPkg = fs.existsSync(path.join(resolved, 'package.json'));
    const hasPy = fs.existsSync(path.join(resolved, 'pyproject.toml'));
    if (!hasGit && resolved !== baseDir) return;

    seen.add(resolved);
    repos.push({
      id: resolved === baseDir ? 'root' : path.relative(baseDir, resolved).replace(/\\/g, '/'),
      name: label || path.basename(resolved),
      path: resolved,
      branch: readGitHeadBranch(resolved) || 'main',
      hasGit,
      hasPackageJson: hasPkg,
      hasPyproject: hasPy,
    });
  };

  addRepoIfValid(baseDir, path.basename(baseDir));

  // Include user-created projects under ./projects/
  const userProjectsDir = path.join(baseDir, 'projects');
  if (fs.existsSync(userProjectsDir)) {
    let entries = [];
    try {
      entries = sortEntriesLikeVsCode(
        fs.readdirSync(userProjectsDir, { withFileTypes: true }).filter((e) => e.isDirectory()),
      );
    } catch {
      entries = [];
    }
    for (const entry of entries) {
      if (IGNORE_NAMES.has(entry.name)) continue;
      const full = path.resolve(userProjectsDir, entry.name);
      if (seen.has(full)) continue;
      seen.add(full);
      repos.push({
        id: path.relative(baseDir, full).replace(/\\/g, '/'),
        name: entry.name,
        path: full,
        branch: readGitHeadBranch(full) || 'main',
        hasGit: fs.existsSync(path.join(full, '.git')),
        hasPackageJson: fs.existsSync(path.join(full, 'package.json')),
        hasPyproject: fs.existsSync(path.join(full, 'pyproject.toml')),
      });
    }
  }

  const integrationsDir = path.join(baseDir, 'integrations');
  if (fs.existsSync(integrationsDir)) {
    const scanContainer = (parentDir, depth) => {
      if (depth > 2) return;
      let entries = [];
      try {
        entries = sortEntriesLikeVsCode(
          fs.readdirSync(parentDir, { withFileTypes: true }).filter((e) => e.isDirectory()),
        );
      } catch {
        return;
      }
      for (const entry of entries) {
        if (IGNORE_NAMES.has(entry.name)) continue;
        const full = path.join(parentDir, entry.name);
        if (fs.existsSync(path.join(full, '.git'))) {
          addRepoIfValid(full, entry.name);
        } else {
          scanContainer(full, depth + 1);
        }
      }
    };
    scanContainer(integrationsDir, 0);
  }

  return repos;
}

function resolveAllowedRoot(requestedRoot, workspaceRoot = process.cwd()) {
  const baseDir = path.resolve(workspaceRoot);
  if (!requestedRoot || typeof requestedRoot !== 'string') return baseDir;
  const candidate = path.resolve(requestedRoot);
  if (candidate === baseDir) return baseDir;
  // Allow any discovered cloned repo inside the workspace
  const known = discoverClonedRepos(baseDir);
  const match = known.find((r) => path.resolve(r.path) === candidate);
  if (match) return match.path;
  // Or any existing directory directly inside workspaceRoot
  if (
    candidate.startsWith(baseDir + path.sep) &&
    fs.existsSync(candidate) &&
    fs.statSync(candidate).isDirectory()
  ) {
    return candidate;
  }
  return baseDir;
}

function listWorkspaceTree(rootDir, { workspaceRoot = process.cwd(), maxDepth = 4 } = {}) {
  const baseDir = resolveAllowedRoot(rootDir, workspaceRoot);
  const nodes = [];
  const skipIntegrations = path.resolve(baseDir) === path.resolve(workspaceRoot);

  function walk(dir, depth) {
    if (depth > maxDepth || nodes.length >= 450) return;
    let rawEntries = [];
    try {
      rawEntries = fs
        .readdirSync(dir, { withFileTypes: true })
        .filter((e) => {
          if (IGNORE_NAMES.has(e.name)) return false;
          if (e.name.startsWith('forgex-vault.')) return false;
          if (skipIntegrations && depth === 0 && e.name === 'integrations') return false;
          return true;
        });
    } catch {
      return;
    }

    const sorted = sortEntriesLikeVsCode(rawEntries);

    for (const entry of sorted) {
      const fullPath = path.join(dir, entry.name);
      const relPath = path.relative(baseDir, fullPath).replace(/\\/g, '/');
      if (entry.isDirectory()) {
        nodes.push({ path: `${relPath}/`, name: entry.name, kind: 'dir', depth });
        walk(fullPath, depth + 1);
      } else if (entry.isFile()) {
        nodes.push({ path: relPath, name: entry.name, kind: 'file', depth });
      }
    }
  }

  walk(baseDir, 0);
  return {
    ok: true,
    rootDir: baseDir,
    rootName: path.basename(baseDir),
    nodes,
    files: nodes.map((n) => n.path),
  };
}

function readWorkspaceFile(rootDir, filePath, workspaceRoot = process.cwd()) {
  const validated = validateWorkspacePath(rootDir, filePath, {
    allowDirectory: false,
    mustExist: true,
    baseWorkspace: workspaceRoot,
  });
  const content = fs.readFileSync(validated.fullPath, 'utf8');
  return { ok: true, path: validated.relativePath, content };
}

function writeWorkspaceFile(rootDir, filePath, content, workspaceRoot = process.cwd()) {
  if (typeof content !== 'string') {
    return { ok: false, error: 'Invalid file content: expected string' };
  }
  const validated = validateWorkspacePath(rootDir, filePath, {
    allowDirectory: false,
    mustExist: false,
    baseWorkspace: workspaceRoot,
  });
  fs.mkdirSync(path.dirname(validated.fullPath), { recursive: true });
  fs.writeFileSync(validated.fullPath, content, 'utf8');
  return {
    ok: true,
    path: validated.relativePath,
    bytes: Buffer.byteLength(content, 'utf8'),
  };
}

function openWorkspaceInVsCode(rootDir, orderedFiles = [], workspaceRoot = process.cwd()) {
  const baseDir = resolveAllowedRoot(rootDir, workspaceRoot);
  const safeFiles = [];

  for (const rel of Array.isArray(orderedFiles) ? orderedFiles : []) {
    const cleanRel = String(rel || '').replace(/^\/+/, '');
    if (!cleanRel || cleanRel.endsWith('/')) continue;
    const resolved = path.resolve(baseDir, cleanRel);
    if (resolved.startsWith(baseDir + path.sep) && fs.existsSync(resolved)) {
      safeFiles.push(resolved);
    }
  }

  const args = [baseDir, ...safeFiles];
  const cmd = process.platform === 'win32' ? 'code.cmd' : 'code';
  const child = spawn(cmd, args, {
    detached: true,
    stdio: 'ignore',
    shell: process.platform === 'win32',
    windowsHide: true,
  });
  child.unref();

  return {
    ok: true,
    target: baseDir,
    openedFiles: safeFiles.map((f) => path.relative(baseDir, f).replace(/\\/g, '/')),
  };
}

function execGit(cwd, args, timeoutMs = 8000) {
  return new Promise((resolve) => {
    execFile('git', args, { cwd, timeout: timeoutMs, windowsHide: true }, (err, stdout, stderr) => {
      resolve({
        ok: !err,
        stdout: String(stdout || '').trim(),
        stderr: String(stderr || '').trim(),
      });
    });
  });
}

async function runWithConcurrency(items, concurrency, fn) {
  const results = new Array(items.length);
  let cursor = 0;

  async function worker() {
    while (cursor < items.length) {
      const idx = cursor;
      cursor += 1;
      results[idx] = await fn(items[idx], idx);
    }
  }

  const workers = Array.from({ length: Math.min(concurrency, items.length) }, () => worker());
  await Promise.all(workers);
  return results;
}

async function getReposDetailedStatus(workspaceRoot = process.cwd()) {
  const repos = discoverClonedRepos(workspaceRoot);
  return runWithConcurrency(repos, 6, async (repo) => {
    if (!repo.hasGit) {
      return { ...repo, dirtyCount: 0, clean: true };
    }
    const status = await execGit(repo.path, ['status', '--short', '--branch'], 5000);
    const lines = status.stdout ? status.stdout.split(/\r?\n/).filter(Boolean) : [];
    const dirtyCount = Math.max(0, lines.length - 1);
    return {
      ...repo,
      dirtyCount,
      clean: dirtyCount === 0,
      summary: lines[0] || `## ${repo.branch}`,
    };
  });
}

async function syncAllClonedRepos(workspaceRoot = process.cwd()) {
  const repos = discoverClonedRepos(workspaceRoot).filter((r) => r.hasGit);
  return runWithConcurrency(repos, 4, async (repo) => {
    const res = await execGit(repo.path, ['pull', '--ff-only'], 20_000);
    return {
      id: repo.id,
      name: repo.name,
      path: repo.path,
      ok: res.ok,
      message: res.stdout || res.stderr || (res.ok ? 'Up to date' : 'Pull failed'),
    };
  });
}

function createWorkspaceDirectory(rootDir, dirPath, workspaceRoot = process.cwd()) {
  const validated = validateWorkspacePath(rootDir, dirPath, {
    allowDirectory: true,
    mustExist: false,
    baseWorkspace: workspaceRoot,
  });
  fs.mkdirSync(validated.fullPath, { recursive: true });
  return {
    ok: true,
    path: validated.relativePath,
    fullPath: validated.fullPath,
  };
}

function getProjectTemplateFiles(template, projectName, description) {
  const desc = description || `${projectName} created with ForgeX Workspace`;
  const pkgSafeName = projectName
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'forgex-app';
  const commonIgnore = ['node_modules/', '.venv/', 'dist/', '.forgex-build/', '*.log', '.env'].join('\n') + '\n';

  const templates = {
    empty: {
      entryFile: 'README.md',
      setupCommand: null,
      files: {
        'README.md': `# ${projectName}\n\n${desc}\n`,
        '.gitignore': commonIgnore,
      },
    },
    python: {
      entryFile: 'main.py',
      setupCommand: 'python -m venv .venv',
      files: {
        'main.py': `def main() -> None:\n    print("Hello from ${projectName}!")\n\n\nif __name__ == "__main__":\n    main()\n`,
        'requirements.txt': '# Add Python dependencies here\n',
        'README.md': `# ${projectName}\n\n${desc}\n\n## Run\n\n\`\`\`powershell\npython main.py\n\`\`\`\n`,
        '.gitignore': commonIgnore,
      },
    },
    node: {
      entryFile: 'index.js',
      setupCommand: null,
      files: {
        'package.json': JSON.stringify(
          {
            name: pkgSafeName,
            version: '0.1.0',
            private: true,
            description: desc,
            main: 'index.js',
            scripts: {
              start: 'node index.js',
            },
          },
          null,
          2,
        ) + '\n',
        'index.js': `console.log("Hello from ${projectName}!");\n`,
        'README.md': `# ${projectName}\n\n${desc}\n\n## Run\n\n\`\`\`powershell\nnode index.js\n\`\`\`\n`,
        '.gitignore': commonIgnore,
      },
    },
    typescript: {
      entryFile: 'src/index.ts',
      setupCommand: 'npm install',
      files: {
        'package.json': JSON.stringify(
          {
            name: pkgSafeName,
            version: '0.1.0',
            private: true,
            description: desc,
            scripts: {
              build: 'tsc',
              start: 'tsx src/index.ts',
            },
            devDependencies: {
              tsx: '^4.19.0',
              typescript: '^5.8.0',
            },
          },
          null,
          2,
        ) + '\n',
        'tsconfig.json': JSON.stringify(
          {
            compilerOptions: {
              target: 'ES2022',
              module: 'CommonJS',
              outDir: 'dist',
              rootDir: 'src',
              strict: true,
              esModuleInterop: true,
            },
            include: ['src/**/*'],
          },
          null,
          2,
        ) + '\n',
        'src/index.ts': `function greet(name: string): string {\n  return \`Hello from \${name}!\`;\n}\n\nconsole.log(greet("${projectName}"));\n`,
        'README.md': `# ${projectName}\n\n${desc}\n`,
        '.gitignore': commonIgnore,
      },
    },
    'react-vite': {
      entryFile: 'src/App.tsx',
      setupCommand: 'npm install',
      files: {
        'package.json': JSON.stringify(
          {
            name: pkgSafeName,
            version: '0.1.0',
            private: true,
            description: desc,
            scripts: {
              dev: 'vite',
              build: 'tsc && vite build',
            },
            dependencies: {
              react: '^19.1.0',
              'react-dom': '^19.1.0',
            },
            devDependencies: {
              '@types/react': '^19.1.2',
              '@types/react-dom': '^19.1.2',
              '@vitejs/plugin-react': '^4.5.2',
              typescript: '^5.8.0',
              vite: '^6.3.5',
            },
          },
          null,
          2,
        ) + '\n',
        'index.html': `<!doctype html>\n<html lang="en">\n  <head>\n    <meta charset="UTF-8" />\n    <meta name="viewport" content="width=device-width, initial-scale=1.0" />\n    <title>${projectName}</title>\n  </head>\n  <body>\n    <div id="root"></div>\n    <script type="module" src="/src/main.tsx"></script>\n  </body>\n</html>\n`,
        'tsconfig.json': JSON.stringify(
          {
            compilerOptions: {
              target: 'ES2022',
              jsx: 'react-jsx',
              module: 'ESNext',
              moduleResolution: 'bundler',
              strict: true,
              noEmit: true,
            },
            include: ['src'],
          },
          null,
          2,
        ) + '\n',
        'src/main.tsx': `import { StrictMode } from 'react';\nimport { createRoot } from 'react-dom/client';\nimport App from './App';\n\ncreateRoot(document.getElementById('root')!).render(\n  <StrictMode>\n    <App />\n  </StrictMode>,\n);\n`,
        'src/App.tsx': `export default function App() {\n  return (\n    <main style={{ fontFamily: 'system-ui, sans-serif', padding: 24 }}>\n      <h1>${projectName}</h1>\n      <p>${desc}</p>\n    </main>\n  );\n}\n`,
        'README.md': `# ${projectName}\n\n${desc}\n`,
        '.gitignore': commonIgnore,
      },
    },
    java: {
      entryFile: 'Main.java',
      setupCommand: null,
      files: {
        'Main.java': `public class Main {\n    public static void main(String[] args) {\n        System.out.println("Hello from ${projectName}!");\n    }\n}\n`,
        'README.md': `# ${projectName}\n\n${desc}\n`,
        '.gitignore': `${commonIgnore}*.class\n`,
      },
    },
    c: {
      entryFile: 'main.c',
      setupCommand: null,
      files: {
        'main.c': `#include <stdio.h>\n\nint main(void) {\n    printf("Hello from ${projectName}!\\n");\n    return 0;\n}\n`,
        'README.md': `# ${projectName}\n\n${desc}\n`,
        '.gitignore': `${commonIgnore}*.exe\n*.o\n`,
      },
    },
    cpp: {
      entryFile: 'main.cpp',
      setupCommand: null,
      files: {
        'main.cpp': `#include <iostream>\n\nint main() {\n    std::cout << "Hello from ${projectName}!" << std::endl;\n    return 0;\n}\n`,
        'README.md': `# ${projectName}\n\n${desc}\n`,
        '.gitignore': `${commonIgnore}*.exe\n*.o\n`,
      },
    },
  };

  return templates[template] || templates.empty;
}

function createWorkspaceProject(
  {
    rootDir,
    projectName,
    parentFolder = 'projects',
    template = 'node',
    description = '',
    initGit = false,
  } = {},
  workspaceRoot = process.cwd(),
) {
  const cleanName = String(projectName || '').trim();
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/.test(cleanName)) {
    return {
      ok: false,
      error:
        'Project name must start with a letter or digit and use only letters, digits, ".", "_" or "-".',
    };
  }

  const baseDir = path.resolve(workspaceRoot);
  const cleanParent = String(parentFolder || 'projects')
    .trim()
    .replace(/^[/\\]+|[/\\]+$/g, '');
  if (cleanParent.includes('..')) {
    return { ok: false, error: 'Parent folder must stay inside the workspace.' };
  }

  const relProjectPath = cleanParent ? `${cleanParent}/${cleanName}` : cleanName;
  const validatedDir = validateWorkspacePath(baseDir, relProjectPath, {
    allowDirectory: true,
    mustExist: false,
    baseWorkspace: workspaceRoot,
  });

  if (fs.existsSync(validatedDir.fullPath)) {
    const existingEntries = fs.readdirSync(validatedDir.fullPath);
    if (existingEntries.length > 0) {
      return {
        ok: false,
        error: `Directory "${validatedDir.relativePath}" already exists and is not empty.`,
      };
    }
  }

  const tpl = getProjectTemplateFiles(template, cleanName, description);
  fs.mkdirSync(validatedDir.fullPath, { recursive: true });

  const filesCreated = [];
  for (const [relFile, content] of Object.entries(tpl.files)) {
    const targetFile = path.join(validatedDir.fullPath, relFile);
    fs.mkdirSync(path.dirname(targetFile), { recursive: true });
    fs.writeFileSync(targetFile, content, 'utf8');
    filesCreated.push(relFile.replace(/\\/g, '/'));
  }

  if (initGit) {
    try {
      execFile('git', ['init', '-b', 'main'], {
        cwd: validatedDir.fullPath,
        windowsHide: true,
      });
    } catch {
      // git optional
    }
  }

  return {
    ok: true,
    projectName: cleanName,
    projectDir: validatedDir.fullPath,
    relativeDir: validatedDir.relativePath,
    template,
    filesCreated,
    entryFile: tpl.entryFile,
    setupCommand: tpl.setupCommand,
  };
}

module.exports = {
  discoverClonedRepos,
  resolveAllowedRoot,
  listWorkspaceTree,
  readWorkspaceFile,
  writeWorkspaceFile,
  createWorkspaceDirectory,
  createWorkspaceProject,
  openWorkspaceInVsCode,
  getReposDetailedStatus,
  syncAllClonedRepos,
};
