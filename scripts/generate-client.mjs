import fs from 'node:fs';
import path from 'node:path';

const schemaPath = path.resolve('src/api/openhands-openapi.json');
const outPath = path.resolve('src/api/generatedTypes.ts');

async function loadSchema() {
  const fromUrlIdx = process.argv.indexOf('--from-url');
  if (fromUrlIdx !== -1 && process.argv[fromUrlIdx + 1]) {
    const url = process.argv[fromUrlIdx + 1];
    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(`Failed to fetch OpenAPI schema from ${url}: HTTP ${res.status}`);
    }
    const json = await res.json();
    fs.writeFileSync(schemaPath, JSON.stringify(json, null, 2), 'utf8');
    return json;
  }
  return JSON.parse(fs.readFileSync(schemaPath, 'utf8'));
}

function mapSchemaType(prop) {
  if (!prop) return 'unknown';
  if (prop.$ref) {
    return prop.$ref.replace('#/components/schemas/', '');
  }
  if (Array.isArray(prop.enum) && prop.enum.length > 0) {
    return prop.enum.map((v) => JSON.stringify(v)).join(' | ');
  }
  switch (prop.type) {
    case 'string':
      return 'string';
    case 'integer':
    case 'number':
      return 'number';
    case 'boolean':
      return 'boolean';
    case 'array':
      return `${mapSchemaType(prop.items)}[]`;
    case 'object':
      if (prop.properties) {
        const entries = Object.entries(prop.properties).map(([k, v]) => {
          const req = Array.isArray(prop.required) && prop.required.includes(k);
          return `  ${k}${req ? '' : '?'}: ${mapSchemaType(v)};`;
        });
        return `{\n${entries.join('\n')}\n}`;
      }
      return 'Record<string, unknown>';
    default:
      return 'unknown';
  }
}

async function main() {
  const spec = await loadSchema();
  const schemas = spec.components?.schemas ?? {};
  const lines = [
    '// AUTO-GENERATED from src/api/openhands-openapi.json via scripts/generate-client.mjs',
    '// Do not edit manually; run `npm run generate:api` to regenerate.',
    '',
  ];

  for (const [name, def] of Object.entries(schemas)) {
    const required = new Set(Array.isArray(def.required) ? def.required : []);
    lines.push(`export interface ${name} {`);
    for (const [propName, propDef] of Object.entries(def.properties ?? {})) {
      const opt = required.has(propName) ? '' : '?';
      lines.push(`  ${propName}${opt}: ${mapSchemaType(propDef)};`);
    }
    lines.push('}');
    lines.push('');
  }

  lines.push('export interface OpenHandsApiPaths {');
  for (const [route, methods] of Object.entries(spec.paths ?? {})) {
    for (const [method, op] of Object.entries(methods)) {
      const opId = op.operationId || `${method}_${route}`;
      const reqRef = op.requestBody?.content?.['application/json']?.schema;
      const resRef = op.responses?.['200']?.content?.['application/json']?.schema;
      lines.push(`  '${method.toUpperCase()} ${route}': {`);
      lines.push(`    operationId: '${opId}';`);
      lines.push(`    request: ${reqRef ? mapSchemaType(reqRef) : 'undefined'};`);
      lines.push(`    response: ${resRef ? mapSchemaType(resRef) : 'unknown'};`);
      lines.push('  };');
    }
  }
  lines.push('}');
  lines.push('');

  fs.writeFileSync(outPath, lines.join('\n'), 'utf8');
  console.log(`Generated ${outPath} from OpenAPI schema (${Object.keys(schemas).length} schemas).`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
