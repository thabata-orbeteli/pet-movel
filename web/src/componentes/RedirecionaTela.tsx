import { Navigate, useLocation } from 'react-router'

/** Endereço antigo de uma tela que mudou de lugar: leva para o novo com os mesmos parâmetros (mês, cliente…) e os que vierem em `mais`. */
export default function RedirecionaTela({ para, mais = {} }: { para: string; mais?: Record<string, string> }) {
  const p = new URLSearchParams(useLocation().search)
  for (const [k, v] of Object.entries(mais)) p.set(k, v)
  const query = p.toString()
  return <Navigate to={`${para}${query ? `?${query}` : ''}`} replace />
}
