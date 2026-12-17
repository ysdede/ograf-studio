/** Characters whose advances a map slot declares: Latin, Latin-1 and Latin Extended-A, plus quotes and dashes. */
export function mapSlotCharacters(): string[] {
  const ranges: Array<[number, number]> = [
    [0x20, 0x7e],
    [0xa0, 0xff],
    [0x100, 0x17f],
  ];
  const chars = ranges.flatMap(([from, to]) =>
    Array.from({ length: to - from + 1 }, (_, index) => String.fromCodePoint(from + index)),
  );
  return [...chars, '‘', '’', '“', '”', '–', '—', '·', '•'];
}

const GENERIC = /^(serif|sans-serif|monospace|cursive|fantasy|system-ui|ui-[a-z-]+)$/i;

/**
 * Per-character advances in 1/1000 em, as this browser draws the family: the map server sums
 * them to measure names, so its collision test sees the widths Studio renders. Null when the
 * family is not loaded here, so a fallback font would be measured instead.
 */
export async function measureMapSlotAdvances(
  doc: Document,
  family: string,
  weight: number,
): Promise<Record<string, number> | null> {
  const name = family
    .split(',')[0]!
    .trim()
    .replace(/^["']|["']$/g, '');
  if (!name || GENERIC.test(name)) return null;
  const font = `${weight} 1000px "${name}"`;
  try {
    await doc.fonts.load(font);
  } catch {
    return null;
  }
  if (!doc.fonts.check(font)) return null;
  const context = doc.createElement('canvas').getContext('2d');
  if (!context) return null;
  context.font = font;
  const advances: Record<string, number> = {};
  for (const char of mapSlotCharacters())
    advances[char] = Math.round(context.measureText(char).width * 10) / 10;
  return advances;
}
