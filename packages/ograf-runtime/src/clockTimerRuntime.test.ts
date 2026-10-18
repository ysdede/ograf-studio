import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createTextElement,
  normalizeClockTimerSettings,
  type ClockTimerSettings,
  type TextElement,
} from '@ograf-editor/scene-model';
import {
  clockTimerTextAnimationAtTime,
  createClockTimerRuntime,
  type ClockTimerEvent,
} from './clockTimerRuntime';

function clock(settings: Partial<ClockTimerSettings> = {}): TextElement {
  const element = createTextElement();
  element.clock = normalizeClockTimerSettings({
    mode: 'count-up',
    format: 'mm:ss',
    ...settings,
  });
  element.textAnimation = {
    ...element.textAnimation,
    type: 'roll-up',
    durationFrames: 10,
    replayOnUpdate: true,
  };
  return element;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('rolling clock text transitions', () => {
  it('derives the preceding second from time rather than the previous sample', () => {
    const element = clock({ initialValueMs: 59000 });
    const after = clockTimerTextAnimationAtTime(element, 1250, 25);
    expect(after.previous?.content).toBe('00:59');
    expect(after.frame).toBeCloseTo(6.25, 1);
    expect(clockTimerTextAnimationAtTime(element, 2250, 25).previous?.content).toBe('01:00');
    expect(clockTimerTextAnimationAtTime(element, 1250, 25)).toEqual(after);
    expect(clockTimerTextAnimationAtTime(element, 0, 25)).toEqual({ frame: 10, previous: null });
  });

  it('rolls a countdown from its preceding displayed value through zero', () => {
    const element = clock({ mode: 'count-down', initialValueMs: 1000 });
    element.textAnimation = { ...element.textAnimation, type: 'roll-down' };
    expect(clockTimerTextAnimationAtTime(element, 1100, 25).previous?.content).toBe('00:01');
    expect(clockTimerTextAnimationAtTime(element, 1100, 25).frame).toBeCloseTo(2.5, 1);
    expect(clockTimerTextAnimationAtTime(element, 1600, 25)).toEqual({ frame: 10, previous: null });
  });

  it('keeps the prior manual value across identical events and backward seeks', () => {
    const element = clock({ source: 'manual', manualValue: 59000 });
    const events: ClockTimerEvent[] = [
      { timestamp: 1000, command: 'set-value', value: 60000 },
      { timestamp: 1100, command: 'set-value', value: 60000 },
      { timestamp: 2000, command: 'set-value', value: 120000 },
    ];
    const first = clockTimerTextAnimationAtTime(element, 1250, 25, events);
    expect(first).toMatchObject({ frame: 6.25, previous: { content: '00:59' } });
    expect(clockTimerTextAnimationAtTime(element, 2250, 25, events)).toMatchObject({
      frame: 6.25,
      previous: { content: '01:00' },
    });
    expect(clockTimerTextAnimationAtTime(element, 1250, 25, events)).toEqual(first);
    expect(clockTimerTextAnimationAtTime(element, 500, 25, events)).toEqual({
      frame: 10,
      previous: null,
    });
  });

  it('passes realtime displayed values into rolling manual updates without restarting repeats', () => {
    let now = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    const element = clock({ source: 'manual', manualValue: 59000 });
    const frames: Array<{ content: string; frame: number; previous: string | null }> = [];
    const runtime = createClockTimerRuntime({
      element,
      frameRate: 25,
      render: () => {},
      animate: (resolved, frame, previous) =>
        frames.push({ content: resolved.content, frame, previous: previous?.content ?? null }),
    });
    runtime.startRealtime();
    expect(frames.at(-1)).toEqual({ content: '00:59', frame: 10, previous: null });
    now = 1000;
    const updated = clock({ source: 'manual', manualValue: 60000 });
    runtime.configure(updated);
    expect(frames.at(-1)).toEqual({ content: '01:00', frame: 0, previous: '00:59' });
    now = 1200;
    runtime.configure(updated);
    expect(frames.at(-1)).toEqual({ content: '01:00', frame: 5, previous: '00:59' });
    runtime.dispose();
  });

  it('replaces the predecessor even when deterministic samples share a target and frame', () => {
    const frames: Array<{ content: string; previous: string | null }> = [];
    const runtime = createClockTimerRuntime({
      element: clock({ source: 'manual', manualValue: 10000 }),
      frameRate: 25,
      render: () => {},
      animate: (resolved, _frame, previous) =>
        frames.push({ content: resolved.content, previous: previous?.content ?? null }),
    });
    runtime.renderAtTime(1250, [{ timestamp: 1000, command: 'set-value', value: 30000 }]);
    expect(frames.at(-1)).toEqual({ content: '00:30', previous: '00:10' });
    runtime.renderAtTime(1250, [
      { timestamp: 500, command: 'set-value', value: 20000 },
      { timestamp: 1000, command: 'set-value', value: 30000 },
    ]);
    expect(frames.at(-1)).toEqual({ content: '00:30', previous: '00:20' });
    runtime.renderAtTime(500);
    expect(frames.at(-1)).toEqual({ content: '00:10', previous: null });
    runtime.dispose();
  });
});
