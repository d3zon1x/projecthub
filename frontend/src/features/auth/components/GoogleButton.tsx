import { buttonStyles } from '@/components/buttonStyles';
import { useFeatures } from '@/lib/useFeatures';

import { googleStartUrl } from '../lib/redirect';

/**
 * "Continue with Google" and an "or" line above the form; nothing when the server has no Google client.
 * It is a plain link: the browser leaves the app for Google and comes back to `target`.
 */
export function GoogleButton({ target }: { target: string }) {
  const { google } = useFeatures();
  if (!google) return null;
  return (
    <div className="mb-5 flex flex-col gap-5">
      <a href={googleStartUrl(target)} className={buttonStyles('secondary')}>
        Continue with Google
      </a>
      <div className="flex items-center gap-3 text-sm text-text-faint">
        <span aria-hidden className="h-px flex-1 bg-border" />
        or
        <span aria-hidden className="h-px flex-1 bg-border" />
      </div>
    </div>
  );
}
