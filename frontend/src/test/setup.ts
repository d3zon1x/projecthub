import '@testing-library/jest-dom/vitest';

import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

import { getToasts, toast } from '@/components/toastStore';

// jsdom lacks a few browser APIs that Radix primitives call.
const noop = () => undefined;
globalThis.ResizeObserver = class {
  observe = noop;
  unobserve = noop;
  disconnect = noop;
};
// CodeMirror measures text with Range rectangles, which jsdom does not implement.
Object.assign(Range.prototype, {
  getClientRects: () => [],
  getBoundingClientRect: () => new DOMRect(),
});
Object.assign(Element.prototype, {
  hasPointerCapture: () => false,
  releasePointerCapture: noop,
  scrollIntoView: noop,
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  getToasts().forEach((item) => {
    toast.dismiss(item.id);
  });
});
