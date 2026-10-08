import { describe, it, expect } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { readAcceptanceLedger, GATE_KEYS, acceptanceLedgerSchema, checkAcceptanceLedger, sha256 } from './acceptance-ledger';

describe('acceptance ledger integrity', () => {
  async function fixture() {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'ograf-ledger-'));
    const digest = 'a'.repeat(64);
    const design = Buffer.from(JSON.stringify({ target: { sourceDigest: digest, studioVersion: '0.22.0' }, delivery: { profile: 'realtime' } }));
    await fs.writeFile(path.join(root, 'design.json'), design);
    await fs.writeFile(path.join(root, 'review.md'), 'human selected-frame review');
    const evidence = { path: 'review.md', sha256: sha256(Buffer.from('human selected-frame review')), kind: 'review' };
    const ledger: any = { schemaVersion: 1, designPackage: { path: 'design.json', sha256: sha256(design), sourceDigest: digest, studioVersion: '0.22.0' }, references: [{ ...evidence, id: 'written' }], authorityDecisions: [{ feature: 'layout', sourceIds: ['written'], selectedSourceId: 'written', rationale: 'Written geometry is authoritative.', differences: [] }], artifacts: [], gates: Object.fromEntries(GATE_KEYS.map(key => [key, { status: 'pending', evidence: [] }])) };
    return { root, ledger, evidence, options: { repoRoot: root, sourceDigest: digest, studioVersion: '0.22.0' } };
  }
  it('checks pending authoring evidence without claiming acceptance', async () => {
    const f = await fixture();
    try {
      expect((await checkAcceptanceLedger({ ...f.options, ledger: f.ledger })).status).toBe('EVIDENCE_INTEGRITY_VERIFIED');
      await expect(checkAcceptanceLedger({ ...f.options, ledger: f.ledger, requireAccepted: true })).rejects.toThrow('pending');
    } finally { await fs.rm(f.root, { recursive: true }); }
  });
  it('rejects stale bytes, source identity and escaping paths', async () => {
    const f = await fixture();
    try {
      await expect(checkAcceptanceLedger({ ...f.options, sourceDigest: 'b'.repeat(64), ledger: f.ledger })).rejects.toThrow('stale');
      f.ledger.references[0].path = '../outside';
      await expect(checkAcceptanceLedger({ ...f.options, ledger: f.ledger })).rejects.toThrow('repository-relative');
      f.ledger.references[0].path = 'review.md';
      await fs.writeFile(path.join(f.root, 'review.md'), 'modified review');
      await expect(checkAcceptanceLedger({ ...f.options, ledger: f.ledger })).rejects.toThrow('SHA256');
    } finally { await fs.rm(f.root, { recursive: true }); }
  });
  it('confines ledger files and evidence through real paths and rejects stale design bytes', async () => {
    const f = await fixture();
    const outside = await fs.mkdtemp(path.join(os.tmpdir(), 'ograf-ledger-outside-'));
    try {
      await fs.writeFile(path.join(outside, 'foreign.json'), '{}');
      await fs.symlink(outside, path.join(f.root, 'linked'), process.platform === 'win32' ? 'junction' : 'dir');
      await expect(readAcceptanceLedger(f.root, 'linked/foreign.json')).rejects.toThrow('inside');
      f.ledger.references[0].path = 'linked/foreign.json';
      await expect(checkAcceptanceLedger({ ...f.options, ledger: f.ledger })).rejects.toThrow('escapes');
      f.ledger.references[0].path = '.';
      await expect(checkAcceptanceLedger({ ...f.options, ledger: f.ledger })).rejects.toThrow('regular file');
      f.ledger.references[0].path = 'review.md';
      await fs.writeFile(path.join(f.root, 'design.json'), '{}');
      await expect(checkAcceptanceLedger({ ...f.options, ledger: f.ledger })).rejects.toThrow('SHA256');
    } finally { await fs.rm(f.root, { recursive: true }); await fs.rm(outside, { recursive: true }); }
  });
  it('requires all gates, resolved authority and actual master/export files', async () => {
    const f = await fixture();
    try {
      delete f.ledger.gates.visual;
      expect(acceptanceLedgerSchema.safeParse(f.ledger).success).toBe(false);
      f.ledger.gates.visual = { status: 'pass', evidence: [f.evidence] };
      for (const key of GATE_KEYS) f.ledger.gates[key] = { status: 'pass', evidence: [f.evidence] };
      f.ledger.authorityDecisions[0].selectedSourceId = 'unknown';
      expect(acceptanceLedgerSchema.safeParse(f.ledger).success).toBe(false);
      f.ledger.authorityDecisions[0].selectedSourceId = 'written';
      await expect(checkAcceptanceLedger({ ...f.options, ledger: f.ledger, requireAccepted: true })).rejects.toThrow('editable-master');
      for (const [role, filename] of [['editable-master', 'master.ogs'], ['playout-export', 'playout.ograf.zip']]) {
        const bytes = Buffer.from('fixture-' + role);
        await fs.writeFile(path.join(f.root, filename!), bytes);
        f.ledger.artifacts.push({ path: filename, sha256: sha256(bytes), kind: 'test fixture, not native certification', role, profile: 'realtime', sourceDigest: f.options.sourceDigest });
      }
      expect((await checkAcceptanceLedger({ ...f.options, ledger: f.ledger, requireAccepted: true })).status).toBe('DECLARED_ACCEPTANCE_INTEGRITY_VERIFIED');
      f.ledger.artifacts[0].profile = 'dual';
      await expect(checkAcceptanceLedger({ ...f.options, ledger: f.ledger, requireAccepted: true })).rejects.toThrow('profile differs');
      f.ledger.artifacts[0].profile = 'realtime';
      f.ledger.gates.runtime.status = 'not-applicable';
      await expect(checkAcceptanceLedger({ ...f.options, ledger: f.ledger, requireAccepted: true })).rejects.toThrow('not-applicable');
    } finally { await fs.rm(f.root, { recursive: true }); }
  });
});
