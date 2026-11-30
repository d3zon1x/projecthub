import { ApiError } from '@/api/ApiError';
import { queryKeys } from '@/api/queryKeys';

import { createQueryClient } from './queryClient';

describe('createQueryClient', () => {
  it.each([403, 404])(
    'checks the project again when a project-scoped query fails with %d',
    async (status) => {
      const queryClient = createQueryClient();
      queryClient.setQueryData(queryKeys.project(1), { id: 1 });

      await queryClient
        .query({
          queryKey: queryKeys.members(1),
          queryFn: () => Promise.reject(new ApiError(status, 'User has no access to this project')),
          retry: false,
        })
        .catch(() => undefined);

      expect(queryClient.getQueryState(queryKeys.project(1))?.isInvalidated).toBe(true);
    },
  );

  it('leaves the project alone for other errors', async () => {
    const queryClient = createQueryClient();
    queryClient.setQueryData(queryKeys.project(1), { id: 1 });

    await queryClient
      .query({
        queryKey: queryKeys.members(1),
        queryFn: () => Promise.reject(new ApiError(500, 'Internal Server Error')),
        retry: false,
      })
      .catch(() => undefined);

    expect(queryClient.getQueryState(queryKeys.project(1))?.isInvalidated).toBe(false);
  });
});
