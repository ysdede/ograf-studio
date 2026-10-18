import { describe, expect, it } from 'vitest';
import {
  isPreviewPresentationFullscreen,
  registerPreviewPresentation,
} from './previewPresentationStore';

describe('preview surface ownership', () => {
  it('recognizes only its connected fullscreen viewport, including detached documents', () => {
    const owner = { fullscreenElement: null as unknown };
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
});
