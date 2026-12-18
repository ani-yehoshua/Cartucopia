'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from '@/components/ui/toaster';
import { TooltipProvider } from '@/components/ui/tooltip';
import { isNativeApp } from '@/lib/platform';
import { installViewportSize } from '@/lib/viewport';

export default function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(() => new QueryClient());
  // Installable app: cache the shell for offline opens (production only).
  useEffect(() => {
    // The App Store app ships its files, so it has no service worker.
    if (!('serviceWorker' in navigator) || process.env.NODE_ENV !== 'production' || isNativeApp) return;
    void navigator.serviceWorker.register('/sw.js', { scope: '/' });
  }, []);
  useEffect(() => installViewportSize(), []);
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        {children}
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}
