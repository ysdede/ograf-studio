export const REALTIME_STYLE_OBSERVATION_CAP = 512;

export function assertObserverMapping(
  expectedLayerIds: readonly unknown[],
  observedLayerIds: readonly unknown[],
): void {
  if (expectedLayerIds.length === 0 || expectedLayerIds.length !== observedLayerIds.length)
    throw new Error(
      'Style-observer host mapping is empty or has a different length than the descriptor.',
    );
  const expected = expectedLayerIds.map(String);
  const observed = observedLayerIds.map(String);
  if (new Set(expected).size !== expected.length || new Set(observed).size !== observed.length)
    throw new Error('Style-observer layer mapping contains duplicate IDs.');
  if (expected.some((id, index) => id !== observed[index]))
    throw new Error('Style-observer host mapping does not match descriptor order.');
}

export interface ObserverResult {
  cap: number;
  count: number;
  droppedObservations: number;
  droppedEvents: number;
  observations: unknown[];
  events: unknown[];
  [key: string]: unknown;
}

export function assertObserverPhaseEvents(events: readonly unknown[]): void {
  if (events.length > 32) throw new Error('Style-observer result exceeded its action-event cap.');
  let previousTime = Number.NEGATIVE_INFINITY;
  for (const event of events) {
    if (!event || typeof event !== 'object')
      throw new Error('Style-observer phase event must be an object.');
    const candidate = event as Record<string, unknown>;
    if (typeof candidate.phase !== 'string' || candidate.phase.length === 0)
      throw new Error('Style-observer phase event is missing its phase label.');
    if (
      typeof candidate.browserPerformanceMs !== 'number' ||
      !Number.isFinite(candidate.browserPerformanceMs) ||
      candidate.browserPerformanceMs < previousTime
    )
      throw new Error('Style-observer phase event times must be finite and monotonic.');
    previousTime = candidate.browserPerformanceMs;
  }
}

export function assertObserverObservations(observations: readonly unknown[]): void {
  let previousRafTimestamp = Number.NEGATIVE_INFINITY;
  let previousObservedAt = Number.NEGATIVE_INFINITY;
  for (const observation of observations) {
    if (!observation || typeof observation !== 'object')
      throw new Error('Style-observer observation must be an object.');
    const record = observation as Record<string, unknown>;
    if (typeof record.phase !== 'string' || record.phase.length === 0)
      throw new Error('Style-observer observation is missing its phase label.');
    if (
      typeof record.rafTimestampMs !== 'number' ||
      !Number.isFinite(record.rafTimestampMs) ||
      record.rafTimestampMs < previousRafTimestamp
    )
      throw new Error('Style-observer rAF callback timestamps must be finite and monotonic.');
    if (
      typeof record.browserPerformanceMs !== 'number' ||
      !Number.isFinite(record.browserPerformanceMs) ||
      record.browserPerformanceMs < previousObservedAt
    )
      throw new Error('Style-observer observation times must be finite and monotonic.');
    if (
      typeof record.finishedSamplingAtBrowserMs !== 'number' ||
      !Number.isFinite(record.finishedSamplingAtBrowserMs) ||
      record.finishedSamplingAtBrowserMs < record.browserPerformanceMs
    )
      throw new Error('Style-observer sampling finish must be finite and after its start.');
    previousRafTimestamp = record.rafTimestampMs;
    previousObservedAt = record.browserPerformanceMs;
  }
}

export interface NormalizedObserverResult {
  status: 'complete' | 'complete-truncated-at-cap';
  truncation: { observations: number; actionEvents: number; explicit: boolean };
}

export function normalizeObserverResult<T extends ObserverResult>(
  result: T,
): T & NormalizedObserverResult {
  if (result.cap !== REALTIME_STYLE_OBSERVATION_CAP)
    throw new Error(`Style-observer cap must be ${REALTIME_STYLE_OBSERVATION_CAP}.`);
  if (!Array.isArray(result.observations) || result.observations.length > result.cap)
    throw new Error('Style-observer result exceeded its declared observation cap.');
  assertObserverObservations(result.observations);
  if (!Array.isArray(result.events)) throw new Error('Style-observer phase events are missing.');
  assertObserverPhaseEvents(result.events);
  if (
    !Number.isInteger(result.droppedObservations) ||
    result.droppedObservations < 0 ||
    !Number.isInteger(result.droppedEvents) ||
    result.droppedEvents < 0
  )
    throw new Error('Style-observer dropped-count metadata is invalid.');
  if (result.count !== result.observations.length)
    throw new Error('Style-observer observation count does not match retained observations.');
  return {
    ...result,
    status:
      result.droppedObservations > 0 || result.droppedEvents > 0
        ? 'complete-truncated-at-cap'
        : 'complete',
    truncation: {
      observations: result.droppedObservations,
      actionEvents: result.droppedEvents,
      explicit: result.droppedObservations > 0 || result.droppedEvents > 0,
    },
  };
}
