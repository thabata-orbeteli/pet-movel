import type { ReactNode } from 'react'
import BotaoPlanilha from './BotaoPlanilha'
import type { Aba } from '../lib/planilha'

/** Bloco de um relatório (tela Relatórios): título, botão da planilha e conteúdo. */
export default function Secao({ titulo, children, planilha }: { titulo: string; children: ReactNode; planilha?: { mes: string; abas: () => Aba[] } }) {
  const id = `sec-${titulo.toLowerCase().replace(/\W+/g, '-')}`
  return (
    <section aria-labelledby={id} className="bg-white rounded-2xl border border-borda p-4 flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={id} className="font-titulo font-bold text-2xl uppercase">{titulo}</h2>
        {planilha && <BotaoPlanilha relatorio={`Relatório ${titulo}`} mes={planilha.mes} abas={planilha.abas} />}
      </div>
      {children}
    </section>
  )
}
