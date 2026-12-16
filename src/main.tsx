import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from '@/App'
import '@/index.css'
import { initGoogleTag } from '@/lib/googleAds'
import { CookieBanner } from '@/components/layout/CookieBanner'
// O tema de Black Friday (classe `tema-black-friday` em index.css) ficou desligado desde 30/11/2026.

const rootElement = document.getElementById('root')

if (!rootElement) {
  throw new Error('Elemento #root não encontrado em index.html')
}

initGoogleTag()

createRoot(rootElement).render(
  <StrictMode>
    <App />
    <CookieBanner />
  </StrictMode>,
)
