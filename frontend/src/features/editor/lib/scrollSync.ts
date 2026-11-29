/** Scroll position as a fraction of the scrollable distance (0 at the top, 1 at the bottom). */
export function scrollRatio(element: {
  scrollTop: number;
  scrollHeight: number;
  clientHeight: number;
}): number {
  const distance = element.scrollHeight - element.clientHeight;
  return distance > 0 ? Math.min(1, Math.max(0, element.scrollTop / distance)) : 0;
}

/** The `scrollTop` that puts `element` at the same fraction as the other pane. */
export function scrollTopForRatio(
  element: { scrollHeight: number; clientHeight: number },
  ratio: number,
): number {
  return Math.round(Math.max(0, element.scrollHeight - element.clientHeight) * ratio);
}
