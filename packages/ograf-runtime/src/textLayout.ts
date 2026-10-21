export interface TextLayoutBounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
  lines: number;
}

/** Union adjacent rich-run fragments as well as wrapped lines; retain position, not only size. */
export function textRectangleUnion(
  rectangles: Pick<DOMRect, 'left' | 'top' | 'right' | 'bottom' | 'width' | 'height'>[],
  origin: { left: number; top: number },
  lineHeight = 0,
): TextLayoutBounds {
  const painted = rectangles.filter((rectangle) => rectangle.height > 0);
  if (!painted.length)
    return { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0, lines: 1 };
  const left = Math.min(...painted.map((rectangle) => rectangle.left)) - origin.left;
  const top = Math.min(...painted.map((rectangle) => rectangle.top)) - origin.top;
  const right = Math.max(...painted.map((rectangle) => rectangle.right)) - origin.left;
  const bottom = Math.max(...painted.map((rectangle) => rectangle.bottom)) - origin.top;
  const centers = painted.map((rectangle) => (rectangle.top + rectangle.bottom) / 2);
  const firstCenter = Math.min(...centers);
  const lines =
    lineHeight > 0
      ? new Set(centers.map((center) => Math.round((center - firstCenter) / lineHeight))).size
      : new Set(painted.map((rectangle) => Math.round(rectangle.top * 10) / 10)).size;
  return {
    left,
    top,
    right,
    bottom,
    width: right - left,
    height: bottom - top,
    lines: Math.max(1, lines),
  };
}

// CSS layout is quantized in fractions of a pixel. Permit numerical noise, not a visible layout quantum.
const TEXT_LAYOUT_BOUNDARY_EPSILON = 0.001;

export function textLayoutFitsBox(
  bounds: TextLayoutBounds,
  boxWidth: number,
  boxHeight: number,
  strokeWidth = 0,
  scaleX = 1,
  scaleY = 1,
): boolean {
  if (bounds.width === 0 && bounds.height === 0) return true;
  const strokeX = (Math.max(0, strokeWidth) * Math.abs(scaleX)) / 2;
  const strokeY = (Math.max(0, strokeWidth) * Math.abs(scaleY)) / 2;
  return (
    bounds.left - strokeX >= -TEXT_LAYOUT_BOUNDARY_EPSILON &&
    bounds.top - strokeY >= -TEXT_LAYOUT_BOUNDARY_EPSILON &&
    bounds.right + strokeX <= boxWidth + TEXT_LAYOUT_BOUNDARY_EPSILON &&
    bounds.bottom + strokeY <= boxHeight + TEXT_LAYOUT_BOUNDARY_EPSILON
  );
}

export function measureTextLayout(content: HTMLElement, origin: HTMLElement): TextLayoutBounds {
  const document = content.ownerDocument;
  const rectangles: DOMRect[] = [];
  const walker = document.createTreeWalker(content, 4 /* NodeFilter.SHOW_TEXT */);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const range = document.createRange();
    range.selectNodeContents(node);
    rectangles.push(...range.getClientRects());
    range.detach();
  }
  const style = document.defaultView?.getComputedStyle(content);
  return textRectangleUnion(
    rectangles,
    origin.getBoundingClientRect(),
    Number.parseFloat(style?.lineHeight ?? ''),
  );
}

export interface FullTextLayoutProbe {
  host: HTMLElement;
  content: HTMLElement;
  resize(width: number, height: number): void;
  measure(): TextLayoutBounds;
  prefix(length: number): void;
  remove(): void;
}

/** Independent full-text layout: entrance transforms/visibility and transient cursors never size text. */
export function createFullTextLayoutProbe(
  content: HTMLElement,
  boxWidth: number,
  boxHeight: number,
  naturalSize = false,
): FullTextLayoutProbe {
  const document = content.ownerDocument;
  const host = document.createElement('div');
  host.dataset.ografTextLayoutProbe = 'true';
  Object.assign(host.style, {
    position: 'fixed',
    left: '-100000px',
    top: '0',
    pointerEvents: 'none',
    visibility: 'hidden',
    overflow: 'visible',
    boxSizing: 'border-box',
  });
  const probe = content.cloneNode(true) as HTMLElement;
  // Keep root baseline/fit transforms, typography, wrapping, alignment and rich-run styling.
  if (naturalSize) probe.style.transform = 'none';
  for (const cursor of probe.querySelectorAll('[data-ograf-text-cursor]')) cursor.remove();
  for (const segment of probe.querySelectorAll<HTMLElement>(
    '[data-ograf-text-segment], [data-ograf-text-segment-inner]',
  ))
    Object.assign(segment.style, {
      transform: 'none',
      filter: 'none',
      visibility: 'visible',
      opacity: '1',
      animation: 'none',
      transition: 'none',
    });
  host.append(probe);
  (document.body ?? document.documentElement).append(host);
  const texts: { node: Node; text: string }[] = [];
  const walker = document.createTreeWalker(probe, 4);
  for (let node = walker.nextNode(); node; node = walker.nextNode())
    texts.push({ node, text: node.textContent ?? '' });
  const resize = (width: number, height: number) => {
    host.style.width = `${width}px`;
    host.style.height = `${height}px`;
  };
  resize(boxWidth, boxHeight);
  return {
    host,
    content: probe,
    resize,
    measure: () => measureTextLayout(probe, host),
    prefix(length) {
      let remaining = Math.max(0, length);
      for (const record of texts) {
        record.node.textContent = record.text.slice(0, remaining);
        remaining = Math.max(0, remaining - record.text.length);
      }
    },
    remove: () => host.remove(),
  };
}
