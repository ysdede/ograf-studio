import type {
  PlayActionParams,
  ScheduledAction,
  StopActionParams,
} from '@ograf-editor/ograf-types';
import { resolvePlayTarget } from './lifecycle';

export interface Scene3dCue {
  playAtMs: number | null;
  stopAtMs: number | null;
}

interface SceneTimeline {
  stepKeyframeIds: string[];
  startKeyframeId: string;
  endKeyframeId: string;
}

export function stopScene3d(cue: Scene3dCue | undefined, time: number, skip: boolean): Scene3dCue {
  const playAtMs = skip ? null : (cue?.playAtMs ?? null);
  return { playAtMs, stopAtMs: playAtMs === null ? null : (cue?.stopAtMs ?? time) };
}

export function replayScene3dCue(
  timeline: SceneTimeline,
  schedule: readonly ScheduledAction[],
  time: number,
): Scene3dCue {
  let cue: Scene3dCue = { playAtMs: null, stopAtMs: null };
  let step: number | undefined;
  for (const { timestamp, action } of schedule) {
    if (timestamp > time) break;
    if (action.type === 'playAction') {
      const params = (action.params ?? {}) as PlayActionParams;
      const target = resolvePlayTarget(
        timeline.stepKeyframeIds,
        timeline.startKeyframeId,
        timeline.endKeyframeId,
        step,
        params,
      );
      if (target.keyframeId === timeline.startKeyframeId) {
        cue = stopScene3d(cue, timestamp, true);
      } else if (step !== undefined && target.keyframeId === timeline.endKeyframeId) {
        cue = stopScene3d(cue, timestamp, Boolean(params.skipAnimation));
      } else if (step === undefined && target.currentStep !== undefined) {
        cue = { playAtMs: params.skipAnimation ? timestamp - 1e9 : timestamp, stopAtMs: null };
      }
      step = target.currentStep;
    } else if (action.type === 'stopAction') {
      if (step !== undefined) {
        cue = stopScene3d(
          cue,
          timestamp,
          Boolean((action.params as StopActionParams | undefined)?.skipAnimation),
        );
      }
      step = undefined;
    }
  }
  return cue;
}
