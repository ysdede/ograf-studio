let frameWork = false;

/**
 * Whether the running code draws a frame of playback: it repeats with every frame and no caller waits for it. A load,
 * a seek or a data update is not frame work, also while playback runs.
 */
export const isFrameWork = (): boolean => frameWork;

/** Runs `work` as a frame of playback or not. Work that is queued keeps the answer it had when it was asked for. */
export function runWork<T>(perFrame: boolean, work: () => T): T {
  const outer = frameWork;
  frameWork = perFrame;
  try {
    return work();
  } finally {
    frameWork = outer;
  }
}
