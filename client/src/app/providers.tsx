import type { ReactNode } from 'react';
import { MutationCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster, toast } from 'sonner';
import { errorMessage } from '@/lib/api';
import { useTheme } from '@/hooks/useTheme';
import { AuthProvider } from '@/features/auth/AuthContext';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 30_000, retry: 1, refetchOnWindowFocus: false },
  },
  mutationCache: new MutationCache({
    // Global error toast for any mutation that doesn't handle its own errors
    onError: (err, _vars, _ctx, mutation) => {
      if (!mutation.options.onError) toast.error(errorMessage(err));
    },
  }),
});

function ThemedToaster() {
  const { theme } = useTheme();
  return <Toaster theme={theme} position="top-right" richColors closeButton toastOptions={{ style: { borderRadius: 14 } }} />;
}

export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        {children}
        <ThemedToaster />
      </AuthProvider>
    </QueryClientProvider>
  );
}
