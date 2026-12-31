const path = require('node:path');

// Strip VT/ANSI escape sequences emitted by ConPTY/compilers before parsing diagnostics
const ANSI_ESCAPE_RE =
  /[\u001b\u009b][[()#;?]*(?:[0-9]{1,4}(?:;[0-9]{0,4})*)?[0-9A-ORZcf-nqry=><~]/g;

function stripAnsi(input) {
  return String(input || '').replace(ANSI_ESCAPE_RE, '');
}

function toWorkspaceRelative(filePath, workspaceRoot) {
  const clean = String(filePath || '').trim();
  if (!clean) return clean;
  if (path.isAbsolute(clean)) {
    const rel = path.relative(workspaceRoot, clean);
    if (rel && !rel.startsWith('..') && !path.isAbsolute(rel)) {
      return rel.replace(/\\/g, '/');
    }
  }
  return clean.replace(/\\/g, '/').replace(/^\.\//, '');
}

function parseDiagnosticsFromOutput(rawOutput, workspaceRoot = process.cwd()) {
  const clean = stripAnsi(rawOutput);
  const lines = clean.split(/\r?\n/);
  const problems = [];
  const seen = new Set();

  function addProblem(item) {
    const normalizedFile = toWorkspaceRelative(item.file, workspaceRoot);
    if (!normalizedFile || !Number.isFinite(item.line) || item.line < 1) return;
    const key = `${normalizedFile}:${item.line}:${item.column || 1}:${item.severity}:${item.message}`;
    if (seen.has(key)) return;
    seen.add(key);
    problems.push({
      id: key,
      file: normalizedFile,
      line: item.line,
      column: item.column || 1,
      severity: item.severity === 'warning' ? 'warning' : 'error',
      source: item.source || 'compiler',
      message: item.message.trim(),
    });
  }

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i].trimEnd();
    if (!line) continue;

    // 1. TypeScript tsc paren format: src/foo.ts(12,5): error TS2322: Message
    const tscParen = /^(.+?)\((\d+),(\d+)\):\s*(error|warning)\s+(TS\d+):\s*(.+)$/i.exec(line);
    if (tscParen) {
      addProblem({
        file: tscParen[1],
        line: Number(tscParen[2]),
        column: Number(tscParen[3]),
        severity: tscParen[4].toLowerCase(),
        source: `tsc (${tscParen[5]})`,
        message: tscParen[6],
      });
      continue;
    }

    // 2. TypeScript tsc colon format: src/foo.ts:12:5 - error TS2322: Message
    const tscColon = /^(.+?):(\d+):(\d+)\s+-\s+(error|warning)\s+(TS\d+):\s*(.+)$/i.exec(line);
    if (tscColon) {
      addProblem({
        file: tscColon[1],
        line: Number(tscColon[2]),
        column: Number(tscColon[3]),
        severity: tscColon[4].toLowerCase(),
        source: `tsc (${tscColon[5]})`,
        message: tscColon[6],
      });
      continue;
    }

    // 3. GCC / G++ / Clang: C:\foo\main.c:10:5: error: expected ';'
    const gccMatch = /^([A-Za-z]:[^:]+|[^:\s][^:]*):(\d+):(\d+):\s*(fatal error|error|warning):\s*(.+)$/i.exec(
      line,
    );
    if (gccMatch) {
      addProblem({
        file: gccMatch[1],
        line: Number(gccMatch[2]),
        column: Number(gccMatch[3]),
        severity: gccMatch[4].toLowerCase().includes('warning') ? 'warning' : 'error',
        source: 'c/c++',
        message: gccMatch[5],
      });
      continue;
    }

    // 4. Javac: Hello.java:5: error: ';' expected
    const javacMatch = /^([A-Za-z]:[^:]+|[^:\s][^:]+\.java):(\d+):\s*(error|warning):\s*(.+)$/i.exec(
      line,
    );
    if (javacMatch) {
      addProblem({
        file: javacMatch[1],
        line: Number(javacMatch[2]),
        column: 1,
        severity: javacMatch[3].toLowerCase(),
        source: 'javac',
        message: javacMatch[4],
      });
      continue;
    }

    // 5. Python traceback: File "C:\...\app.py", line 7 ...
    const pyFileMatch = /^\s*File\s+"([^"]+)",\s+line\s+(\d+)/.exec(line);
    if (pyFileMatch) {
      // Look ahead for SyntaxError / Exception line within next 4 lines
      let errMsg = 'Python error';
      for (let k = i + 1; k < Math.min(lines.length, i + 5); k += 1) {
        const nextTrim = lines[k].trim();
        if (
          /^(SyntaxError|IndentationError|NameError|TypeError|ValueError|ZeroDivisionError|ImportError|ModuleNotFoundError|RuntimeError|[A-Z][A-Za-z]+Error):/.test(
            nextTrim,
          )
        ) {
          errMsg = nextTrim;
          break;
        }
      }
      addProblem({
        file: pyFileMatch[1],
        line: Number(pyFileMatch[2]),
        column: 1,
        severity: 'error',
        source: 'python',
        message: errMsg,
      });
      continue;
    }

    // 6. Node.js uncaught line pointer: C:\...\app.js:12
    const nodeFileMatch = /^([A-Za-z]:[^:\r\n]+\.(?:js|mjs|cjs|ts)):(\d+)$/.exec(line.trim());
    if (nodeFileMatch) {
      let errMsg = 'Node.js runtime/syntax error';
      for (let k = i + 1; k < Math.min(lines.length, i + 7); k += 1) {
        const nextTrim = lines[k].trim();
        if (/^(SyntaxError|ReferenceError|TypeError|Error):/.test(nextTrim)) {
          errMsg = nextTrim;
          break;
        }
      }
      addProblem({
        file: nodeFileMatch[1],
        line: Number(nodeFileMatch[2]),
        column: 1,
        severity: 'error',
        source: 'node',
        message: errMsg,
      });
    }
  }

  return problems;
}

function createDiagnosticsService({ workspaceRoot = process.cwd(), onChange } = {}) {
  let problems = [];
  let rollingBuffer = '';
  let currentRoot = workspaceRoot;

  function emit() {
    if (typeof onChange === 'function') {
      onChange([...problems]);
    }
  }

  function setRoot(dir) {
    if (dir) currentRoot = dir;
  }

  function clear() {
    rollingBuffer = '';
    problems = [];
    emit();
    return { ok: true, problems: [] };
  }

  function ingestOutput(chunk, rootDir) {
    if (rootDir) currentRoot = rootDir;
    rollingBuffer = (rollingBuffer + String(chunk || '')).slice(-64 * 1024);
    const parsed = parseDiagnosticsFromOutput(rollingBuffer, currentRoot);
    if (parsed.length !== problems.length || JSON.stringify(parsed) !== JSON.stringify(problems)) {
      problems = parsed;
      emit();
    }
    return problems;
  }

  return {
    setRoot,
    clear,
    ingestOutput,
    getProblems: () => [...problems],
  };
}

module.exports = {
  stripAnsi,
  parseDiagnosticsFromOutput,
  createDiagnosticsService,
};
