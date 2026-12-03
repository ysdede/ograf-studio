import { describe, expect, it } from 'vitest';
import { replayScene3dCue, stopScene3d } from './scene3dPlayback';

describe('scheduled 3D lifecycle', () => {
  const timeline = { stepKeyframeIds: ['hold'], startKeyframeId: 'start', endKeyframeId: 'end' };
  const play = { timestamp: 100, action: { type: 'playAction' as const, params: { goto: 0 } } };
  it('takes out on Next from the final step just like Stop', () => {
    const next = { timestamp: 1400, action: { type: 'playAction' as const, params: { delta: 1 } } };
    const stop = { timestamp: 1400, action: { type: 'stopAction' as const, params: {} } };
    expect(replayScene3dCue(timeline, [play, next], 1100)).toEqual({
      playAtMs: 100,
      stopAtMs: null,
    });
    expect(replayScene3dCue(timeline, [play, next], 2500)).toEqual({
      playAtMs: 100,
      stopAtMs: 1400,
    });
    expect(replayScene3dCue(timeline, [play, next], 2500)).toEqual(
      replayScene3dCue(timeline, [play, stop], 2500),
    );
  });
  it('keeps the original take-out clock when Stop is repeated after interruption', () => {
    const interrupted = stopScene3d({ playAtMs: 100, stopAtMs: null }, 250, false);
    expect(interrupted.stopAtMs).toBe(250);
    expect(stopScene3d(interrupted, 600, false)).toEqual(interrupted);
    expect(stopScene3d(interrupted, 600, true)).toEqual({ playAtMs: null, stopAtMs: null });
  });
});
