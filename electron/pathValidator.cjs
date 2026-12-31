const fs = require('node:fs');
const path = require('node:path');

function assertString(value, fieldName, { maxLength = 8192, allowEmpty = false } = {}) {
  if (typeof value !== 'string') {
    throw new Error(`Invalid ${fieldName}: expected string`);
  }
  if (!allowEmpty && value.trim().length === 0) {
    throw new Error(`Invalid ${fieldName}: must not be empty`);
  }
  if (value.length > maxLength) {
    throw new Error(`Invalid ${fieldName}: exceeds maximum length (${maxLength})`);
  }
  return value;
}

function assertBoundedInt(value, fieldName, min, max, fallback) {
  if (value === undefined || value === null) return fallback;
  const num = Number(value);
  if (!Number.isFinite(num) || !Number.isInteger(num) || num < min || num > max) {
    throw new Error(`Invalid ${fieldName}: expected integer between ${min} and ${max}`);
  }
  return num;
}

function safeRealpath(targetPath) {
  try {
    return fs.realpathSync(targetPath);
  } catch {
    return path.resolve(targetPath);
  }
}

function isInsideRoot(candidatePath, rootRealPath) {
  const rel = path.relative(rootRealPath, candidatePath);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

function resolveWorkspaceRoot(requestedRoot, baseWorkspace = process.cwd()) {
  const baseReal = safeRealpath(path.resolve(baseWorkspace));
  if (!requestedRoot || typeof requestedRoot !== 'string') {
    return baseReal;
  }
  const candidate = path.resolve(requestedRoot);
  if (!fs.existsSync(candidate) || !fs.statSync(candidate).isDirectory()) {
    throw new Error('Workspace directory does not exist');
  }
  const candidateReal = safeRealpath(candidate);
  if (!isInsideRoot(candidateReal, baseReal)) {
    throw new Error('Access denied: directory is outside the active workspace');
  }
  return candidateReal;
}

function validateWorkspacePath(
  rootDir,
  targetPath,
  { allowDirectory = false, mustExist = false, baseWorkspace = process.cwd() } = {},
) {
  const cleanRel = assertString(targetPath, 'filePath', { maxLength: 1024 }).replace(/^[/\\]+/, '');
  if (cleanRel.includes('\0')) {
    throw new Error('Invalid filePath: null byte not allowed');
  }

  const rootReal = resolveWorkspaceRoot(rootDir, baseWorkspace);
  const resolved = path.resolve(rootReal, cleanRel);

  if (!isInsideRoot(resolved, rootReal)) {
    throw new Error('Access denied: path escapes workspace root');
  }

  if (fs.existsSync(resolved)) {
    const resolvedReal = safeRealpath(resolved);
    if (!isInsideRoot(resolvedReal, rootReal)) {
      throw new Error('Access denied: symlink escapes workspace root');
    }
    const stat = fs.statSync(resolvedReal);
    if (!allowDirectory && stat.isDirectory()) {
      throw new Error('Expected a file path, got a directory');
    }
    return {
      rootDir: rootReal,
      fullPath: resolvedReal,
      relativePath: path.relative(rootReal, resolvedReal).replace(/\\/g, '/'),
      exists: true,
    };
  }

  if (mustExist) {
    throw new Error(`File not found: ${cleanRel}`);
  }

  // Verify closest existing ancestor does not symlink outside workspace
  let cursor = path.dirname(resolved);
  while (cursor && cursor !== path.dirname(cursor)) {
    if (fs.existsSync(cursor)) {
      const ancestorReal = safeRealpath(cursor);
      if (!isInsideRoot(ancestorReal, rootReal)) {
        throw new Error('Access denied: parent symlink escapes workspace root');
      }
      break;
    }
    cursor = path.dirname(cursor);
  }

  return {
    rootDir: rootReal,
    fullPath: resolved,
    relativePath: path.relative(rootReal, resolved).replace(/\\/g, '/'),
    exists: false,
  };
}

module.exports = {
  assertString,
  assertBoundedInt,
  resolveWorkspaceRoot,
  validateWorkspacePath,
  isInsideRoot,
};
