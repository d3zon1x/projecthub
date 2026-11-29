import * as RadixTooltip from '@radix-ui/react-tooltip';
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { Toaster } from '@/components/Toast';

interface AppProvidersProps {
  queryClient: QueryClient;
  children: ReactNode;
}

export function AppProviders({ queryClient, children }: AppProvidersProps) {
  return (
    <QueryClientProvider client={queryClient}>
      <RadixTooltip.Provider delayDuration={400}>
        {children}
        <Toaster />
      </RadixTooltip.Provider>
    </QueryClientProvider>
  );
}
