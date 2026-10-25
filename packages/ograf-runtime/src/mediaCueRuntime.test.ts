import { afterEach, describe, expect, it, vi } from 'vitest';
import { createMediaCue, type MediaCue } from '@ograf-editor/scene-model';
import { MediaCueRuntime, mediaCueAutomaticStartMs } from './mediaCueRuntime';

const originalMediaElement = globalThis.HTMLMediaElement;
const originalVideoElement = globalThis.HTMLVideoElement;

afterEach(() => {
  Object.defineProperty(globalThis, 'HTMLMediaElement', {
    configurable: true,
    value: originalMediaElement,
  });
  Object.defineProperty(globalThis, 'HTMLVideoElement', {
    configurable: true,
    value: originalVideoElement,
  });
});

function audioFixture(patch: Partial<MediaCue> = {}) {
  class FakeMedia {
    src = '';
    preload = '';
    loop = false;
    muted = false;
    volume = 1;
    playbackRate = 1;
    currentTime = 0;
    duration = 32;
    readyState = 1;
    paused = true;
    dataset: Record<string, string> = {};
    style: Record<string, string> = {};
    play = vi.fn(async () => {
      this.paused = false;
    });
    pause = vi.fn(() => {
      this.paused = true;
    });
    removeAttribute = vi.fn();
    load = vi.fn();
    remove = vi.fn();
  }
  class FakeVideo extends FakeMedia {}
  Object.defineProperty(globalThis, 'HTMLMediaElement', { configurable: true, value: FakeMedia });
  Object.defineProperty(globalThis, 'HTMLVideoElement', { configurable: true, value: FakeVideo });
  const created: FakeMedia[] = [];
  const host = {
    dataset: {} as Record<string, string>,
    ownerDocument: { createElement: () => new FakeMedia() },
    appendChild: (media: FakeMedia) => created.push(media),
    remove: vi.fn(),
  };
  const cue = createMediaCue({
    id: 'music',
    sources: [
      { id: 'main', name: 'Original music', kind: 'clip', mediaType: 'audio', src: 'asset:music' },
    ],
    activeSourceId: 'main',
    trigger: { type: 'manual' },
    loop: true,
    volume: 0.4,
    retrigger: 'ignore',
    ...patch,
  });
  const runtime = new MediaCueRuntime(
    host as unknown as HTMLElement,
    {
      frameRate: 25,
      keyframes: [],
      mediaCues: [cue],
    } as never,
  );
  return { runtime, cue, created, host };
}

describe('bounded media cue audio transport', () => {
  it('keeps manual music dormant until explicitly started, then loops while the Step is parked', async () => {
    const { runtime, created } = audioFixture();
    runtime.renderAtTime(0);
    runtime.renderAtTime(90000, { includeAudio: false });
    runtime.resumeBlocked();
    expect(runtime.resume('music')).toBe(false);
    expect(created).toHaveLength(0);
    await runtime.take('music', 'main', 90000);
    const music = created[0]!;
    expect(music.loop).toBe(true);
    expect(music.play).toHaveBeenCalledOnce();
    music.currentTime = 7;
    runtime.renderAtTime(200000, { includeAudio: false });
    expect(music.currentTime).toBe(7);
    expect(music.play).toHaveBeenCalledOnce();
    expect(created).toHaveLength(1);
  });

  it('pauses without losing the playhead and shifts sampled time on explicit resume', async () => {
    const { runtime, created } = audioFixture();
    await runtime.take('music', 'main', 0);
    const music = created[0]!;
    runtime.renderAtTime(5500, { includeAudio: false });
    music.currentTime = 5.5;
    expect(runtime.pause('music')).toBe(true);
    runtime.renderAtTime(20500);
    runtime.resumeBlocked();
    expect(music.paused).toBe(true);
    expect(music.currentTime).toBe(5.5);
    expect(music.play).toHaveBeenCalledOnce();
    expect(runtime.resume('music')).toBe(true);
    await Promise.resolve();
    runtime.renderAtTime(20500);
    expect(music.paused).toBe(false);
    expect(music.currentTime).toBe(5.5);
    expect(created).toHaveLength(1);
  });

  it('stops an automatic cue without rearming it and explicitly restarts from zero', async () => {
    const { runtime, created } = audioFixture({ trigger: { type: 'timeline', startFrame: 0 } });
    runtime.renderAtTime(0);
    await Promise.resolve();
    const old = created[0]!;
    old.currentTime = 12;
    expect(runtime.stop('music')).toBe(true);
    runtime.renderAtTime(5000);
    runtime.resumeBlocked();
    expect(runtime.resume('music')).toBe(false);
    expect(created).toHaveLength(1);
    expect(old.pause).toHaveBeenCalled();
    expect(old.removeAttribute).toHaveBeenCalledWith('src');
    expect(old.remove).toHaveBeenCalledOnce();
    expect(await runtime.restart('music', 5000)).toBe(true);
    expect(created).toHaveLength(2);
    expect(created[1]!.currentTime).toBe(0);
    expect(created[1]!.loop).toBe(true);
    runtime.reset('music');
    expect(created[1]!.remove).toHaveBeenCalledOnce();
    expect(created).toHaveLength(2);
  });

  it.each([{ trimStartMs: 1000 }, { trimEndMs: 4000 }, { durationFrames: 80 }, { loop: false }])(
    'keeps trimmed/block-limited and one-shot playback on existing semantics: %j',
    async (patch) => {
      const { runtime, created } = audioFixture(patch);
      await runtime.take('music', 'main', 0);
      expect(created[0]!.loop).toBe(false);
    },
  );

  it('retains deterministic forward/backward seek positions for both full and trimmed loops', async () => {
    const whole = audioFixture();
    await whole.runtime.take('music', 'main', 0);
    whole.runtime.renderAtTime(33000);
    expect(whole.created[0]!.currentTime).toBe(1);
    whole.runtime.renderAtTime(2000);
    expect(whole.created[0]!.currentTime).toBe(2);
    const trimmed = audioFixture({ trimStartMs: 1000, trimEndMs: 3000 });
    await trimmed.runtime.take('music', 'main', 0);
    trimmed.runtime.renderAtTime(2500);
    expect(trimmed.created[0]!.currentTime).toBe(1.5);
    trimmed.runtime.renderAtTime(100);
    expect(trimmed.created[0]!.currentTime).toBe(1.1);
  });

  it('applies bounded gain/mute immediately without changing the authored cue', async () => {
    const { runtime, created, cue } = audioFixture();
    expect(runtime.setAudio('music', { gain: 0.5 })).toBe(true);
    await runtime.take('music', 'main', 0);
    const music = created[0]!;
    expect(music.volume).toBe(0.2);
    expect(runtime.setAudio('music', { muted: true })).toBe(true);
    expect(music.muted).toBe(true);
    expect(music.volume).toBe(0);
    runtime.setAudio('music', { muted: false });
    expect(music.volume).toBe(0.2);
    expect(music.muted).toBe(false);
    for (const gain of [-1, 2, NaN, Infinity])
      expect(runtime.setAudio('music', { gain })).toBe(false);
    expect(runtime.setAudio('missing', { muted: true })).toBe(false);
    expect(cue.volume).toBe(0.4);
    expect(cue.muted).toBe(false);
  });

  it('preserves a crossfade mix during gain changes and releases both players on Stop', async () => {
    const { runtime, created } = audioFixture({
      retrigger: 'restart',
      transition: {
        type: 'crossfade',
        durationFrames: 25,
        audio: 'crossfade',
        onFailure: 'keep-current',
      },
    });
    await runtime.take('music', 'main', 0);
    await runtime.take('music', 'main', 1000);
    runtime.renderAtTime(1250);
    runtime.setAudio('music', { gain: 0.5 });
    expect(created[0]!.volume).toBeCloseTo(0.15);
    expect(created[1]!.volume).toBeCloseTo(0.05);
    runtime.pause('music');
    runtime.renderAtTime(6000);
    runtime.setAudio('music', { muted: true });
    expect(created.every((media) => media.muted && media.paused)).toBe(true);
    runtime.setAudio('music', { muted: false });
    expect(created[0]!.volume).toBeCloseTo(0.15);
    expect(created[1]!.volume).toBeCloseTo(0.05);
    runtime.stop('music');
    expect(created.every((media) => media.remove.mock.calls.length === 1)).toBe(true);
  });

  it('restarts sound effects without seeking one-shots on later graphic transitions', async () => {
    const { runtime, created } = audioFixture({ loop: false, retrigger: 'restart' });
    await runtime.take('music', 'main', 0);
    created[0]!.currentTime = 0.3;
    runtime.renderAtTime(8000);
    expect(created[0]!.currentTime).toBe(0.3);
    expect(created[0]!.play).toHaveBeenCalledOnce();
    await runtime.take('music', 'main', 8000);
    expect(created[0]!.remove).toHaveBeenCalledOnce();
    expect(created[1]!.currentTime).toBe(0);
    runtime.dispose();
    expect(created.every((media) => media.paused)).toBe(true);
    expect(created[1]!.removeAttribute).toHaveBeenCalledWith('src');
    expect(created[1]!.remove).toHaveBeenCalledOnce();
    expect(runtime.resume('music')).toBe(false);
  });

  it('does not leak audio or report stale errors when pending play settles after Stop/replacement', async () => {
    const { runtime, created, host } = audioFixture();
    await runtime.take('music', 'main', 0);
    const old = created[0]!;
    runtime.pause('music');
    let reject!: (error: Error) => void;
    old.play.mockImplementationOnce(
      () =>
        new Promise<void>((_resolve, fail) => {
          reject = fail;
        }),
    );
    runtime.resume('music');
    runtime.stop('music');
    await runtime.restart('music');
    reject(new Error('Cancelled old playback'));
    await Promise.resolve();
    await Promise.resolve();
    expect(old.paused).toBe(true);
    expect(created[1]!.paused).toBe(false);
    expect(host.dataset.ografMediaCueError).toBeUndefined();
    runtime.dispose();
    expect(created.every((media) => media.paused)).toBe(true);
  });
});

describe('Media Cue runtime timing', () => {
  it('maps timeline and lifecycle triggers to the absolute OGraf clock', () => {
    const descriptor = {
      frameRate: 25,
      keyframes: [{ id: 'step', frame: 12, role: 'step' as const }],
    };
    expect(
      mediaCueAutomaticStartMs(
        createMediaCue({ trigger: { type: 'timeline', startFrame: 50 } }),
        descriptor,
      ),
    ).toBe(2_000);
    expect(
      mediaCueAutomaticStartMs(
        createMediaCue({
          trigger: { type: 'lifecycle', keyframeId: 'step' },
        }),
        descriptor,
      ),
    ).toBe(480);
  });

  it('keeps custom-action and manual cues dormant until explicitly triggered', () => {
    const descriptor = { frameRate: 25, keyframes: [] };
    expect(
      mediaCueAutomaticStartMs(
        createMediaCue({ trigger: { type: 'customAction', actionId: 'take' } }),
        descriptor,
      ),
    ).toBeNull();
    expect(
      mediaCueAutomaticStartMs(createMediaCue({ trigger: { type: 'manual' } }), descriptor),
    ).toBeNull();
  });

  it('defers audio on non-audio render ticks and retries an autoplay-blocked sound', async () => {
    class FakeMediaElement {
      src = '';
      preload = '';
      loop = false;
      muted = false;
      volume = 1;
      playbackRate = 1;
      currentTime = 0;
      duration = 1;
      readyState = 1;
      dataset: Record<string, string> = {};
      style: Record<string, string> = {};
      play = vi
        .fn<() => Promise<void>>()
        .mockRejectedValueOnce(new Error('Autoplay blocked'))
        .mockResolvedValue(undefined);
      pause = vi.fn();
      removeAttribute = vi.fn();
      load = vi.fn();
      remove = vi.fn();
    }
    class FakeVideoElement extends FakeMediaElement {
      playsInline = false;
    }
    Object.defineProperty(globalThis, 'HTMLMediaElement', {
      configurable: true,
      value: FakeMediaElement,
    });
    Object.defineProperty(globalThis, 'HTMLVideoElement', {
      configurable: true,
      value: FakeVideoElement,
    });

    const created: FakeMediaElement[] = [];
    const host = {
      dataset: {} as Record<string, string>,
      ownerDocument: {
        createElement: () => new FakeMediaElement(),
      },
      appendChild: (media: FakeMediaElement) => created.push(media),
      remove: vi.fn(),
    };
    const sourceId = 'sound-source';
    const runtime = new MediaCueRuntime(
      host as unknown as HTMLElement,
      {
        frameRate: 25,
        keyframes: [],
        mediaCues: [
          createMediaCue({
            id: 'sound',
            sources: [
              {
                id: sourceId,
                name: 'Sting',
                kind: 'clip',
                mediaType: 'audio',
                src: 'data:audio/wav;base64,AA==',
              },
            ],
            activeSourceId: sourceId,
            trigger: { type: 'timeline', startFrame: 0 },
          }),
        ],
      } as never,
    );

    runtime.renderAtTime(0, { includeAudio: false });
    expect(created).toHaveLength(0);

    runtime.renderAtTime(0);
    await Promise.resolve();
    runtime.renderAtTime(0);
    await Promise.resolve();
    await Promise.resolve();
    expect(created[0]!.play).toHaveBeenCalledTimes(1);
    expect(host.dataset.ografMediaCueError).toBe('Autoplay blocked');

    runtime.resumeBlocked();
    await Promise.resolve();
    expect(created[0]!.play).toHaveBeenCalledTimes(2);
    expect(host.dataset.ografMediaCueError).toBeUndefined();

    runtime.renderAtTime(1_000);
    await Promise.resolve();
    expect(created).toHaveLength(1);
    expect(created[0]!.play).toHaveBeenCalledTimes(2);
  });
});
