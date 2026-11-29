import { ApiError } from '@/api/ApiError';

import { addMemberErrorMessage } from './memberErrors';

describe('addMemberErrorMessage', () => {
  it('names the login for unknown users and existing members', () => {
    expect(addMemberErrorMessage(new ApiError(404, 'Target user not found'), 'bob')).toBe(
      'There is no user with the login “bob”.',
    );
    expect(addMemberErrorMessage(new ApiError(409, 'Already a member'), 'bob')).toBe(
      '“bob” is already a member of this project.',
    );
  });

  it('shows the server message for other errors such as 403', () => {
    expect(
      addMemberErrorMessage(new ApiError(403, 'Only the project owner can add members'), 'bob'),
    ).toBe('Only the project owner can add members');
  });
});
