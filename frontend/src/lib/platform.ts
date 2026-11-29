/** Shortcut label for the platform's main modifier key. */
export function modKeyLabel(): string {
  return /Mac|iPhone|iPad/.test(navigator.userAgent) ? '⌘' : 'Ctrl';
}
