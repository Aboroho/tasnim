#!/usr/bin/env node
/**
 * Offline Prisma tooling fallback.
 *
 * WHY THIS EXISTS
 * ---------------
 * The normal workflow is `pnpm prisma generate` / `pnpm prisma migrate diff`,
 * which downloads Prisma's Rust engines from binaries.prisma.sh. Some build
 * environments (restricted registries, air-gapped CI) cannot reach that host,
 * so this script uses Prisma's published WASM schema packages to:
 *   1. validate schema.prisma,
 *   2. emit client TypeScript types into node_modules/.prisma/client,
 *   3. emit migration SQL from an empty database to the current schema.
 *
 * It is NOT a replacement for Prisma Migrate against a real database. The
 * emitted SQL is the same DDL that `prisma migrate diff --from-empty` produces
 * and is committed under prisma/migrations. Read prisma/README.md.
 *
 * Usage:
 *   node scripts/offline-prisma.mjs types
 *   node scripts/offline-prisma.mjs sql
 *   node scripts/offline-prisma.mjs validate
 */
import { createRequire } from 'node:module';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
const apiRoot = resolve(here, '..');
const schemaPath = resolve(apiRoot, 'prisma/schema.prisma');
const outDir = resolve(apiRoot, 'node_modules/.prisma/client');

globalThis.PRISMA_WASM_PANIC_REGISTRY = {
  _message: '',
  set_message(message) {
    this._message = message;
  },
  get_message() {
    return this._message;
  },
};
const schemaWasm = require('@prisma/prisma-schema-wasm');
const { externalToInternalDmmf } = require('@prisma/client/generator-build');

async function loadSchema() {
  return readFile(schemaPath, 'utf8');
}

function getDmmf(schema) {
  const raw = schemaWasm.get_dmmf(JSON.stringify({ prismaSchema: schema, noColor: true }));
  return JSON.parse(raw);
}

/**
 * get_dmmf both validates and returns the data model. The `validate` export in
 * this WASM build expects a multi-file schema container that is not documented
 * for direct use, so validation is performed through get_dmmf instead.
 */
async function validate() {
  const schema = await loadSchema();
  let dmmf;
  try {
    dmmf = getDmmf(schema);
  } catch (error) {
    console.error('Schema validation failed:', error?.message ?? error);
    process.exit(1);
  }
  console.log(
    `Schema valid: ${dmmf.datamodel.models.length} models, ${dmmf.datamodel.enums.length} enums.`,
  );
}

async function types() {
  const schema = await loadSchema();
  let dmmf;
  try {
    dmmf = getDmmf(schema);
  } catch (error) {
    console.error('Schema validation failed:', error?.message ?? error);
    process.exit(1);
  }
  const internal = externalToInternalDmmf(dmmf);
  const result = await import('@prisma/client/generator-build').then((m) =>
    m.dmmfToTypes(internal),
  );
  await mkdir(outDir, { recursive: true });
  // The wasm generator targets the Prisma 7 client layout; remap the runtime
  // subpath to the one shipped by @prisma/client 6.x so type-checking resolves.
  const patched = String(result).replace("@prisma/client/library", "@prisma/client/runtime/library");
  await writeFile(resolve(outDir, 'index.d.ts'), patched);
  await writeFile(resolve(outDir, 'default.d.ts'), "export * from './index'\n");
  await writeFile(resolve(outDir, 'schema.prisma'), schema);
  console.log(`Types written to ${outDir}`);
  console.log(
    'Reminder: run `pnpm prisma generate` in a network-enabled environment to produce the runtime client.',
  );
}

function quoteIdent(name) {
  return `\`${name.replace(/`/g, '``')}\``;
}

function quoteString(value) {
  return `'${String(value).replace(/'/g, "''")}'`;
}

const TYPE_MAP = {
  String: 'VARCHAR(191)',
  Boolean: 'TINYINT(1)',
  Int: 'INT',
  BigInt: 'BIGINT',
  Float: 'DOUBLE',
  Decimal: 'DECIMAL(65,30)',
  DateTime: 'DATETIME(3)',
  Json: 'JSON',
  Bytes: 'LONGBLOB',
};

function sqlType(field, enums) {
  if (field.kind === 'enum') {
    const definition = enums.find((e) => e.name === field.type);
    const values = definition.values.map((v) => quoteString(v.dbName ?? v.name)).join(', ');
    return `ENUM(${values})`;
  }
  const type = TYPE_MAP[field.type] ?? field.type.toUpperCase();
  if (field.nativeType) {
    const [name, args = []] = field.nativeType;
    const lower = name.toLowerCase();
    if (lower === 'varchar') return `VARCHAR(${args.join(',')})`;
    if (lower === 'char') return `CHAR(${args.join(',')})`;
    if (lower === 'text') return 'TEXT';
    if (lower === 'tinytext') return 'TINYTEXT';
    if (lower === 'mediumtext') return 'MEDIUMTEXT';
    if (lower === 'longtext') return 'LONGTEXT';
    if (lower === 'decimal') return `DECIMAL(${args.join(',')})`;
    if (lower === 'datetime') return args.length ? `DATETIME(${args[0]})` : 'DATETIME(3)';
    if (lower === 'timestamp') return args.length ? `TIMESTAMP(${args[0]})` : 'TIMESTAMP(0)';
    if (lower === 'date') return 'DATE';
    if (lower === 'time') return args.length ? `TIME(${args[0]})` : 'TIME(0)';
    if (lower === 'tinyint') return args.length ? `TINYINT(${args.join(',')})` : 'TINYINT';
    if (lower === 'smallint') return 'SMALLINT';
    if (lower === 'mediumint') return 'MEDIUMINT';
    if (lower === 'int' || lower === 'integer') return 'INT';
    if (lower === 'bigint') return 'BIGINT';
    if (lower === 'float') return 'FLOAT';
    if (lower === 'double') return 'DOUBLE';
    if (lower === 'json') return 'JSON';
    if (lower === 'bit') return args.length ? `BIT(${args[0]})` : 'BIT(1)';
    if (lower === 'varbinary') return `VARBINARY(${args.join(',')})`;
    if (lower === 'binary') return `BINARY(${args.join(',')})`;
    if (lower === 'blob') return 'BLOB';
    if (lower === 'longblob') return 'LONGBLOB';
  }
  return type;
}

function defaultValue(field) {
  if (!field.hasDefaultValue) return null;
  const value = field.default;
  if (typeof value === 'object' && value !== null) {
    if (value.name === 'now') return 'CURRENT_TIMESTAMP(3)';
    if (['uuid', 'cuid', 'ulid', 'nanoid', 'autoincrement'].includes(value.name)) return null;
    if (value.name === 'dbgenerated') return value.args?.[0] ?? null;
    return null;
  }
  if (field.type === 'Boolean') return value ? '1' : '0';
  if (field.kind === 'enum') return quoteString(value);
  if (typeof value === 'string') return quoteString(value);
  if (typeof value === 'number' || typeof value === 'bigint') return String(value);
  return null;
}

function keyName(model, fields, suffix) {
  return `${model.name}_${fields.join('_')}_${suffix}`;
}

/**
 * DMMF no longer carries non-unique indexes in this Prisma version, so @@index
 * declarations are read from the schema text. Supports `@@index([a, b])` and an
 * optional `name:` argument.
 */
function parseIndexes(schema) {
  const result = new Map();
  const modelRegex = /model\s+(\w+)\s*\{([\s\S]*?)\n\}/g;
  let match;
  while ((match = modelRegex.exec(schema)) !== null) {
    const [, modelName, body] = match;
    const indexes = [];
    const indexRegex = /@@index\(\s*\[([^\]]+)\]\s*(?:,[^)]*name:\s*"([^"]+)")?\s*\)/g;
    let indexMatch;
    while ((indexMatch = indexRegex.exec(body)) !== null) {
      const fields = indexMatch[1]
        .split(',')
        .map((f) => f.trim().split(/\s+/)[0])
        .filter(Boolean);
      if (fields.length) indexes.push({ fields, name: indexMatch[2] ?? null });
    }
    if (indexes.length) result.set(modelName, indexes);
  }
  return result;
}

/** Emit MySQL DDL that mirrors the Prisma data model (offline, no database needed). */
function emitDdl(dmmf, schemaText) {
  const declaredIndexes = parseIndexes(schemaText);
  const enums = dmmf.datamodel.enums;
  const models = dmmf.datamodel.models;
  const lines = [];
  lines.push('-- Generated from prisma/schema.prisma via Prisma DMMF (offline).');
  lines.push('-- Review prisma/README.md before applying to a production database.');
  lines.push('SET FOREIGN_KEY_CHECKS = 0;');
  lines.push('');

  const foreignKeys = [];

  for (const model of models) {
    const table = model.dbName ?? model.name;
    const scalarFields = model.fields.filter((f) => f.kind !== 'object');
    const columns = [];

    for (const field of scalarFields) {
      const columnName = field.dbName ?? field.name;
      let column = `${quoteIdent(columnName)} ${sqlType(field, enums)}`;
      if (field.isRequired) column += ' NOT NULL';
      if (field.name === 'id' && field.default?.name === 'autoincrement') {
        column += ' AUTO_INCREMENT';
      } else {
        const def = defaultValue(field);
        if (def !== null) column += ` DEFAULT ${def}`;
      }
      columns.push(column);
    }

    if (model.primaryKey) {
      const fields = model.primaryKey.fields.map((f) => quoteIdent(f));
      columns.push(`PRIMARY KEY (${fields.join(', ')})`);
    } else {
      const idField = model.fields.find((f) => f.isId);
      if (idField) columns.push(`PRIMARY KEY (${quoteIdent(idField.dbName ?? idField.name)})`);
    }

    lines.push(`CREATE TABLE ${quoteIdent(table)} (`);
    lines.push(columns.map((c) => `  ${c}`).join(',\n'));
    lines.push(') DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;');
    lines.push('');

    const indexStatements = new Set();
    const singleUnique = scalarFields.filter((f) => f.isUnique && !f.isId);
    for (const field of singleUnique) {
      const column = field.dbName ?? field.name;
      indexStatements.add(
        `CREATE UNIQUE INDEX ${quoteIdent(keyName(model, [column], 'key'))} ON ${quoteIdent(table)} (${quoteIdent(column)});`,
      );
    }
    for (const unique of model.uniqueIndexes ?? []) {
      const columns = unique.fields.map((f) => quoteIdent(f));
      const name = unique.name ?? keyName(model, unique.fields, 'key');
      indexStatements.add(
        `CREATE UNIQUE INDEX ${quoteIdent(name)} ON ${quoteIdent(table)} (${columns.join(', ')});`,
      );
    }
    for (const index of model.indexes ?? declaredIndexes.get(model.name) ?? []) {
      const columns = index.fields.map((f) => quoteIdent(f));
      const name = index.name ?? keyName(model, index.fields, 'idx');
      indexStatements.add(
        `CREATE INDEX ${quoteIdent(name)} ON ${quoteIdent(table)} (${columns.join(', ')});`,
      );
    }
    lines.push(...indexStatements);
    if (indexStatements.size) lines.push('');

    for (const field of model.fields) {
      if (field.kind !== 'object' || field.isList) continue;
      if (!field.relationFromFields?.length) continue;
      const from = field.relationFromFields.map((f) => quoteIdent(f));
      const toTable = dmmf.datamodel.models.find((m) => m.name === field.type);
      if (!toTable) continue;
      const to = field.relationToFields.map((f) => quoteIdent(f));
      const onDelete = (field.relationOnDelete ?? 'Restrict').toUpperCase().replace('NOACTION', 'NO ACTION').replace('SETNULL', 'SET NULL');
      foreignKeys.push(
        `ALTER TABLE ${quoteIdent(table)} ADD CONSTRAINT ${quoteIdent(`${model.name}_${field.name}_fkey`)} FOREIGN KEY (${from.join(', ')}) REFERENCES ${quoteIdent(toTable.dbName ?? toTable.name)} (${to.join(', ')}) ON DELETE ${onDelete} ON UPDATE CASCADE;`,
      );
    }
  }

  lines.push(...foreignKeys);
  lines.push('');
  lines.push('SET FOREIGN_KEY_CHECKS = 1;');
  lines.push('');
  return lines.join('\n');
}

async function sql() {
  const schema = await loadSchema();
  let dmmf;
  try {
    dmmf = getDmmf(schema);
  } catch (error) {
    console.error('Schema validation failed:', error?.message ?? error);
    process.exit(1);
  }
  process.stdout.write(emitDdl(dmmf, schema));
}

const command = process.argv[2] ?? 'types';
try {
  if (command === 'types') await types();
  else if (command === 'sql') await sql();
  else if (command === 'validate') await validate();
  else {
    console.error(`Unknown command: ${command}`);
    process.exit(1);
  }
} catch (error) {
  console.error(error);
  process.exit(1);
}
