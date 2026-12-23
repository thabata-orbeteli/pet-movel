import { useEffect } from 'react'

/** Evento que avisa as telas abertas (Painel, Pedidos da equipe...) para recarregar quando chega algo da van. */
export const EVENTO_NOVIDADE = 'pet:novidade-van'

const INTERVALO_MS = 2 * 60 * 1000

/**
 * A tela se atualiza sozinha: a cada 2 minutos, quando a van manda algo e quando a pessoa volta para o app.
 * `recarregar` só troca os dados carregados; o que está sendo digitado mora no estado dos formulários e não se perde.
 */
export function useAtualizar(recarregar: () => void) {
  useEffect(() => {
    const voltou = () => { if (document.visibilityState === 'visible') recarregar() }
    const t = setInterval(recarregar, INTERVALO_MS)
    window.addEventListener(EVENTO_NOVIDADE, recarregar)
    document.addEventListener('visibilitychange', voltou)
    return () => {
      clearInterval(t)
      window.removeEventListener(EVENTO_NOVIDADE, recarregar)
      document.removeEventListener('visibilitychange', voltou)
    }
  }, [recarregar])
}
