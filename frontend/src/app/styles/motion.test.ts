import motion from './motion.css?raw';

/** jsdom cannot evaluate media queries, so the stylesheet itself is checked. */
describe('reduced motion', () => {
  const rule = /@media \(prefers-reduced-motion: reduce\)\s*\{([\s\S]*)\}/.exec(motion)?.[1] ?? '';

  it('applies to every element when the OS asks for less motion', () => {
    expect(rule).toMatch(/\*,\s*::before,\s*::after\s*\{/);
  });

  it.each([
    'animation-duration: 0.01ms !important',
    'animation-iteration-count: 1 !important',
    'transition-duration: 0.01ms !important',
    'scroll-behavior: auto !important',
  ])('sets %s', (declaration) => {
    expect(rule).toContain(declaration);
  });
});
