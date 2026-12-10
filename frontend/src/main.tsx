import { StrictMode, useEffect, useRef } from 'react'
import { QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter } from 'react-router-dom'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { AppErrorBoundary } from '@/components/errors/AppErrorBoundary'
import { ThemeSync } from '@/components/theme/ThemeSync'
import { Toaster } from '@/components/ui/sonner'
import { installGlobalRuntimeErrorHandlers } from '@/lib/errors/runtime'
import { createAppQueryClient } from '@/lib/queryClient'
import { useAuthStore } from '@/stores/useAuthStore'

installGlobalRuntimeErrorHandlers()

const queryClient = createAppQueryClient()

export function AuthQueryCacheSync() {
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated)
  const user = useAuthStore((state) => state.user)
  const identityKey = isAuthenticated
    ? String(user?.public_id ?? user?.user_id ?? user?.email ?? 'authenticated')
    : null
  const previousIdentityRef = useRef<string | null>(identityKey)

  useEffect(() => {
    const previousIdentity = previousIdentityRef.current
    if (previousIdentity !== null && previousIdentity !== identityKey) {
      queryClient.clear()
    }
    previousIdentityRef.current = identityKey
  }, [identityKey])

  return null
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <AppErrorBoundary>
        <QueryClientProvider client={queryClient}>
          <AuthQueryCacheSync />
          <ThemeSync />
          <App />
          <Toaster richColors />
        </QueryClientProvider>
      </AppErrorBoundary>
    </BrowserRouter>
  </StrictMode>,
)
