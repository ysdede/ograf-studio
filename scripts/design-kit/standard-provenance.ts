import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';

const EBU = 'https://ograf.ebu.io/v1/specification/json-schemas/';
const JSON_SCHEMA_META = 'https://json-schema.org/draft/2020-12/schema';

export interface SchemaFileLock {
  id: string;
  localPath: string;
  canonicalSha256: string;
  rawSha256: string;
}
export interface SchemaProvenanceLock {
  standard: 'EBU OGraf Graphics v1';
  sourceRepo: 'https://github.com/ebu/ograf.git';
  sourceCommit: string;
  accessedOn: string;
  rootSchemaId: string;
  canonicalClosureSha256: string;
  files: SchemaFileLock[];
}
export interface ComparedSchemaFile extends SchemaFileLock {
  upstreamPath: string;
  upstreamCanonicalSha256: string;
  upstreamRawSha256: string;
  byteEqual: boolean;
  semanticEqual: boolean;
}
export interface SchemaComparison {
  standard: 'EBU OGraf Graphics v1';
  sourceRepo: 'https://github.com/ebu/ograf.git';
  sourceCommit: string;
  rootSchemaId: string;
  localRootPath: string;
  files: ComparedSchemaFile[];
  closureRefs: string[];
  unresolvedRefs: string[];
  canonicalClosureSha256: string;
  upstreamCanonicalClosureSha256: string;
  allSemanticEqual: boolean;
  allByteEqual: boolean;
}
export interface CompareSchemaOptions {
  localSchemasPath: string;
  upstreamCheckout: string;
  rootSchemaFile?: string;
  expectedUpstreamCommit?: string;
}
export interface OfflineLockResult {
  valid: boolean;
  errors: string[];
  canonicalClosureSha256: string;
  files: SchemaFileLock[];
}
interface Doc {
  id: string;
  file: string;
  relativePath: string;
  value: unknown;
}

function hash(value: string | Uint8Array): string {
  return createHash('sha256').update(value).digest('hex');
}
function canonical(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (value !== null && typeof value === 'object') {
    const object = value as Record<string, unknown>;
    return (
      '{' +
      Object.keys(object)
        .sort()
        .map((key) => JSON.stringify(key) + ':' + canonical(object[key]))
        .join(',') +
      '}'
    );
  }
  return JSON.stringify(value);
}
function filesUnder(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const file = join(directory, entry.name);
    if (entry.isDirectory()) return filesUnder(file);
    return entry.isFile() && entry.name.toLowerCase().endsWith('.json') ? [file] : [];
  });
}
function rel(root: string, file: string): string {
  return relative(root, file).split(sep).join('/');
}
function catalog(root: string, kind: string): Map<string, Doc> {
  const result = new Map<string, Doc>();
  for (const file of filesUnder(root)) {
    let value: unknown;
    try {
      value = JSON.parse(readFileSync(file, 'utf8'));
    } catch (error) {
      if (kind === 'local') throw new Error('Invalid local JSON: ' + file + ': ' + String(error));
      continue;
    }
    if (!value || typeof value !== 'object' || Array.isArray(value)) continue;
    const id = (value as Record<string, unknown>).$id;
    if (typeof id !== 'string' || !id.startsWith(EBU)) continue;
    if (kind === 'upstream') {
      const uriPath = id.slice(EBU.length);
      if (rel(root, file) !== uriPath) {
        throw new Error('Upstream schema path does not match its EBU $id URI: ' + id);
      }
    }
    if (result.has(id)) throw new Error('Duplicate schema $id: ' + id);
    result.set(id, { id, file, relativePath: rel(root, file), value });
  }
  return result;
}
function targetFor(ref: string, from: string): { id: string; fragment: string } | null {
  if (ref === JSON_SCHEMA_META) return null;
  let url: URL;
  try {
    url = new URL(ref, from);
  } catch {
    throw new Error('Unrecognized JSON Schema $ref "' + ref + '" from ' + from);
  }
  const id = url.origin + url.pathname;
  if (!id.startsWith(EBU)) {
    throw new Error('Unrecognized external JSON Schema $ref "' + ref + '" from ' + from);
  }
  return { id, fragment: decodeURIComponent(url.hash.slice(1)) };
}
function fragmentTarget(root: unknown, fragment: string): unknown {
  if (!fragment) return root;
  if (!fragment.startsWith('/')) {
    let found: unknown;
    const visit = (value: unknown): void => {
      if (Array.isArray(value)) value.forEach(visit);
      else if (value && typeof value === 'object') {
        const object = value as Record<string, unknown>;
        if (object.$anchor === fragment || object.$dynamicAnchor === fragment) found = value;
        Object.values(object).forEach(visit);
      }
    };
    visit(root);
    return found;
  }
  let value = root;
  for (const raw of fragment.slice(1).split('/')) {
    const key = raw.replace(/~1/g, '/').replace(/~0/g, '~');
    if (Array.isArray(value)) {
      if (!/^(0|[1-9][0-9]*)$/.test(key)) return undefined;
      value = value[Number(key)];
    } else if (value && typeof value === 'object') value = (value as Record<string, unknown>)[key];
    else return undefined;
  }
  return value;
}
function refs(value: unknown): string[] {
  const result: string[] = [];
  const visit = (item: unknown): void => {
    if (Array.isArray(item)) item.forEach(visit);
    else if (item && typeof item === 'object') {
      const object = item as Record<string, unknown>;
      if (typeof object.$ref === 'string') result.push(object.$ref);
      Object.values(object).forEach(visit);
    }
  };
  visit(value);
  return result;
}
function closure(index: Map<string, Doc>, rootId: string, kind: string) {
  const visited = new Set<string>(),
    references = new Set<string>(),
    documents: Doc[] = [];
  const visit = (id: string): void => {
    if (visited.has(id)) return;
    const doc = index.get(id);
    if (!doc) throw new Error('Missing ' + kind + ' schema for EBU URI: ' + id);
    visited.add(id);
    documents.push(doc);
    for (const raw of refs(doc.value)) {
      const target = targetFor(raw, id);
      if (!target) continue;
      const targetDoc = index.get(target.id);
      if (!targetDoc)
        throw new Error('Missing ' + kind + ' schema for $ref: ' + raw + ' from ' + id);
      if (target.fragment && fragmentTarget(targetDoc.value, target.fragment) === undefined) {
        throw new Error('Unresolved JSON Schema fragment in $ref: ' + raw + ' from ' + id);
      }
      references.add(target.id);
      visit(target.id);
    }
  };
  visit(rootId);
  documents.sort((a, b) => a.relativePath.localeCompare(b.relativePath));
  return { documents, refs: [...references].sort() };
}
function closureHash(docs: Doc[], localPathById?: Map<string, string>): string {
  const sorted = [...docs].sort((a, b) =>
    (localPathById?.get(a.id) ?? a.relativePath).localeCompare(
      localPathById?.get(b.id) ?? b.relativePath,
    ),
  );
  return hash(
    sorted
      .map(
        (doc) =>
          (localPathById?.get(doc.id) ?? doc.relativePath) + '\0' + canonical(doc.value) + '\n',
      )
      .join(''),
  );
}
function inspectPin(checkout: string, expected: string): string {
  let head: string, status: string;
  try {
    head = execFileSync('git', ['-C', checkout, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
    status = execFileSync(
      'git',
      ['-C', checkout, 'status', '--porcelain', '--untracked-files=all'],
      { encoding: 'utf8' },
    ).trim();
  } catch (error) {
    throw new Error('Cannot inspect upstream Git checkout ' + checkout + ': ' + String(error));
  }
  if (head.toLowerCase() !== expected.toLowerCase()) {
    throw new Error('Upstream commit mismatch: expected ' + expected + ', found ' + head);
  }
  if (status) throw new Error('Pinned upstream checkout is dirty:\n' + status);
  return head;
}

/** Offline compare. A supplied commit pin also requires a clean checkout (untracked files included). */
export function compareSchemaClosure(options: CompareSchemaOptions): SchemaComparison {
  const localRoot = resolve(options.localSchemasPath);
  const checkout = resolve(options.upstreamCheckout);
  const upstreamRoot = join(checkout, 'v1', 'specification', 'json-schemas');
  const sourceCommit = options.expectedUpstreamCommit
    ? inspectPin(checkout, options.expectedUpstreamCommit)
    : execFileSync('git', ['-C', checkout, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  const localIndex = catalog(localRoot, 'local');
  const upstreamIndex = catalog(upstreamRoot, 'upstream');
  const rootFile = resolve(localRoot, options.rootSchemaFile ?? 'graphics-schema.json');
  const rootDoc = [...localIndex.values()].find((doc) => resolve(doc.file) === rootFile);
  if (!rootDoc) throw new Error('Root schema is missing or has no EBU $id: ' + rootFile);
  const local = closure(localIndex, rootDoc.id, 'local');
  const upstream = closure(upstreamIndex, rootDoc.id, 'upstream');
  const upstreamById = new Map(upstream.documents.map((doc) => [doc.id, doc]));
  const localPaths = new Map(local.documents.map((doc) => [doc.id, doc.relativePath]));
  const compared: ComparedSchemaFile[] = local.documents.map((left) => {
    const right = upstreamById.get(left.id);
    if (!right) throw new Error('Upstream closure missing schema $id: ' + left.id);
    const lb = readFileSync(left.file),
      rb = readFileSync(right.file);
    const lc = canonical(left.value),
      rc = canonical(right.value);
    return {
      id: left.id,
      localPath: left.relativePath,
      canonicalSha256: hash(lc),
      rawSha256: hash(lb),
      upstreamPath: 'v1/specification/json-schemas/' + right.relativePath,
      upstreamCanonicalSha256: hash(rc),
      upstreamRawSha256: hash(rb),
      byteEqual: lb.equals(rb),
      semanticEqual: lc === rc,
    };
  });
  return {
    standard: 'EBU OGraf Graphics v1',
    sourceRepo: 'https://github.com/ebu/ograf.git',
    sourceCommit,
    rootSchemaId: rootDoc.id,
    localRootPath: rel(localRoot, rootFile),
    files: compared,
    closureRefs: local.refs,
    unresolvedRefs: [],
    canonicalClosureSha256: closureHash(local.documents),
    upstreamCanonicalClosureSha256: closureHash(upstream.documents, localPaths),
    allSemanticEqual: compared.every((file) => file.semanticEqual),
    allByteEqual: compared.every((file) => file.byteEqual),
  };
}

export function createSchemaProvenanceLock(
  comparison: SchemaComparison,
  accessedOn: string,
): SchemaProvenanceLock {
  if (
    !comparison.allSemanticEqual ||
    comparison.canonicalClosureSha256 !== comparison.upstreamCanonicalClosureSha256
  )
    throw new Error('Cannot record upstream equivalence for mismatched schema definitions.');
  if (!/^[a-f0-9]{40}$/i.test(comparison.sourceCommit) || !/^\d{4}-\d{2}-\d{2}$/.test(accessedOn))
    throw new Error('Provenance requires a full source commit and ISO access date.');
  return {
    standard: comparison.standard,
    sourceRepo: comparison.sourceRepo,
    sourceCommit: comparison.sourceCommit,
    accessedOn,
    rootSchemaId: comparison.rootSchemaId,
    canonicalClosureSha256: comparison.canonicalClosureSha256,
    files: comparison.files.map(({ id, localPath, canonicalSha256, rawSha256 }) => ({
      id,
      localPath,
      canonicalSha256,
      rawSha256,
    })),
  };
}

/** Verifies local files against a committed lock without network or an upstream checkout. */
export function verifyOfflineSchemaLock(
  localSchemasPath: string,
  lock: SchemaProvenanceLock,
  rootSchemaFile = 'graphics-schema.json',
  audit?: SchemaComparison & { accessedOn: string },
): OfflineLockResult {
  const root = resolve(localSchemasPath),
    index = catalog(root, 'local');
  const rootFile = resolve(root, rootSchemaFile);
  const rootDoc = [...index.values()].find((doc) => resolve(doc.file) === rootFile);
  if (!rootDoc) throw new Error('Root schema is missing or has no EBU $id: ' + rootFile);
  const found = closure(index, rootDoc.id, 'local');
  const files: SchemaFileLock[] = found.documents.map((doc) => ({
    id: doc.id,
    localPath: doc.relativePath,
    canonicalSha256: hash(canonical(doc.value)),
    rawSha256: hash(readFileSync(doc.file)),
  }));
  const errors: string[] = [],
    expected = new Map(lock.files.map((file) => [file.id, file]));
  if (
    lock.standard !== 'EBU OGraf Graphics v1' ||
    lock.sourceRepo !== 'https://github.com/ebu/ograf.git'
  )
    errors.push('Unrecognized standard/source repository metadata.');
  if (!/^[a-f0-9]{40}$/i.test(lock.sourceCommit))
    errors.push('Invalid full upstream commit metadata.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(lock.accessedOn) || Number.isNaN(Date.parse(lock.accessedOn)))
    errors.push('Invalid ISO access date metadata.');
  if (audit) {
    for (const key of [
      'standard',
      'sourceRepo',
      'sourceCommit',
      'accessedOn',
      'rootSchemaId',
      'canonicalClosureSha256',
    ] as const)
      if (lock[key] !== audit[key])
        errors.push('Provenance metadata differs from recorded comparison: ' + key);
    if (
      !audit.allSemanticEqual ||
      audit.canonicalClosureSha256 !== audit.upstreamCanonicalClosureSha256
    )
      errors.push('Recorded comparison does not establish upstream schema equality.');
    for (const locked of lock.files) {
      const compared = audit.files.find((file) => file.id === locked.id);
      if (
        !compared ||
        !compared.semanticEqual ||
        compared.localPath !== locked.localPath ||
        compared.canonicalSha256 !== locked.canonicalSha256 ||
        compared.rawSha256 !== locked.rawSha256
      )
        errors.push('Locked schema differs from recorded comparison: ' + locked.id);
    }
  }
  if (lock.rootSchemaId !== rootDoc.id) errors.push('Root schema $id differs from lock.');
  for (const file of files) {
    const locked = expected.get(file.id);
    if (!locked) errors.push('Schema is missing from lock: ' + file.id);
    else {
      if (locked.localPath !== file.localPath)
        errors.push('Local schema path differs from lock: ' + file.id);
      if (locked.canonicalSha256 !== file.canonicalSha256)
        errors.push('Canonical schema hash differs from lock: ' + file.id);
      if (locked.rawSha256 !== file.rawSha256)
        errors.push('Raw schema hash differs from lock: ' + file.id);
    }
  }
  for (const locked of lock.files) {
    if (!files.some((file) => file.id === locked.id))
      errors.push('Locked schema is no longer referenced: ' + locked.id);
  }
  const canonicalClosureSha256 = closureHash(found.documents);
  if (canonicalClosureSha256 !== lock.canonicalClosureSha256)
    errors.push('Canonical closure hash differs from lock.');
  return { valid: errors.length === 0, errors, canonicalClosureSha256, files };
}
