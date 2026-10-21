const VALUE_EDITOR =
  'input,select,textarea,[contenteditable="true"],[role="slider"],[role="spinbutton"],[role="combobox"]';
const FIELD_ROW = '[data-preview-control-row],.preview-data-row,.playout-data-field';
const COMPOSITE = '.property-row,.color-input,.preview-transition-slot,label';
const MARKERS = [
  'data-preview-adjusting',
  'data-preview-active-control',
  'data-preview-active-path',
  'data-preview-dimmed',
] as const;

function element(value: EventTarget | null): Element | null {
  const candidate = value as (Element & { parentElement?: Element | null }) | null;
  if (candidate?.nodeType === 1 && typeof candidate.closest === 'function') return candidate;
  return candidate?.parentElement ?? null;
}

/** UI-only listeners; never affect the graphic's own pointer/rule event propagation. */
export function installPreviewControlsInteraction(
  viewport: HTMLElement,
  controls: HTMLElement | null,
  active: boolean,
): () => void {
  const ownerDocument = viewport.ownerDocument;
  const marked = new Map<Element, Set<string>>();
  let disposed = false;
  let activeRow: Element | null = null;
  let pointerInside = false;
  let popup: Element | null = null;
  let dragPointer: number | null = null;
  let suspendedAfterLeave = false;

  const fullscreen = () => ownerDocument.fullscreenElement === viewport;
  const available = () =>
    !disposed &&
    active &&
    controls !== null &&
    fullscreen() &&
    viewport.contains(controls) &&
    !controls.closest('[hidden]');
  const clearMarkers = () => {
    for (const [target, names] of marked) for (const name of names) target.removeAttribute(name);
    marked.clear();
    activeRow = null;
  };
  const clear = () => {
    clearMarkers();
    popup = null;
    dragPointer = null;
    suspendedAfterLeave = true;
  };
  const mark = (target: Element, name: (typeof MARKERS)[number]) => {
    target.setAttribute(name, '');
    const names = marked.get(target) ?? new Set<string>();
    names.add(name);
    marked.set(target, names);
  };
  const editor = (target: EventTarget | null): Element | null => {
    const candidate = element(target)?.closest(VALUE_EDITOR);
    if (!candidate || !controls?.contains(candidate)) return null;
    const input = candidate as HTMLInputElement;
    if (
      candidate.matches(':disabled') ||
      candidate.getAttribute('aria-disabled') === 'true' ||
      candidate.getAttribute('aria-readonly') === 'true' ||
      input.readOnly ||
      (candidate.tagName.toLowerCase() === 'input' &&
        ['button', 'submit', 'reset', 'hidden', 'image'].includes(input.type))
    )
      return null;
    return candidate;
  };
  const activate = (value: Element) => {
    if (!available() || !controls) return;
    const row = value.closest(FIELD_ROW) ?? value.closest(COMPOSITE) ?? value;
    if (row === controls || !controls.contains(row)) return;
    clearMarkers();
    activeRow = row;
    mark(controls, 'data-preview-adjusting');
    mark(row, 'data-preview-active-control');
    let branch = row;
    while (branch !== controls) {
      const parent: Element | null = branch.parentElement;
      if (!parent) break;
      for (const sibling of parent.children)
        if (sibling !== branch) mark(sibling, 'data-preview-dimmed');
      if (parent !== controls) mark(parent, 'data-preview-active-path');
      branch = parent;
    }
  };
  const isPopup = (value: Element) =>
    value.tagName.toLowerCase() === 'select' ||
    (value.tagName.toLowerCase() === 'input' && (value as HTMLInputElement).type === 'color');
  const isRange = (value: Element) =>
    value.getAttribute('role') === 'slider' ||
    (value.tagName.toLowerCase() === 'input' && (value as HTMLInputElement).type === 'range');
  const insideBounds = (event: PointerEvent) => {
    if (!activeRow || !Number.isFinite(event.clientX) || !Number.isFinite(event.clientY))
      return pointerInside;
    const bounds = activeRow.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return pointerInside;
    return (
      event.clientX >= bounds.left &&
      event.clientX <= bounds.right &&
      event.clientY >= bounds.top &&
      event.clientY <= bounds.bottom
    );
  };

  const contextMenu = (event: Event) => {
    if (!disposed && fullscreen()) event.preventDefault();
  };
  const fullscreenChanged = () => {
    if (!fullscreen()) clear();
  };
  const pointerDown = (event: PointerEvent) => {
    if (event.button !== 0 || event.isPrimary === false) return;
    pointerInside = true;
    suspendedAfterLeave = false;
    const value = editor(event.target);
    if (!value) {
      clear();
      return;
    }
    popup = isPopup(value) ? value : null;
    dragPointer = isRange(value) ? event.pointerId : null;
    activate(value);
  };
  const pointerEnter = () => {
    pointerInside = true;
    // A pointer returning from native UI ends the popup latch, but keeps the
    // field readable until the next genuine leave or interaction.
    if (suspendedAfterLeave) popup = null;
  };
  const pointerLeave = () => {
    pointerInside = false;
    suspendedAfterLeave = true;
    if (!popup && dragPointer === null) clear();
  };
  const pointerReturned = (event: PointerEvent) => {
    if (!activeRow || dragPointer !== null) return;
    const target = element(event.target);
    if (!target) return;
    if (popup && event.buttons) return;
    if (activeRow.contains(target)) {
      if (popup) popup = null;
    } else clear();
  };
  const pointerReleased = (event: PointerEvent) => {
    if (dragPointer !== event.pointerId) return;
    dragPointer = null;
    if (event.type === 'pointercancel' || !insideBounds(event)) clear();
  };
  const lostCapture = (event: PointerEvent) => {
    if (dragPointer !== event.pointerId) return;
    dragPointer = null;
    if (!pointerInside) clear();
  };
  const focusIn = (event: FocusEvent) => {
    const value = editor(event.target);
    if (value) {
      suspendedAfterLeave = false;
      activate(value);
    } else clear();
  };
  const focusOut = (event: FocusEvent) => {
    const next = editor(event.relatedTarget);
    if (next) activate(next);
    else if (event.relatedTarget !== null || !popup) clear();
  };
  const keyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      clear();
      return;
    }
    const value = editor(event.target);
    if (!value || ['Tab', 'Shift', 'Control', 'Alt', 'Meta'].includes(event.key)) return;
    suspendedAfterLeave = false;
    if (isPopup(value) && ['Enter', ' ', 'ArrowDown', 'ArrowUp', 'F4'].includes(event.key))
      popup = value;
    activate(value);
  };
  const input = (event: Event) => {
    const value = editor(event.target);
    if (!value || (suspendedAfterLeave && !popup)) return;
    activate(value);
    if (event.type === 'change' && isPopup(value)) clear();
  };
  const outsidePointerDown = (event: Event) => {
    const target = element(event.target);
    if (target && !controls?.contains(target)) clear();
  };

  viewport.addEventListener('contextmenu', contextMenu, true);
  ownerDocument.addEventListener('fullscreenchange', fullscreenChanged);
  if (active && controls) {
    controls.addEventListener('pointerdown', pointerDown, true);
    controls.addEventListener('pointerenter', pointerEnter);
    controls.addEventListener('pointerleave', pointerLeave);
    controls.addEventListener('lostpointercapture', lostCapture, true);
    controls.addEventListener('focusin', focusIn, true);
    controls.addEventListener('focusout', focusOut, true);
    controls.addEventListener('keydown', keyDown, true);
    controls.addEventListener('input', input, true);
    controls.addEventListener('change', input, true);
    ownerDocument.addEventListener('pointerdown', outsidePointerDown, true);
    ownerDocument.addEventListener('pointermove', pointerReturned, true);
    ownerDocument.addEventListener('pointerup', pointerReleased, true);
    ownerDocument.addEventListener('pointercancel', pointerReleased, true);
  }
  return () => {
    disposed = true;
    clear();
    viewport.removeEventListener('contextmenu', contextMenu, true);
    ownerDocument.removeEventListener('fullscreenchange', fullscreenChanged);
    controls?.removeEventListener('pointerdown', pointerDown, true);
    controls?.removeEventListener('pointerenter', pointerEnter);
    controls?.removeEventListener('pointerleave', pointerLeave);
    controls?.removeEventListener('lostpointercapture', lostCapture, true);
    controls?.removeEventListener('focusin', focusIn, true);
    controls?.removeEventListener('focusout', focusOut, true);
    controls?.removeEventListener('keydown', keyDown, true);
    controls?.removeEventListener('input', input, true);
    controls?.removeEventListener('change', input, true);
    ownerDocument.removeEventListener('pointerdown', outsidePointerDown, true);
    ownerDocument.removeEventListener('pointermove', pointerReturned, true);
    ownerDocument.removeEventListener('pointerup', pointerReleased, true);
    ownerDocument.removeEventListener('pointercancel', pointerReleased, true);
  };
}
