import Botao from './Botao'
import { somarDias } from '../lib/contasPagar'

/**
 * Dia para escolher o que ver, com setas (U112, padrão das telas): ‹ [dia 📅] ›. A seta anda 1 dia; tocar no meio abre o
 * calendário. `dia` = 'AAAA-MM-DD'. Campo de formulário (data de um lançamento) não usa este componente.
 */
export default function SeletorDia({ dia, onTrocar, min, max, rotulo = 'Dia' }: {
  dia: string; onTrocar: (dia: string) => void; min?: string; max?: string; rotulo?: string
}) {
  return (
    <div className="flex items-center gap-1">
      <Botao variante="discreto" className="min-w-11 px-0" aria-label="Dia anterior" disabled={!!min && dia <= min}
        onClick={() => onTrocar(somarDias(dia, -1))}>‹</Botao>
      <input type="date" className="campo" aria-label={rotulo} value={dia} min={min} max={max}
        onChange={(e) => { if (e.target.value) onTrocar(e.target.value) }} />
      <Botao variante="discreto" className="min-w-11 px-0" aria-label="Próximo dia" disabled={!!max && dia >= max}
        onClick={() => onTrocar(somarDias(dia, 1))}>›</Botao>
    </div>
  )
}
