import { describe, expect, it } from 'vitest';
import {
  isPreviewPresentationFullscreen,
  registerPreviewPresentation,
  subscribePreviewPresentationFullscreen,
} from './previewPresentationStore';

describe('preview surface ownership', () => {
  it('recognizes only its connected fullscreen viewport, including detached documents', () => {
    const owner = Object.assign(new EventTarget(), { fullscreenElement: null as unknown });
    const viewport = { isConnected: true, ownerDocument: owner } as unknown as HTMLElement;
    const unregister = registerPreviewPresentation({ viewport, enter: async () => undefined });
    expect(isPreviewPresentationFullscreen()).toBe(false);
    owner.fullscreenElement = viewport;
    expect(isPreviewPresentationFullscreen()).toBe(true);
    owner.fullscreenElement = {};
    expect(isPreviewPresentationFullscreen()).toBe(false);
    owner.fullscreenElement = viewport;
    Object.assign(viewport, { isConnected: false });
    expect(isPreviewPresentationFullscreen()).toBe(false);
    unregister();
    expect(isPreviewPresentationFullscreen()).toBe(false);
  });

  it('follows the newly registered document without old cleanup removing its listener', () => {
    const owner = Object.assign(new EventTarget(), { fullscreenElement: null as unknown });
    const viewport = { isConnected: true, ownerDocument: owner } as unknown as HTMLElement;
    const unregisterOld = registerPreviewPresentation({ viewport, enter: async () => undefined });
    const unregisterCurrent = registerPreviewPresentation({
      viewport,
      enter: async () => undefined,
    });
    unregisterOld();
    let calls = 0;
    const unsubscribe = subscribePreviewPresentationFullscreen(() => calls++);
    owner.fullscreenElement = viewport;
    owner.dispatchEvent(new Event('fullscreenchange'));
    expect(calls).toBe(1);
    expect(isPreviewPresentationFullscreen()).toBe(true);
    unsubscribe();
    unregisterCurrent();
  });
});
