import { useEffect, type ReactNode } from 'react'
import { Link } from 'react-router'
import { EVENTO_NOVIDADE } from '../../componentes/AvisoSuporte'

/** Atualiza sozinho a cada 2 minutos e quando a van manda algo. */
const INTERVALO_MS = 2 * 60 * 1000

export function useAtualizar(recarregar: () => void) {
  useEffect(() => {
    const t = setInterval(recarregar, INTERVALO_MS)
    window.addEventListener(EVENTO_NOVIDADE, recarregar)
    return () => { clearInterval(t); window.removeEventListener(EVENTO_NOVIDADE, recarregar) }
  }, [recarregar])
}

/** `colunas`: quantas das 12 colunas o quadro ocupa no computador. */
export function Cartao({ titulo, sub, canto, colunas, children }: {
  titulo: string; sub?: string; canto?: ReactNode; colunas: 4 | 8 | 12; children: ReactNode
}) {
  const id = `painel-${titulo.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`
  const largura = { 4: 'lg:col-span-4', 8: 'lg:col-span-8', 12: 'lg:col-span-12' }[colunas]
  return (
    <section aria-labelledby={id} className={`min-w-0 bg-white rounded-2xl border border-borda p-4 flex flex-col gap-3 ${largura}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <div>
          <h2 id={id} className="font-titulo font-bold text-xl uppercase">{titulo}</h2>
          {sub && <p className="text-sm text-suave">{sub}</p>}
        </div>
        {canto && <div className="text-sm font-semibold">{canto}</div>}
      </div>
      {children}
    </section>
  )
}

export function Ir({ para, children }: { para: string; children: ReactNode }) {
  return <Link className="underline font-semibold text-sm whitespace-nowrap min-h-11 lg:min-h-0 inline-flex items-center" to={para}>{children}</Link>
}

export function Fonte({ children }: { children: ReactNode }) {
  return <p className="text-sm text-suave mt-auto">{children}</p>
}

/** Número grande com rótulo em cima e detalhe embaixo. */
export function Numero({ rotulo, valor, detalhe, cor = '' }: { rotulo?: string; valor: ReactNode; detalhe?: ReactNode; cor?: string }) {
  return (
    <div className="flex flex-col">
      {rotulo && <span className="text-sm text-suave">{rotulo}</span>}
      <span className={`font-titulo font-bold text-3xl leading-tight ${cor}`}>{valor}</span>
      {detalhe && <span className="text-sm text-suave">{detalhe}</span>}
    </div>
  )
}

/** ▲ 6% / ▼ 3%. `bom`: para onde é bom ir. */
export function Variacao({ pct, bom }: { pct: number | null; bom: 'sobe' | 'desce' }) {
  if (pct == null) return null
  if (pct === 0) return <span className="text-sm font-semibold text-suave">igual</span>
  const positivo = (pct > 0) === (bom === 'sobe')
  return <span className={`font-texto text-sm font-semibold ${positivo ? 'text-verde' : 'text-erro'}`}>{pct > 0 ? '▲' : '▼'} {Math.abs(pct)}%</span>
}

/** Uma linha do que fazer: número, o que é, detalhe e o link da ação. */
export function Linha({ n, titulo, detalhe, para, acao, urgente }: {
  n: number; titulo: string; detalhe?: string; para?: string; acao?: string; urgente?: boolean
}) {
  return (
    <li className="flex items-center gap-3 border-b border-borda py-2 last:border-b-0">
      <span className={`shrink-0 min-w-8 h-8 px-2 rounded-full text-sm font-bold inline-flex items-center justify-center ${urgente ? 'bg-vermelho-fundo text-vermelho' : 'bg-laranja-fundo text-laranja'}`}>{n}</span>
      <span className="flex-1 min-w-0">
        <span className="block">{titulo}</span>
        {detalhe && <span className="block text-sm text-suave break-words">{detalhe}</span>}
      </span>
      {para && acao && <Ir para={para}>{acao}</Ir>}
    </li>
  )
}

export function Estado({ erro, erros, carregando }: { erro: string | null; erros?: string[]; carregando: boolean }) {
  if (erro) return <p role="alert" className="text-erro font-semibold">{erro}</p>
  if (carregando) return <p>Carregando…</p>
  if (erros?.length) return <p role="alert" className="text-erro text-sm">Parte do painel não carregou: {erros.join(' · ')}</p>
  return null
}
