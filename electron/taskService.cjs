const { execFileSync } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { assertString, resolveWorkspaceRoot, validateWorkspacePath } = require('./pathValidator.cjs');

const LANGUAGE_BY_EXT = {
  '.py': 'python',
  '.js': 'javascript',
  '.mjs': 'javascript',
  '.cjs': 'javascript',
  '.ts': 'typescript',
  '.tsx': 'typescript',
  '.java': 'java',
  '.c': 'c',
  '.cpp': 'cpp',
  '.cc': 'cpp',
  '.cxx': 'cpp',
};

function commandExists(cmd) {
  try {
    const checker = process.platform === 'win32' ? 'where.exe' : 'which';
    execFileSync(checker, [cmd], { stdio: 'ignore', windowsHide: true });
    return true;
  } catch {
    return false;
  }
}

function stripJsonComments(raw) {
  return String(raw || '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:\\])\/\/.*$/gm, '$1')
    .replace(/,\s*([}\]])/g, '$1');
}

function safeParseJsonc(filePath) {
  if (!fs.existsSync(filePath)) return null;
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    return JSON.parse(stripJsonComments(raw));
  } catch {
    return null;
  }
}

function quoteForShell(value, shell) {
  const str = String(value);
  if (shell === 'powershell' || shell === 'pwsh') {
    return `'${str.replace(/'/g, "''")}'`;
  }
  if (shell === 'cmd') {
    return `"${str.replace(/"/g, '\\"')}"`;
  }
  // git-bash / wsl
  return `'${str.replace(/'/g, `'\\''`)}'`;
}

function toWslPath(winPath) {
  const resolved = path.resolve(winPath);
  const match = /^([A-Za-z]):[\\/](.*)$/.exec(resolved);
  if (!match) return resolved.replace(/\\/g, '/');
  const drive = match[1].toLowerCase();
  const rest = match[2].replace(/\\/g, '/');
  return `/mnt/${drive}/${rest}`;
}

function normalizePathForShell(targetPath, shell) {
  if (shell === 'wsl') return toWslPath(targetPath);
  if (shell === 'git-bash') return path.resolve(targetPath).replace(/\\/g, '/');
  return path.resolve(targetPath);
}

function invokeBinaryForShell(exePathOrName, args, shell) {
  const quotedExe = quoteForShell(exePathOrName, shell);
  const quotedArgs = args.map((a) => quoteForShell(a, shell)).join(' ');
  const prefix = shell === 'powershell' || shell === 'pwsh' ? '& ' : '';
  return `${prefix}${quotedExe}${quotedArgs ? ` ${quotedArgs}` : ''}`;
}

function chainCompileAndRun(compileCmd, runCmd, shell) {
  if (!compileCmd) return runCmd;
  if (shell === 'powershell' || shell === 'pwsh') {
    return `${compileCmd}; if ($?) { ${runCmd} }`;
  }
  return `${compileCmd} && ${runCmd}`;
}

function missingToolError(toolName) {
  const hints = {
    python:
      'Python is not installed or not in PATH. Install Python 3 from https://www.python.org/downloads/ or run: winget install Python.Python.3.12',
    node:
      'Node.js is not installed or not in PATH. Install Node.js LTS from https://nodejs.org/ or run: winget install OpenJS.NodeJS.LTS',
    tsx:
      'TypeScript runner not found. Install local dependencies (npm install -D tsx typescript) or install tsx globally: npm install -g tsx',
    javac:
      'Java JDK (javac) is not installed or not in PATH. Install Eclipse Temurin JDK: winget install EclipseAdoptium.Temurin.21.JDK',
    java:
      'Java runtime (java) is not installed or not in PATH. Install Eclipse Temurin JDK: winget install EclipseAdoptium.Temurin.21.JDK',
    gcc:
      'C compiler (gcc) is not installed or not in PATH. Install MSYS2 MinGW-w64 (winget install MSYS2.MSYS2, then install mingw-w64-ucrt-x86_64-gcc) or LLVM Clang.',
    'g++':
      'C++ compiler (g++) is not installed or not in PATH. Install MSYS2 MinGW-w64 (winget install MSYS2.MSYS2, then install mingw-w64-ucrt-x86_64-gcc).',
    mvn: 'Apache Maven (mvn) is not installed. Run: winget install Apache.Maven',
    gradle:
      'Gradle is not installed and no gradlew.bat wrapper was found. Run: winget install Gradle.Gradle',
  };
  return hints[toolName] || `Required tool "${toolName}" is not installed or not in PATH.`;
}

function findLocalPython(workspaceRoot) {
  const candidates =
    process.platform === 'win32'
      ? [
          path.join(workspaceRoot, '.venv', 'Scripts', 'python.exe'),
          path.join(workspaceRoot, 'venv', 'Scripts', 'python.exe'),
        ]
      : [
          path.join(workspaceRoot, '.venv', 'bin', 'python'),
          path.join(workspaceRoot, 'venv', 'bin', 'python'),
        ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

function detectProjectConfig(workspaceRoot) {
  const root = resolveWorkspaceRoot(workspaceRoot);
  const pkgPath = path.join(root, 'package.json');
  const reqPath = path.join(root, 'requirements.txt');
  const pomPath = path.join(root, 'pom.xml');
  const gradlePath = path.join(root, 'build.gradle');
  const gradleKtsPath = path.join(root, 'build.gradle.kts');
  const tasksJsonPath = path.join(root, '.vscode', 'tasks.json');
  const launchJsonPath = path.join(root, '.vscode', 'launch.json');

  let packageScripts = {};
  if (fs.existsSync(pkgPath)) {
    try {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
      if (pkg && typeof pkg.scripts === 'object' && pkg.scripts) {
        packageScripts = pkg.scripts;
      }
    } catch {
      // ignore invalid package.json
    }
  }

  const tasksConfig = safeParseJsonc(tasksJsonPath);
  const launchConfig = safeParseJsonc(launchJsonPath);

  const vscodeTasks = Array.isArray(tasksConfig?.tasks)
    ? tasksConfig.tasks
        .filter((t) => t && typeof t.label === 'string' && typeof t.command === 'string')
        .map((t) => ({
          label: t.label,
          type: t.type || 'shell',
          command: t.command,
          args: Array.isArray(t.args) ? t.args.map(String) : [],
          isDefault: Boolean(
            t.group === 'build' ||
              t.group?.kind === 'build' && t.group?.isDefault,
          ),
        }))
    : [];

  const vscodeLaunch = Array.isArray(launchConfig?.configurations)
    ? launchConfig.configurations
        .filter((c) => c && typeof c.name === 'string')
        .map((c) => ({
          name: c.name,
          type: String(c.type || ''),
          request: String(c.request || 'launch'),
          program: c.program ? String(c.program) : undefined,
          args: Array.isArray(c.args) ? c.args.map(String) : [],
        }))
    : [];

  return {
    rootDir: root,
    hasPackageJson: fs.existsSync(pkgPath),
    packageScripts,
    hasRequirementsTxt: fs.existsSync(reqPath),
    hasPomXml: fs.existsSync(pomPath),
    hasGradle: fs.existsSync(gradlePath) || fs.existsSync(gradleKtsPath),
    hasGradleWrapper:
      fs.existsSync(path.join(root, 'gradlew.bat')) ||
      fs.existsSync(path.join(root, 'gradlew')),
    vscodeTasks,
    vscodeLaunch,
  };
}

function substituteVscodeVars(text, workspaceRoot, fullFilePath) {
  const baseName = path.basename(fullFilePath);
  const baseNoExt = path.basename(fullFilePath, path.extname(fullFilePath));
  const rel = path.relative(workspaceRoot, fullFilePath);
  return String(text || '')
    .replace(/\$\{workspaceFolder\}/g, workspaceRoot)
    .replace(/\$\{file\}/g, fullFilePath)
    .replace(/\$\{fileBasename\}/g, baseName)
    .replace(/\$\{fileBasenameNoExtension\}/g, baseNoExt)
    .replace(/\$\{fileDirname\}/g, path.dirname(fullFilePath))
    .replace(/\$\{relativeFile\}/g, rel);
}

function extractJavaClassTarget(fullFilePath) {
  const fileBase = path.basename(fullFilePath, '.java');
  let packageName = '';
  try {
    const content = fs.readFileSync(fullFilePath, 'utf8');
    const pkgMatch = /^\s*package\s+([a-zA-Z_][\w.]*)\s*;/m.exec(content);
    if (pkgMatch) packageName = pkgMatch[1];
  } catch {
    // ignore
  }
  return packageName ? `${packageName}.${fileBase}` : fileBase;
}

function buildRunPlan({ rootDir, filePath, shell = 'powershell', overrideTaskLabel }) {
  const project = detectProjectConfig(rootDir);
  const workspaceRoot = project.rootDir;

  // Explicit .vscode/tasks.json override when selected
  if (overrideTaskLabel) {
    const matchedTask = project.vscodeTasks.find((t) => t.label === overrideTaskLabel);
    if (!matchedTask) {
      throw new Error(`VS Code task "${overrideTaskLabel}" not found in .vscode/tasks.json`);
    }
    const targetFile = filePath
      ? validateWorkspacePath(workspaceRoot, filePath, { mustExist: false, baseWorkspace: workspaceRoot }).fullPath
      : workspaceRoot;
    const cmd = substituteVscodeVars(matchedTask.command, workspaceRoot, targetFile);
    const args = matchedTask.args.map((a) => substituteVscodeVars(a, workspaceRoot, targetFile));
    const fullCmd = args.length > 0 ? invokeBinaryForShell(cmd, args, shell) : cmd;
    return {
      ok: true,
      language: 'task',
      command: fullCmd,
      label: matchedTask.label,
      cwd: workspaceRoot,
    };
  }

  const validated = validateWorkspacePath(workspaceRoot, filePath, {
    allowDirectory: false,
    mustExist: true,
    baseWorkspace: workspaceRoot,
  });
  const ext = path.extname(validated.fullPath).toLowerCase();
  const language = LANGUAGE_BY_EXT[ext];

  if (!language) {
    throw new Error(
      `Unsupported file type "${ext || '(none)'}". Supported: Python (.py), JavaScript (.js/.mjs/.cjs), TypeScript (.ts/.tsx), Java (.java), C (.c), C++ (.cpp).`,
    );
  }

  // Check if .vscode/launch.json provides args for this exact file
  const matchedLaunch = project.vscodeLaunch.find((cfg) => {
    if (!cfg.program) return false;
    const expanded = substituteVscodeVars(cfg.program, workspaceRoot, validated.fullPath);
    return path.resolve(expanded).toLowerCase() === path.resolve(validated.fullPath).toLowerCase();
  });
  const extraArgs = matchedLaunch
    ? matchedLaunch.args.map((a) => substituteVscodeVars(a, workspaceRoot, validated.fullPath))
    : [];

  const shellFilePath = normalizePathForShell(validated.fullPath, shell);
  const buildDirWin = path.join(workspaceRoot, '.forgex-build');
  const stem = path.basename(validated.fullPath, ext).replace(/[^a-zA-Z0-9._-]/g, '_');

  if (language === 'python') {
    const localPy = findLocalPython(workspaceRoot);
    const pythonExe = localPy ? normalizePathForShell(localPy, shell) : 'python';
    if (!localPy && !commandExists('python') && !commandExists('py')) {
      throw new Error(missingToolError('python'));
    }
    const exe = !localPy && !commandExists('python') && commandExists('py') ? 'py' : pythonExe;
    return {
      ok: true,
      language,
      filePath: validated.relativePath,
      cwd: workspaceRoot,
      command: invokeBinaryForShell(exe, [shellFilePath, ...extraArgs], shell),
    };
  }

  if (language === 'javascript') {
    if (!commandExists('node')) {
      throw new Error(missingToolError('node'));
    }
    return {
      ok: true,
      language,
      filePath: validated.relativePath,
      cwd: workspaceRoot,
      command: invokeBinaryForShell('node', [shellFilePath, ...extraArgs], shell),
    };
  }

  if (language === 'typescript') {
    if (!commandExists('node')) {
      throw new Error(missingToolError('node'));
    }
    const localTsx = path.join(
      workspaceRoot,
      'node_modules',
      '.bin',
      process.platform === 'win32' && shell !== 'git-bash' && shell !== 'wsl'
        ? 'tsx.cmd'
        : 'tsx',
    );
    const localTsc = path.join(
      workspaceRoot,
      'node_modules',
      '.bin',
      process.platform === 'win32' && shell !== 'git-bash' && shell !== 'wsl'
        ? 'tsc.cmd'
        : 'tsc',
    );

    if (fs.existsSync(localTsx)) {
      const tsxCmd = invokeBinaryForShell(
        normalizePathForShell(localTsx, shell),
        [shellFilePath, ...extraArgs],
        shell,
      );
      if (fs.existsSync(localTsc)) {
        const typecheckCmd = invokeBinaryForShell(
          normalizePathForShell(localTsc, shell),
          ['--noEmit', '--skipLibCheck', shellFilePath],
          shell,
        );
        return {
          ok: true,
          language,
          filePath: validated.relativePath,
          cwd: workspaceRoot,
          compileCommand: typecheckCmd,
          command: chainCompileAndRun(typecheckCmd, tsxCmd, shell),
        };
      }
      return {
        ok: true,
        language,
        filePath: validated.relativePath,
        cwd: workspaceRoot,
        command: tsxCmd,
      };
    }

    if (commandExists('tsx')) {
      return {
        ok: true,
        language,
        filePath: validated.relativePath,
        cwd: workspaceRoot,
        command: invokeBinaryForShell('tsx', [shellFilePath, ...extraArgs], shell),
      };
    }

    if (fs.existsSync(localTsc) || commandExists('tsc')) {
      const outDirWin = path.join(buildDirWin, 'ts');
      fs.mkdirSync(outDirWin, { recursive: true });
      const outDirShell = normalizePathForShell(outDirWin, shell);
      const tscExe = fs.existsSync(localTsc) ? normalizePathForShell(localTsc, shell) : 'tsc';
      const compiledJs = normalizePathForShell(path.join(outDirWin, `${stem}.js`), shell);
      const compileCmd = invokeBinaryForShell(
        tscExe,
        ['--outDir', outDirShell, '--module', 'commonjs', '--target', 'es2022', shellFilePath],
        shell,
      );
      const runCmd = invokeBinaryForShell('node', [compiledJs, ...extraArgs], shell);
      return {
        ok: true,
        language,
        filePath: validated.relativePath,
        cwd: workspaceRoot,
        compileCommand: compileCmd,
        command: chainCompileAndRun(compileCmd, runCmd, shell),
      };
    }

    // Node >=22 supports strip-types for pure TypeScript syntax
    const nodeMajor = Number(process.versions.node.split('.')[0]);
    if (nodeMajor >= 22) {
      return {
        ok: true,
        language,
        filePath: validated.relativePath,
        cwd: workspaceRoot,
        command: invokeBinaryForShell(
          'node',
          ['--experimental-strip-types', shellFilePath, ...extraArgs],
          shell,
        ),
      };
    }

    throw new Error(missingToolError('tsx'));
  }

  if (language === 'java') {
    if (!commandExists('javac')) throw new Error(missingToolError('javac'));
    if (!commandExists('java')) throw new Error(missingToolError('java'));
    const outDirWin = path.join(buildDirWin, 'java');
    fs.mkdirSync(outDirWin, { recursive: true });
    const outDirShell = normalizePathForShell(outDirWin, shell);
    const mainClass = extractJavaClassTarget(validated.fullPath);
    const compileCmd = invokeBinaryForShell('javac', ['-d', outDirShell, shellFilePath], shell);
    const runCmd = invokeBinaryForShell('java', ['-cp', outDirShell, mainClass, ...extraArgs], shell);
    return {
      ok: true,
      language,
      filePath: validated.relativePath,
      cwd: workspaceRoot,
      compileCommand: compileCmd,
      command: chainCompileAndRun(compileCmd, runCmd, shell),
    };
  }

  if (language === 'c' || language === 'cpp') {
    const compiler = language === 'c' ? 'gcc' : 'g++';
    if (!commandExists(compiler)) {
      throw new Error(missingToolError(compiler));
    }
    fs.mkdirSync(buildDirWin, { recursive: true });
    const exeName = process.platform === 'win32' && shell !== 'wsl' ? `${stem}.exe` : stem;
    const outBinWin = path.join(buildDirWin, exeName);
    const outBinShell = normalizePathForShell(outBinWin, shell);
    const compileCmd = invokeBinaryForShell(compiler, [shellFilePath, '-o', outBinShell], shell);
    const runCmd = invokeBinaryForShell(outBinShell, extraArgs, shell);
    return {
      ok: true,
      language,
      filePath: validated.relativePath,
      cwd: workspaceRoot,
      compileCommand: compileCmd,
      command: chainCompileAndRun(compileCmd, runCmd, shell),
    };
  }

  throw new Error(`No runner configured for ${language}`);
}

function buildProjectScriptCommand({ rootDir, scriptName, kind = 'npm', shell = 'powershell' }) {
  const workspaceRoot = resolveWorkspaceRoot(rootDir);
  if (kind === 'npm') {
    const cleanScript = assertString(scriptName, 'scriptName', { maxLength: 100 });
    return {
      ok: true,
      cwd: workspaceRoot,
      command: invokeBinaryForShell(
        process.platform === 'win32' && shell === 'cmd' ? 'npm.cmd' : 'npm',
        ['run', cleanScript],
        shell,
      ),
    };
  }
  if (kind === 'maven') {
    if (!commandExists('mvn')) throw new Error(missingToolError('mvn'));
    return {
      ok: true,
      cwd: workspaceRoot,
      command: invokeBinaryForShell('mvn', ['test'], shell),
    };
  }
  if (kind === 'gradle') {
    const wrapper = path.join(workspaceRoot, 'gradlew.bat');
    if (fs.existsSync(wrapper)) {
      return {
        ok: true,
        cwd: workspaceRoot,
        command: invokeBinaryForShell(normalizePathForShell(wrapper, shell), ['test'], shell),
      };
    }
    if (!commandExists('gradle')) throw new Error(missingToolError('gradle'));
    return {
      ok: true,
      cwd: workspaceRoot,
      command: invokeBinaryForShell('gradle', ['test'], shell),
    };
  }
  throw new Error(`Unknown project task kind: ${kind}`);
}

function createTaskService({
  terminalManager,
  diagnosticsService,
  initialDir = process.cwd(),
  onStatus,
} = {}) {
  const activeRuns = new Map();
  let lastRunRequest = null;

  function emitStatus(payload) {
    if (typeof onStatus === 'function') {
      onStatus(payload);
    }
  }

  function runInTerminal({
    sessionId,
    rootDir,
    filePath,
    scriptName,
    scriptKind,
    overrideTaskLabel,
    initiator = 'user',
    approved = true,
  }) {
    if (initiator === 'agent' && !approved) {
      return {
        ok: false,
        blocked: true,
        error: 'Blocked: commands started by AI agents require your approval first.',
      };
    }

    const targetSession = sessionId ? terminalManager?.getSessionInfo(sessionId) : null;
    if (!targetSession || !targetSession.ok) {
      throw new Error('No active integrated terminal session. Open the Terminal pane first.');
    }

    const shell = targetSession.shell || 'powershell';
    const cwd = rootDir || targetSession.cwd || initialDir;

    if (diagnosticsService) {
      diagnosticsService.setRoot(cwd);
      diagnosticsService.clear();
    }

    let plan;
    if (scriptName) {
      plan = buildProjectScriptCommand({
        rootDir: cwd,
        scriptName,
        kind: scriptKind || 'npm',
        shell,
      });
    } else {
      plan = buildRunPlan({
        rootDir: cwd,
        filePath,
        shell,
        overrideTaskLabel,
      });
    }

    const runId = crypto.randomUUID();
    lastRunRequest = {
      sessionId,
      rootDir: cwd,
      filePath,
      scriptName,
      scriptKind,
      overrideTaskLabel,
      initiator,
      approved,
    };

    const record = {
      runId,
      sessionId,
      filePath: filePath || scriptName || overrideTaskLabel || '',
      language: plan.language || scriptKind || 'task',
      shell,
      command: plan.command,
      status: 'running',
      startedAt: Date.now(),
      approved: Boolean(approved),
    };
    activeRuns.set(sessionId, record);
    emitStatus({ ...record });

    // Execute command inside the real interactive terminal PTY so STDIN & STDOUT flow live
    const newline = '\r';
    terminalManager.write(sessionId, `${plan.command}${newline}`);

    return {
      ok: true,
      ...record,
    };
  }

  function rerunLast({ sessionId } = {}) {
    if (!lastRunRequest) {
      return { ok: false, error: 'Nothing has been run yet' };
    }
    return runInTerminal({
      ...lastRunRequest,
      sessionId: sessionId || lastRunRequest.sessionId,
    });
  }

  function stopRun({ sessionId } = {}) {
    const cleanId = assertString(sessionId, 'sessionId', { maxLength: 128 });
    const record = activeRuns.get(cleanId);
    if (terminalManager) {
      try {
        terminalManager.write(cleanId, '\x03');
      } catch {
        // ignore if already closed
      }
    }
    if (record) {
      record.status = 'stopped';
      record.endedAt = Date.now();
      emitStatus({ ...record });
    }
    return { ok: true, stopped: true, sessionId: cleanId };
  }

  function completeRun(sessionId, status = 'completed') {
    const record = activeRuns.get(sessionId);
    if (!record) return;
    record.status = status;
    record.endedAt = Date.now();
    emitStatus({ ...record });
  }

  return {
    detectProjectConfig: (dir) => detectProjectConfig(dir || initialDir),
    buildRunPlan,
    buildProjectScriptCommand,
    runFile: runInTerminal,
    rerunLast,
    stop: stopRun,
    completeRun,
    getActiveRun: (sessionId) => activeRuns.get(sessionId) || null,
  };
}

module.exports = {
  LANGUAGE_BY_EXT,
  commandExists,
  quoteForShell,
  normalizePathForShell,
  chainCompileAndRun,
  missingToolError,
  detectProjectConfig,
  buildRunPlan,
  buildProjectScriptCommand,
  createTaskService,
};
