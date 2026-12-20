import { COR_TIPO } from '../lib/coresCard'
import type { TipoCard } from '../lib/planejamento'

const ITENS: [TipoCard, string][] = [
  ['semanal', 'Semanal'], ['quinzenal', 'Quinzenal'], ['mensal', 'Mensal com dia fixo'],
  ['mensal_sem_dia', 'Mensal sem dia fixo'], ['pendencia', 'Pendências ou mudou de dia'],
  ['adiantado', 'Semanal adiantado'], ['avulso', 'Avulso'],
]

/** Legenda das cores dos cards da Agenda (Tata 20/12). */
export default function LegendaCores({ className = '' }: { className?: string }) {
  return (
    <ul aria-label="Legenda das cores" className={`flex flex-wrap gap-x-3 gap-y-1 text-xs text-suave ${className}`}>
      {ITENS.map(([tipo, texto]) => (
        <li key={tipo} className="inline-flex items-center gap-1">
          <span aria-hidden="true" className={`inline-block w-4 h-3 rounded border ${COR_TIPO[tipo].fundo}`} />
          {texto}
        </li>
      ))}
    </ul>
  )
}
