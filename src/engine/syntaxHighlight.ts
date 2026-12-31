export type SyntaxTokenKind =
  | 'plain'
  | 'comment'
  | 'string'
  | 'number'
  | 'keyword-ctrl'
  | 'keyword-decl'
  | 'type'
  | 'function'
  | 'variable'
  | 'operator'
  | 'bracket-0'
  | 'bracket-1'
  | 'bracket-2';

export interface SyntaxToken {
  text: string;
  kind: SyntaxTokenKind;
}

const CONTROL_KEYWORDS = new Set([
  'from',
  'import',
  'export',
  'default',
  'as',
  'if',
  'elif',
  'else',
  'for',
  'while',
  'do',
  'switch',
  'case',
  'break',
  'continue',
  'return',
  'yield',
  'try',
  'except',
  'catch',
  'finally',
  'throw',
  'raise',
  'pass',
  'with',
  'await',
  'async',
  'include',
]);

const DECL_KEYWORDS = new Set([
  'def',
  'class',
  'function',
  'const',
  'let',
  'var',
  'type',
  'interface',
  'enum',
  'extends',
  'implements',
  'public',
  'private',
  'protected',
  'static',
  'void',
  'int',
  'float',
  'double',
  'char',
  'boolean',
  'bool',
  'struct',
  'namespace',
  'using',
  'new',
  'in',
  'is',
  'and',
  'or',
  'not',
  'lambda',
  'True',
  'False',
  'None',
  'true',
  'false',
  'null',
  'undefined',
  'this',
  'self',
]);

const BUILTIN_TYPES = new Set([
  'str',
  'int',
  'float',
  'bool',
  'list',
  'dict',
  'tuple',
  'set',
  'Exception',
  'Optional',
  'List',
  'Dict',
  'Any',
  'Union',
  'Record',
  'Promise',
  'Array',
  'String',
  'Number',
  'Boolean',
  'System',
  'std',
]);

function detectLang(filePath: string): 'python' | 'cstyle' | 'json' | 'markup' | 'shell' {
  const lower = (filePath || '').toLowerCase();
  if (lower.endsWith('.py')) return 'python';
  if (lower.endsWith('.json') || lower.endsWith('.jsonc')) return 'json';
  if (lower.endsWith('.html') || lower.endsWith('.xml') || lower.endsWith('.md')) return 'markup';
  if (lower.endsWith('.ps1') || lower.endsWith('.sh') || lower.endsWith('.yml') || lower.endsWith('.yaml')) {
    return 'shell';
  }
  return 'cstyle';
}

export function tokenizeCode(code: string, filePath: string): SyntaxToken[] {
  const lang = detectLang(filePath);
  const tokens: SyntaxToken[] = [];
  let i = 0;
  let bracketDepth = 0;
  const n = code.length;

  const push = (text: string, kind: SyntaxTokenKind) => {
    if (!text) return;
    const prev = tokens[tokens.length - 1];
    if (prev && prev.kind === kind) {
      prev.text += text;
    } else {
      tokens.push({ text, kind });
    }
  };

  while (i < n) {
    const ch = code[i];

    // Whitespace
    if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n') {
      let j = i + 1;
      while (j < n && (code[j] === ' ' || code[j] === '\t' || code[j] === '\r' || code[j] === '\n')) {
        j += 1;
      }
      push(code.slice(i, j), 'plain');
      i = j;
      continue;
    }

    // Comments (# for python/shell, // and /* */ for cstyle/jsonc)
    if ((lang === 'python' || lang === 'shell') && ch === '#') {
      const end = code.indexOf('\n', i);
      const stop = end === -1 ? n : end;
      push(code.slice(i, stop), 'comment');
      i = stop;
      continue;
    }
    if ((lang === 'cstyle' || lang === 'json') && ch === '/' && code[i + 1] === '/') {
      const end = code.indexOf('\n', i);
      const stop = end === -1 ? n : end;
      push(code.slice(i, stop), 'comment');
      i = stop;
      continue;
    }
    if (lang === 'cstyle' && ch === '/' && code[i + 1] === '*') {
      const end = code.indexOf('*/', i + 2);
      const stop = end === -1 ? n : end + 2;
      push(code.slice(i, stop), 'comment');
      i = stop;
      continue;
    }

    // Triple-quoted strings in Python
    if (lang === 'python' && (code.startsWith('"""', i) || code.startsWith("'''", i))) {
      const delim = code.slice(i, i + 3);
      const end = code.indexOf(delim, i + 3);
      const stop = end === -1 ? n : end + 3;
      push(code.slice(i, stop), 'string');
      i = stop;
      continue;
    }

    // Single/Double/Backtick strings
    if (ch === '"' || ch === "'" || (lang === 'cstyle' && ch === '`')) {
      const quote = ch;
      let j = i + 1;
      while (j < n) {
        if (code[j] === '\\') {
          j += 2;
          continue;
        }
        if (code[j] === quote) {
          j += 1;
          break;
        }
        if (code[j] === '\n' && quote !== '`') break;
        j += 1;
      }
      push(code.slice(i, j), 'string');
      i = j;
      continue;
    }

    // Numbers
    if (ch >= '0' && ch <= '9') {
      let j = i + 1;
      while (j < n && /[0-9._xXa-fA-F]/.test(code[j])) j += 1;
      push(code.slice(i, j), 'number');
      i = j;
      continue;
    }

    // Brackets with VS Code rainbow depth colors
    if (ch === '(' || ch === '[' || ch === '{') {
      const kind = (`bracket-${bracketDepth % 3}`) as SyntaxTokenKind;
      bracketDepth += 1;
      push(ch, kind);
      i += 1;
      continue;
    }
    if (ch === ')' || ch === ']' || ch === '}') {
      bracketDepth = Math.max(0, bracketDepth - 1);
      const kind = (`bracket-${bracketDepth % 3}`) as SyntaxTokenKind;
      push(ch, kind);
      i += 1;
      continue;
    }

    // Identifiers & Keywords
    if (/[a-zA-Z_$]/.test(ch)) {
      let j = i + 1;
      while (j < n && /[a-zA-Z0-9_$]/.test(code[j])) j += 1;
      const word = code.slice(i, j);

      // Look ahead (skipping spaces) to see if this is a function/constructor call
      let look = j;
      while (look < n && (code[look] === ' ' || code[look] === '\t')) look += 1;
      const isCall = code[look] === '(';

      if (CONTROL_KEYWORDS.has(word)) {
        push(word, 'keyword-ctrl');
      } else if (DECL_KEYWORDS.has(word)) {
        push(word, 'keyword-decl');
      } else if (BUILTIN_TYPES.has(word) || /^[A-Z][A-Za-z0-9_]*$/.test(word)) {
        push(word, isCall && /^[a-z]/.test(word) ? 'function' : 'type');
      } else if (isCall) {
        push(word, 'function');
      } else {
        push(word, 'variable');
      }
      i = j;
      continue;
    }

    // HTML/JSX tags punctuation or operators
    if ('=+-*/%<>!&|^~?:.,;@'.includes(ch)) {
      push(ch, 'operator');
      i += 1;
      continue;
    }

    push(ch, 'plain');
    i += 1;
  }

  return tokens;
}
