const keywords = new Set([
  'serif',
  'sans-serif',
  'monospace',
  'cursive',
  'fantasy',
  'system-ui',
  'ui-serif',
  'ui-sans-serif',
  'ui-monospace',
  'ui-rounded',
  'emoji',
  'math',
  'fangsong',
  '-apple-system',
  'blinkmacsystemfont',
  'inherit',
  'initial',
  'unset',
  'revert',
  'revert-layer',
]);

/** Keep semantic model names unchanged; quote named faces only at the CSS boundary. */
export function fontFamilyToCss(value: string): string {
  const families: string[] = [];
  let quote = '',
    escaped = false,
    start = 0,
    depth = 0;
  for (let index = 0; index < value.length; index++) {
    const char = value[index]!;
    if (escaped) {
      escaped = false;
      continue;
    }
    if (char === '\\') {
      escaped = true;
      continue;
    }
    if (quote) {
      if (char === quote) quote = '';
    } else if (char === '"' || char === "'") quote = char;
    else if (char === '(') depth++;
    else if (char === ')') depth = Math.max(0, depth - 1);
    else if (char === ',' && depth === 0) {
      families.push(value.slice(start, index).trim());
      start = index + 1;
    }
  }
  families.push(value.slice(start).trim());
  return families
    .map((family) => {
      if (
        keywords.has(family.toLowerCase()) ||
        /^(?:var|env)\(/i.test(family) ||
        /^(?:"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')$/.test(family)
      )
        return family;
      return `"${family.replace(/[\\"\u0000-\u001f\u007f]/g, (char) => `\\${char.charCodeAt(0).toString(16)} `)}"`;
    })
    .join(', ');
}
