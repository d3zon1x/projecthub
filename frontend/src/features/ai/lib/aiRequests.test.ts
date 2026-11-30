import { ApiError } from '@/api/ApiError';

import { aiErrorMessage, requestLabel, splitPageDraft } from './aiRequests';

describe('AI request helpers', () => {
  it('takes the title of a generated page from its first heading', () => {
    expect(splitPageDraft('# Glossary\n\n## Terms\n\n- API\n')).toEqual({
      title: 'Glossary',
      content: '## Terms\n\n- API',
    });
    expect(splitPageDraft('\n# Only a title #\n')).toEqual({ title: 'Only a title', content: '' });
    expect(splitPageDraft('## Not a title\n\nText')).toEqual({
      title: 'Untitled',
      content: '## Not a title\n\nText',
    });
    expect(splitPageDraft(`# ${'x'.repeat(250)}`).title).toHaveLength(200);
  });

  it('names the request for the result panel', () => {
    expect(requestLabel({ action: 'fix_grammar', text: 'x' })).toBe('Fix grammar');
    expect(requestLabel({ action: 'generate_page', instruction: 'A glossary', text: '' })).toBe(
      'New subpage',
    );
    expect(requestLabel({ action: 'translate', text: 'x', options: { language: 'German' } })).toBe(
      'Translate to German',
    );
    expect(requestLabel({ action: 'change_tone', text: 'x', options: { tone: 'casual' } })).toBe(
      'Tone: Casual',
    );
  });

  it('says how long to wait after the rate limit', () => {
    const limited = new ApiError(429, 'Too many requests.', { retry_after_seconds: 42 });

    expect(aiErrorMessage(limited)).toBe(
      'You have used the AI assistant a lot in the last minute. Try again in 42 s.',
    );
    expect(aiErrorMessage(new ApiError(503, 'The AI service is not responding.'))).toBe(
      'The AI service is not responding.',
    );
  });
});
