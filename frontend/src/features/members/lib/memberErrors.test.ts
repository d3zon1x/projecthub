import { ApiError } from '@/api/ApiError';

import { addMemberErrorMessage } from './memberErrors';

describe('addMemberErrorMessage', () => {
  it('names the login for unknown users and existing members', () => {
    expect(addMemberErrorMessage(new ApiError(404, 'Target user not found'), 'bob')).toBe(
      'There is no user with the login “bob”. To invite someone new, enter their email address.',
    );
    expect(addMemberErrorMessage(new ApiError(409, 'Already a member'), 'bob')).toBe(
      '“bob” is already a member of this project.',
    );
  });

  it('explains a malformed email address and keeps other server messages', () => {
    expect(addMemberErrorMessage(new ApiError(422, 'value is not a valid email'), 'bob@')).toBe(
      'Enter a valid email address, like name@example.com.',
    );
    expect(addMemberErrorMessage(new ApiError(404, 'Project not found'), 'bob@example.com')).toBe(
      'Project not found',
    );
  });

  it('shows the server message for other errors such as 403', () => {
    expect(
      addMemberErrorMessage(new ApiError(403, 'Only the project owner can add members'), 'bob'),
    ).toBe('Only the project owner can add members');
  });
});
