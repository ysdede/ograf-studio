/**
 * Pure aggregation of the inner runtime-round-trip gates into the native probe's outer
 * qualification gate. Kept separate from the probe CLI so negative regressions can import it
 * without executing the top-level probe.
 *
 * Consumer contract: any applicable inner runtime case that failed must fail the outer
 * qualification (PROBE_FAIL/nonzero). Ordinary review-required observations stay review-required,
 * and genuinely unexecuted gates stay not-tested; neither is silently promoted to a pass.
 */
export type RuntimeOuterStatus = 'fail' | 'review-required' | 'not-tested';
export type RuntimeCaseStatus = 'fail' | 'review-required' | 'not-tested' | 'pass' | 'not-declared';

export interface RuntimeGateCase {
  name: string;
  innerStatus: string;
  status: RuntimeCaseStatus;
  applicable: boolean;
  kind: 'gate' | 'declared-runtime-case';
}

export interface RuntimeEvidence {
  status: RuntimeOuterStatus;
  cases: RuntimeGateCase[];
  failed: string[];
  notTested: string[];
  reviewRequired: string[];
  advisory: Array<{ name: string; status: string }>;
  gates: Record<string, string | undefined>;
}

const RUNTIME_CASE_GATES = [
  'declaredRuntimeCases',
  'packageRuntime',
  'realtime',
  'nonRealtime',
  'editorImport',
] as const;
const TRANSPARENCY_GATE = 'wholeOutputTransparency';
const ADVISORY_GATES = [
  'liveEditorAdoption',
  'visual',
  'rasterParity',
  'productionApproval',
] as const;
const NOT_EXECUTED = /^(not-tested|not-run|not-declared|not-asserted|not-granted)/;

function classifyCase(
  innerStatus: string | undefined,
  inThisRun: boolean,
): { status: RuntimeCaseStatus; applicable: boolean } {
  if (innerStatus === undefined) return { status: 'not-tested', applicable: inThisRun };
  if (innerStatus === 'fail') return { status: 'fail', applicable: true };
  if (innerStatus === 'pass') return { status: 'pass', applicable: true };
  // No runtime cases were declared for the package: optional, so it neither passes nor blocks.
  if (innerStatus === 'not-declared') return { status: 'not-declared', applicable: false };
  if (NOT_EXECUTED.test(innerStatus)) return { status: 'not-tested', applicable: inThisRun };
  return { status: 'review-required', applicable: true };
}

export function aggregateRuntimeGates(
  gates: Record<string, string | undefined>,
  options: {
    transparencyRequested?: boolean;
    declaredRuntimeCases?: ReadonlyArray<{ name: string; status: string }>;
  } = {},
): RuntimeEvidence {
  const caseNames: string[] = [
    ...RUNTIME_CASE_GATES,
    ...(options.transparencyRequested ? [TRANSPARENCY_GATE] : []),
  ];
  const gateCases: RuntimeGateCase[] = caseNames.map((name) => {
    const innerStatus = gates[name];
    const classified = classifyCase(innerStatus, name !== 'declaredRuntimeCases');
    return {
      name,
      innerStatus: innerStatus ?? 'not-run',
      kind: 'gate',
      ...classified,
    };
  });
  // Each declared design runtime case is surfaced by its own name so acceptance binds the exact
  // declared case, not just the aggregate declaredRuntimeCases gate.
  const declaredCases: RuntimeGateCase[] = (options.declaredRuntimeCases ?? []).map((entry) => ({
    name: entry.name,
    innerStatus: entry.status,
    kind: 'declared-runtime-case',
    ...classifyCase(entry.status, true),
  }));
  const cases = [...gateCases, ...declaredCases];
  const namesWithStatus = (status: RuntimeCaseStatus) =>
    cases.filter((entry) => entry.status === status).map((entry) => entry.name);
  const failed = namesWithStatus('fail');
  const reviewRequired = namesWithStatus('review-required');
  const notTested = namesWithStatus('not-tested');
  return {
    status: failed.length ? 'fail' : reviewRequired.length ? 'review-required' : 'not-tested',
    cases,
    failed,
    notTested,
    reviewRequired,
    advisory: ADVISORY_GATES.map((name) => ({ name, status: gates[name] ?? 'not-tested' })),
    gates,
  };
}

/**
 * Native-probe outer gate. `fail` drives report.status PROBE_FAIL and a nonzero exit code;
 * `methods-executed-roundtrip-review-required` is the ordinary partial path.
 */
export function outerRuntimeGate(
  evidence: Pick<RuntimeEvidence, 'status'>,
): 'fail' | 'not-tested' | 'methods-executed-roundtrip-review-required' {
  if (evidence.status === 'fail') return 'fail';
  if (evidence.status === 'not-tested') return 'not-tested';
  return 'methods-executed-roundtrip-review-required';
}
