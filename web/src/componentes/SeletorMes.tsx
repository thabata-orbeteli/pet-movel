import Botao from './Botao'
import { somarMeses } from '../lib/fechamento'

/** Mês para escolher o que ver, com setas (padrão das telas): ‹ [mês] ›. `mes` = 'AAAA-MM-01'; devolve no mesmo formato. `max` = último mês que dá para escolher. */
export default function SeletorMes({ mes, onTrocar, max }: { mes: string; onTrocar: (mes: string) => void; max?: string }) {
  return (
    <div className="flex items-center gap-1">
      <Botao variante="discreto" className="min-w-11 px-0" aria-label="Mês anterior" onClick={() => onTrocar(somarMeses(mes, -1))}>‹</Botao>
      <input type="month" className="campo" aria-label="Mês" value={mes.slice(0, 7)} max={max?.slice(0, 7)}
        onChange={(e) => { if (e.target.value) onTrocar(`${e.target.value}-01`) }} />
      <Botao variante="discreto" className="min-w-11 px-0" aria-label="Próximo mês" disabled={!!max && mes >= max} onClick={() => onTrocar(somarMeses(mes, 1))}>›</Botao>
    </div>
  )
}
