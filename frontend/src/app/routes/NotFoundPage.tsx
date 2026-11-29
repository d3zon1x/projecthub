import { FileQuestion } from 'lucide-react';
import { Link } from 'react-router';

import { buttonStyles } from '@/components/buttonStyles';
import { EmptyState } from '@/components/EmptyState';
import { useDocumentTitle } from '@/lib/useDocumentTitle';

export function NotFoundPage() {
  useDocumentTitle('Not found');
  return (
    <main className="px-8 py-10">
      <EmptyState
        icon={FileQuestion}
        title="Page not found"
        description="The address does not match any page you can open."
        action={
          <Link to="/" className={buttonStyles('secondary', 'sm')}>
            Go to projects
          </Link>
        }
      />
    </main>
  );
}
