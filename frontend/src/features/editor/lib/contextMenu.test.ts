import { contextMenuTarget } from './contextMenu';

describe('contextMenuTarget', () => {
  it('keeps the native menu with Shift, with or without a selection', () => {
    expect(
      contextMenuTarget({ shiftKey: true, selection: { from: 2, to: 8 }, clickPosition: 4 }),
    ).toEqual({ kind: 'native' });
    expect(
      contextMenuTarget({ shiftKey: true, selection: { from: 3, to: 3 }, clickPosition: 3 }),
    ).toEqual({ kind: 'native' });
  });

  it('opens the selection menu for a click on the selection', () => {
    expect(
      contextMenuTarget({ shiftKey: false, selection: { from: 2, to: 8 }, clickPosition: 8 }),
    ).toEqual({ kind: 'selection' });
    expect(
      contextMenuTarget({ shiftKey: false, selection: { from: 2, to: 8 }, clickPosition: null }),
    ).toEqual({ kind: 'selection' });
  });

  it('moves the cursor to a click outside the selection or without one', () => {
    expect(
      contextMenuTarget({ shiftKey: false, selection: { from: 2, to: 8 }, clickPosition: 12 }),
    ).toEqual({ kind: 'cursor', position: 12 });
    expect(
      contextMenuTarget({ shiftKey: false, selection: { from: 5, to: 5 }, clickPosition: null }),
    ).toEqual({ kind: 'cursor', position: 5 });
  });
});
