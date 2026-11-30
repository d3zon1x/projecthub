import { ServerEventParser } from './sse';

describe('ServerEventParser', () => {
  it('parses events split across chunks', () => {
    const parser = new ServerEventParser();

    expect(parser.push('event: delta\ndata: {"text":"He')).toEqual([]);
    expect(parser.push('llo"}\n\nevent: done\r\ndata: {"text":"Hello"}\r\n\n')).toEqual([
      { event: 'delta', data: '{"text":"Hello"}' },
      { event: 'done', data: '{"text":"Hello"}' },
    ]);
  });

  it('ignores comments and joins multi-line data', () => {
    const parser = new ServerEventParser();

    expect(parser.push(': keep-alive\n\ndata: one\ndata: two\n\n')).toEqual([
      { event: 'message', data: 'one\ntwo' },
    ]);
  });
});
