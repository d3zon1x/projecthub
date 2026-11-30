import tokens from './tokens.css?raw';

/** The value of a `--ph-*` hex color in tokens.css. */
function token(name: string): string {
  const match = new RegExp(`--ph-${name}:\\s*(#[0-9a-f]{6});`, 'i').exec(tokens);
  if (!match?.[1]) throw new Error(`Token --ph-${name} is missing`);
  return match[1];
}

/** WCAG relative luminance of a #rrggbb color. */
function luminance(hex: string): number {
  const channel = (offset: number) => {
    const value = parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

describe('design tokens', () => {
  it.each(['bg', 'raised', 'sidebar'])(
    'form control borders reach 3:1 against --ph-%s (WCAG 1.4.11)',
    (background) => {
      expect(contrast(token('border-input'), token(background))).toBeGreaterThanOrEqual(3);
    },
  );

  it.each(['text', 'text-muted', 'text-faint'])(
    '%s reaches 4.5:1 on the page background',
    (text) => {
      expect(contrast(token(text), token('bg'))).toBeGreaterThanOrEqual(4.5);
    },
  );
});
