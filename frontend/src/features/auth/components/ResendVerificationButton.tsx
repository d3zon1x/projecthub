import { errorMessage } from '@/api/ApiError';
import { Button } from '@/components/Button';
import { toast } from '@/components/toastStore';

import { useResendVerification } from '../hooks/useAccount';

/** Sends a new verification link to the signed-in user's address. */
export function ResendVerificationButton({
  variant = 'secondary',
}: {
  variant?: 'secondary' | 'ghost';
}) {
  const resend = useResendVerification();
  return (
    <Button
      size="sm"
      variant={variant}
      loading={resend.isPending}
      onClick={() => {
        resend.mutate(undefined, {
          onSuccess: (response) => {
            toast.success(response.detail);
          },
          onError: (error) => {
            toast.error(errorMessage(error));
          },
        });
      }}
    >
      Send the link again
    </Button>
  );
}
