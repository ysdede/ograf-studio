export type PreviewArrowNavigation =
  { type: 'step'; step: number } | { type: 'template'; delta: -1 | 1 };

/** Arrow keys visit every template step before crossing a template boundary. */
export function resolvePreviewArrowNavigation(
  delta: -1 | 1,
  currentStep: number | undefined,
  stepCount: number,
): PreviewArrowNavigation {
  const count = Number.isFinite(stepCount) ? Math.max(0, Math.floor(stepCount)) : 0;
  const current =
    currentStep !== undefined &&
    Number.isInteger(currentStep) &&
    currentStep >= 0 &&
    currentStep < count
      ? currentStep
      : -1;
  const next = current + delta;
  return next >= 0 && next < count ? { type: 'step', step: next } : { type: 'template', delta };
}

/** Describe the same steps-first route used by the popup, docked controls and keyboard. */
export function previewArrowNavigationLabel(
  delta: -1 | 1,
  currentStep: number | undefined,
  stepCount: number,
  hasAdjacentTemplate: boolean,
): string {
  const target = resolvePreviewArrowNavigation(delta, currentStep, stepCount);
  if (target.type === 'step')
    return currentStep === undefined ? 'Take In' : delta < 0 ? 'Previous step' : 'Next step';
  if (hasAdjacentTemplate) return delta < 0 ? 'Previous template' : 'Next template';
  return delta > 0 ? (currentStep === undefined ? 'Take In' : 'Take Out') : 'Back to Start';
}

/** Preview navigation takes priority over editor Timeline shortcuts only in its own surface. */
export function installPreviewShortcuts(
  owner: Document,
  panel: HTMLElement,
  viewport: HTMLElement,
  onStep: (delta: -1 | 1) => void,
  isReady: () => boolean,
  options: { toggleControls?: () => void; onArrow?: (delta: -1 | 1) => void } = {},
): () => void {
  const keydown = (event: KeyboardEvent) => {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey)
      return;
    if (event.key === 'Escape' && owner.fullscreenElement === viewport) {
      event.preventDefault();
      event.stopPropagation();
      void owner.exitFullscreen().catch(() => undefined);
      return;
    }
    const target = event.target as HTMLElement | null;
    const fullscreen = owner.fullscreenElement === viewport;
    if (!fullscreen && (!target || !('nodeType' in target) || !panel.contains(target))) return;
    if (
      target?.isContentEditable ||
      target?.closest?.(
        'input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"], [role="slider"], [role="spinbutton"], [role="separator"]',
      )
    )
      return;
    if (fullscreen && event.key.toLowerCase() === 'd' && options.toggleControls) {
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat) options.toggleControls();
      return;
    }
    // Space keeps native button activation; arrows can navigate while a preview button has focus.
    const arrow = event.key === 'ArrowLeft' || event.key === 'ArrowRight';
    if (arrow && target?.closest?.('[data-preview-controls-drag]')) return;
    if (
      target?.closest?.('[data-preview-controls], button, [role="button"]') &&
      !(arrow && options.onArrow)
    )
      return;
    const space = event.code === 'Space' || event.key === ' ';
    const delta = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' || space ? 1 : null;
    if (delta === null) return;
    event.preventDefault();
    event.stopPropagation();
    if (!event.repeat && isReady()) {
      const navigate = !space && options.onArrow ? options.onArrow : onStep;
      navigate(delta);
    }
  };
  owner.addEventListener('keydown', keydown, true);
  return () => owner.removeEventListener('keydown', keydown, true);
}

export async function enterPreviewFullscreen(viewport: HTMLElement): Promise<void> {
  if (!viewport.requestFullscreen || viewport.ownerDocument.fullscreenEnabled === false) {
    throw new Error(
      'Fullscreen is unavailable in this browser. Open Studio in a regular browser window and try again.',
    );
  }
  await viewport.requestFullscreen({ navigationUI: 'hide' });
  viewport.focus({ preventScroll: true });
}
