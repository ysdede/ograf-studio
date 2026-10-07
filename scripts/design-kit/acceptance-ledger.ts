import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { z } from 'zod';

export const GATE_KEYS = ['numericModel', 'dataSchema', 'browserFonts', 'runtime', 'visual', 'certificationArtifacts'] as const;
const hash = z.string().regex(/^[a-f0-9]{64}$/);
const text = z.string().trim().min(1);
const evidence = z.object({ path: text, sha256: hash, kind: text, frame: z.number().int().nonnegative().optional(), payloadCase: text.optional(), renderer: text.optional() }).strict();
const gate = z.object({ status: z.enum(['pending', 'pass', 'fail', 'blocked', 'not-applicable']), reason: text.optional(), evidence: z.array(evidence) }).strict();
export const acceptanceLedgerSchema = z.object({
  schemaVersion: z.literal(1),
  designPackage: z.object({ path: text, sha256: hash, sourceDigest: hash, studioVersion: text }).strict(),
  references: z.array(evidence.extend({ id: text })),
  authorityDecisions: z.array(z.object({ feature: text, sourceIds: z.array(text), selectedSourceId: text.optional(), authoredChoice: text.optional(), rationale: text, differences: z.array(text) }).strict()),
  artifacts: z.array(evidence.extend({ role: z.enum(['editable-master', 'playout-export', 'supporting']), profile: text, sourceDigest: hash, historicalCompatibility: text.optional() })),
  gates: z.object(Object.fromEntries(GATE_KEYS.map(key => [key, gate])) as Record<typeof GATE_KEYS[number], typeof gate>).strict(),
}).strict().superRefine((value, ctx) => {
  if (new Set(value.authorityDecisions.map(decision => decision.feature)).size !== value.authorityDecisions.length) ctx.addIssue({ code: 'custom', path: ['authorityDecisions'], message: 'Resolve one authority decision per feature.' });
  const ids = value.references.map(reference => reference.id);
  if (new Set(ids).size !== ids.length) ctx.addIssue({ code: 'custom', path: ['references'], message: 'Reference IDs must be unique.' });
  value.authorityDecisions.forEach((decision, index) => {
    if (Boolean(decision.selectedSourceId) === Boolean(decision.authoredChoice)) ctx.addIssue({ code: 'custom', path: ['authorityDecisions', index], message: 'Choose exactly one selected source or explicit authored choice.' });
    if (decision.sourceIds.some(id => !ids.includes(id)) || (decision.selectedSourceId && !decision.sourceIds.includes(decision.selectedSourceId))) ctx.addIssue({ code: 'custom', path: ['authorityDecisions', index], message: 'Authority must resolve declared reference IDs.' });
  });
});
export type AcceptanceLedger = z.infer<typeof acceptanceLedgerSchema>;
export function sha256(bytes: Uint8Array): string { return createHash('sha256').update(bytes).digest('hex'); }

async function verifiedFile(root: string, item: { path: string; sha256: string }) {
  if (path.isAbsolute(item.path) || /^[a-z]:/i.test(item.path) || item.path.split(/[\\/]/).includes('..')) throw new Error(`Evidence path must be repository-relative: ${item.path}`);
  const requested = path.resolve(root, item.path);
  const real = await fs.realpath(requested);
  const relative = path.relative(root, real);
  if (relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)) throw new Error(`Evidence escapes repository: ${item.path}`);
  if (!(await fs.stat(real)).isFile()) throw new Error(`Evidence must be a regular file: ${item.path}`);
  const bytes = await fs.readFile(real);
  if (sha256(bytes) !== item.sha256) throw new Error(`Evidence SHA256 mismatch: ${item.path}`);
  return bytes;
}

/** Integrity is checked separately from authoring readiness; no pixel or editorial approval is inferred. */
export async function checkAcceptanceLedger(options: { repoRoot: string; ledger: unknown; sourceDigest: string; studioVersion: string; requireAccepted?: boolean; inputPath?: string }) {
  const ledger = acceptanceLedgerSchema.parse(options.ledger);
  const root = await fs.realpath(options.repoRoot);
  if (ledger.designPackage.sourceDigest !== options.sourceDigest || ledger.designPackage.studioVersion !== options.studioVersion) throw new Error('Ledger source identity is stale.');
  if (options.inputPath && path.resolve(root, ledger.designPackage.path) !== path.resolve(options.inputPath)) throw new Error('Ledger identifies a different design input.');
  for (const artifact of ledger.artifacts) {
    if (artifact.sourceDigest !== ledger.designPackage.sourceDigest && !artifact.historicalCompatibility) throw new Error('Historical artifact requires explicit reviewed source compatibility.');
    if (artifact.role === 'editable-master' && !artifact.path.endsWith('.ogs')) throw new Error('Editable master must be an .ogs artifact.');
    if (artifact.role === 'playout-export' && !artifact.path.endsWith('.ograf.zip')) throw new Error('Playout export must be an .ograf.zip artifact.');
  }
  const raw = JSON.parse((await verifiedFile(root, ledger.designPackage)).toString('utf8'));
  if (raw.target?.sourceDigest !== ledger.designPackage.sourceDigest || raw.target?.studioVersion !== ledger.designPackage.studioVersion) throw new Error('Design and ledger target identities differ.');
  for (const item of [...ledger.references, ...ledger.artifacts, ...GATE_KEYS.flatMap(key => ledger.gates[key].evidence)]) await verifiedFile(root, item);
  if (options.requireAccepted) {
    if (raw.delivery?.profile && ledger.artifacts.some(artifact => artifact.role !== 'supporting' && artifact.profile !== raw.delivery.profile)) throw new Error('Artifact profile differs from design delivery profile.');
    if (!ledger.references.length || !ledger.authorityDecisions.length) throw new Error('Acceptance requires references and explicit authority decisions.');
    for (const key of GATE_KEYS) {
      const value = ledger.gates[key];
      if (value.status !== 'pass') throw new Error(`Acceptance gate remains ${value.status}: ${key}`);
      if (!value.evidence.length) throw new Error(`Acceptance gate requires evidence and justified exclusions: ${key}`);
    }
    for (const role of ['editable-master', 'playout-export']) if (!ledger.artifacts.some(item => item.role === role)) throw new Error(`Missing delivery artifact: ${role}`);
  }
  return { status: options.requireAccepted ? 'DECLARED_ACCEPTANCE_INTEGRITY_VERIFIED' : 'EVIDENCE_INTEGRITY_VERIFIED', scope: 'File identity and declared review records; does not independently certify renderer behavior or visual quality.', ledger };
}

export function pendingAcceptanceLedger(designPath: string, designBytes: Uint8Array, target: { sourceDigest: string; studioVersion: string }): AcceptanceLedger {
  return acceptanceLedgerSchema.parse({ schemaVersion: 1, designPackage: { path: designPath, sha256: sha256(designBytes), sourceDigest: target.sourceDigest, studioVersion: target.studioVersion }, references: [], authorityDecisions: [], artifacts: [], gates: Object.fromEntries(GATE_KEYS.map(key => [key, { status: 'pending', evidence: [] }])) });
}

export async function readAcceptanceLedger(repoRoot: string, relativePath: string): Promise<unknown> {
  if (path.isAbsolute(relativePath) || /^[a-z]:/i.test(relativePath) || relativePath.split(/[\\/]/).includes('..')) throw new Error('Ledger path must be repository-relative.');
  const root = await fs.realpath(repoRoot);
  const real = await fs.realpath(path.resolve(root, relativePath));
  const relative = path.relative(root, real);
  if (relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative) || !(await fs.stat(real)).isFile()) throw new Error('Ledger must be a regular file inside the repository.');
  return JSON.parse(await fs.readFile(real, 'utf8'));
}
