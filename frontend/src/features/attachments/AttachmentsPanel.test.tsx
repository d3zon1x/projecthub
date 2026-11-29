import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import type { Attachment } from '@/api/types';
import { FakeXhr } from '@/test/fakeXhr';
import { jsonResponse, mockApi, route, signInAs } from '@/test/http';
import { renderApp } from '@/test/renderApp';

import { AttachmentsPanel } from './components/AttachmentsPanel';

function attachment(id: number, filename: string, contentType: string): Attachment {
  return {
    id,
    page_id: 7,
    filename,
    content_type: contentType,
    size_bytes: 2048,
    uploaded_by: 1,
    created_at: '2026-11-29T10:00:00Z',
  };
}

let files: Attachment[] = [];
const listFiles = route('GET', '/api/v1/pages/7/attachments', () => jsonResponse(200, files));

function renderPanel(onInsert = vi.fn()) {
  renderApp([{ path: '/', element: <AttachmentsPanel pageId={7} onInsert={onInsert} /> }]);
  return onInsert;
}

beforeEach(() => {
  signInAs('alice');
  files = [attachment(1, 'chart.png', 'image/png'), attachment(2, 'spec.pdf', 'application/pdf')];
  FakeXhr.instances = [];
  vi.stubGlobal('XMLHttpRequest', FakeXhr);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('AttachmentsPanel', () => {
  it('lists files and inserts image or link Markdown', async () => {
    const user = userEvent.setup();
    mockApi(listFiles);
    const onInsert = renderPanel();

    const list = await screen.findByRole('list', { name: 'Attachments' });
    expect(within(list).getByText('chart.png')).toBeInTheDocument();
    expect(within(list).getAllByText(/2\.0 KB/)).toHaveLength(2);

    await user.click(screen.getByRole('button', { name: 'Insert chart.png into the page' }));
    await user.click(screen.getByRole('button', { name: 'Insert spec.pdf into the page' }));

    expect(onInsert.mock.calls).toEqual([
      ['![chart.png](/api/v1/attachments/1)'],
      ['[spec.pdf](/api/v1/attachments/2)'],
    ]);
  });

  it('uploads with progress, rejects unsupported types before sending', async () => {
    const user = userEvent.setup({ applyAccept: false });
    mockApi(listFiles);
    renderPanel();
    await screen.findByRole('list', { name: 'Attachments' });
    const input = document.querySelector<HTMLInputElement>('input[type="file"]');
    if (!input) throw new Error('file input missing');

    await user.upload(input, [
      new File(['# Notes'], 'notes.md', { type: '' }),
      new File(['MZ'], 'tool.exe', { type: 'application/octet-stream' }),
    ]);

    expect(FakeXhr.instances).toHaveLength(1);
    expect(screen.getByRole('progressbar', { name: 'Uploading notes.md' })).toHaveAttribute(
      'aria-valuenow',
      '50',
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Not a supported file type');

    files = [...files, attachment(3, 'notes.md', 'text/markdown')];
    FakeXhr.instances[0]?.respond(201, files[2]);

    const list = screen.getByRole('list', { name: 'Attachments' });
    expect(await within(list).findByText('notes.md')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    });
  });

  it('shows the server message when an upload is too large', async () => {
    const user = userEvent.setup();
    mockApi(listFiles);
    renderPanel();
    const input = document.querySelector<HTMLInputElement>('input[type="file"]');
    if (!input) throw new Error('file input missing');

    await user.upload(input, new File(['x'], 'huge.png', { type: 'image/png' }));
    FakeXhr.instances[0]?.respond(413, { detail: 'File is larger than 10485760 bytes' });

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'File is larger than 10485760 bytes',
    );
  });

  it('downloads through the authenticated client and deletes after confirmation', async () => {
    const user = userEvent.setup();
    const createObjectURL = vi.fn(() => 'blob:spec');
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() }));
    const fetchMock = mockApi(
      listFiles,
      route('GET', '/api/v1/attachments/2', () => new Response('%PDF-')),
      route('DELETE', '/api/v1/attachments/2', () => {
        files = files.filter((file) => file.id !== 2);
        return jsonResponse(204, null);
      }),
    );
    renderPanel();

    await user.click(await screen.findByRole('button', { name: 'Download spec.pdf' }));
    await waitFor(() => {
      expect(createObjectURL).toHaveBeenCalled();
    });
    const download = fetchMock.mock.calls.find(([url]) => url === '/api/v1/attachments/2');
    expect(new Headers(download?.[1]?.headers).get('Authorization')).toMatch(/^Bearer /);

    await user.click(screen.getByRole('button', { name: 'Delete spec.pdf' }));
    await user.click(
      within(screen.getByRole('dialog', { name: 'Delete file?' })).getByRole('button', {
        name: 'Delete file',
      }),
    );

    expect(await screen.findByText('spec.pdf deleted')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'Download spec.pdf' })).not.toBeInTheDocument();
    });
  });
});
