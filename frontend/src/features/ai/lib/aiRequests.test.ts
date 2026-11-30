import { ApiError } from '@/api/ApiError';

import { aiErrorMessage, requestLabel, separatorBefore } from './aiRequests';

describe('AI request helpers', () => {
  it('starts new text on a paragraph of its own', () => {
    expect(separatorBefore('')).toBe('');
    expect(separatorBefore('Text')).toBe('\n\n');
    expect(separatorBefore('Text\n')).toBe('\n');
    expect(separatorBefore('Text\n\n')).toBe('');
  });

  it('names the request for the result panel', () => {
    expect(requestLabel({ action: 'fix_grammar', text: 'x' })).toBe('Fix spelling and grammar');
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
