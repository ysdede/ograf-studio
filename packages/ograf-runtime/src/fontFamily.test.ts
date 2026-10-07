import { describe, it, expect } from 'vitest';
import { fontFamilyToCss } from './fontFamily';

describe('native font family CSS serialization', () => {
  it('quotes family names containing numeric tokens', () => {
    expect(fontFamilyToCss('Source Serif 4')).toBe('"Source Serif 4"');
    expect(fontFamilyToCss('2027 Brand')).toBe('"2027 Brand"');
  });
  it('preserves fallback order and generic family semantics', () => {
    expect(fontFamilyToCss('Source Serif 4, Arial, sans-serif')).toBe(
      '"Source Serif 4", "Arial", sans-serif',
    );
    expect(fontFamilyToCss('serif')).toBe('serif');
    expect(fontFamilyToCss('system-ui, ui-sans-serif')).toBe('system-ui, ui-sans-serif');
  });
  it('retains valid quoted families, including commas and literal generic names', () => {
    expect(fontFamilyToCss('"Brand, International", "sans-serif", serif')).toBe(
      '"Brand, International", "sans-serif", serif',
    );
    expect(fontFamilyToCss("'Source Serif 4', serif")).toBe("'Source Serif 4', serif");
  });
  it('escapes quote and backslash characters in raw family names', () => {
    expect(fontFamilyToCss('Brand "Hero"')).toBe('"Brand \\22 Hero\\22 "');
    expect(fontFamilyToCss('Brand\\Face')).toBe('"Brand\\5c Face"');
  });
  it('preserves CSS variable functions and their nested fallback commas', () => {
    expect(fontFamilyToCss('var(--font, "Source Serif 4", sans-serif)')).toBe(
      'var(--font, "Source Serif 4", sans-serif)',
    );
    expect(fontFamilyToCss('var(--font, var(--fallback, "Source Serif 4")), serif')).toBe(
      'var(--font, var(--fallback, "Source Serif 4")), serif',
    );
  });
});
