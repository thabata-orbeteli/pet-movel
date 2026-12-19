import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
// Fontes servidas pelo próprio site (R81): sem chamada ao Google e funcionando sem sinal (o PWA guarda)
import '@fontsource/barlow-condensed/latin-500.css'
import '@fontsource/barlow-condensed/latin-600.css'
import '@fontsource/barlow-condensed/latin-700.css'
import '@fontsource/source-sans-3/latin-400.css'
import '@fontsource/source-sans-3/latin-600.css'
import '@fontsource/source-sans-3/latin-700.css'
import './index.css'
import App from './App.tsx'
import { registerSW } from 'virtual:pwa-register'

// Tata 19/12 ("o Finalizar ainda não funciona pela tela deles"): o celular da van deixa o app aberto o dia todo e
// ficava com a versão antiga. Agora procura versão nova sempre que o app volta para a tela (depois do WhatsApp,
// do GPS…) e a cada 30 minutos; achando, recarrega sozinho (o que foi tocado fica guardado na fila do celular).
registerSW({
  immediate: true,
  onRegisteredSW(_url, registro) {
    if (!registro) return
    const procurar = () => { if (navigator.onLine) void registro.update().catch(() => {}) }
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') procurar() })
    setInterval(procurar, 30 * 60_000)
  },
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
