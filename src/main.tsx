import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter, Route, Routes } from 'react-router'
import './index.css'
import App from './App.tsx'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Polling already keeps data current; refetching on every window focus
      // just multiplies load against the ArgoCD API server.
      refetchOnWindowFocus: false,
      staleTime: 5_000,
    },
  },
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        {/* One shell for every route: the sidebar is always present and the path only
            chooses what the main pane shows, so App reads its own params rather than
            nesting an Outlet. Written out instead of `:kind?` — two literal patterns
            leave no doubt which segment is optional. */}
        <Routes>
          <Route path="/" element={<App />} />
          <Route path="/apps/:app" element={<App />} />
          <Route path="/apps/:app/:kind" element={<App />} />
          <Route path="*" element={<App />} />
        </Routes>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
)
