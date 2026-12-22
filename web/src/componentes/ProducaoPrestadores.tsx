import { useMemo, useState } from 'react'
import type { LinhaPrestador } from '../dados/relatorios'
import { MIN_DIAS_CLASSIFICAR, minutos, ordenarPrestadores, poucosDias, type ColunaPrestador } from '../lib/relatorios'
import ComoCalcula from './ComoCalcula'

const COLUNAS_PRESTADOR: [ColunaPrestador, string][] = [
  ['nome', 'Prestador'], ['dias', 'Dias'], ['pets', 'Pets'], ['pets_por_dia', 'Pets por dia'],
  ['intervalo_min', 'Intervalo entre finalizações'], ['tempo_servico_min', 'Tempo de serviço'], ['tosas', 'Tosas'],
  ['problemas', 'Recados de problema'],
]

/** Só quem dá banho e tosa (Thábata 16/12); o motorista aparece em Duplas. */
export function soQuemDaBanho(linhas: LinhaPrestador[]): LinhaPrestador[] {
  return linhas.filter((l) => l.funcao !== 'motorista')
}

export default function ProducaoPrestadores({ linhas }: { linhas: LinhaPrestador[] }) {
  // classificação por pets por dia (Thábata 19/12): quem veio poucos dias fica no fim
  const [coluna, setColuna] = useState<ColunaPrestador>('pets_por_dia')
  const [crescente, setCrescente] = useState(false)
  const ordenadas = useMemo(() => ordenarPrestadores(linhas, coluna, crescente), [linhas, coluna, crescente])
  if (linhas.length === 0) return <p className="text-suave">Ninguém na escala neste mês.</p>
  function ordenar(c: ColunaPrestador) {
    if (c === coluna) setCrescente(!crescente)
    else { setColuna(c); setCrescente(c === 'nome') }
  }
  return (
    <>
      <div className="overflow-x-auto rolagem">
        <table className="w-full text-sm" aria-label="O que cada um fez">
          <thead>
            <tr className="text-left border-b border-borda">
              {COLUNAS_PRESTADOR.map(([c, rot]) => (
                <th key={c} className="py-1 pr-2" aria-sort={c === coluna ? (crescente ? 'ascending' : 'descending') : 'none'}>
                  <button type="button" className="min-h-11 font-semibold text-left" onClick={() => ordenar(c)}>
                    {rot}{c === coluna ? (crescente ? ' ▲' : ' ▼') : ''}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ordenadas.map((p) => (
              <tr key={p.prestador_id} className="border-b border-borda">
                <th scope="row" className="py-2 pr-2 text-left">{p.nome}</th>
                <td className="py-2 pr-2">{p.dias}</td>
                <td className="py-2 pr-2">{p.pets}</td>
                <td className="py-2 pr-2">
                  {p.pets_por_dia === null ? '—' : p.pets_por_dia.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}
                  {p.pets_por_dia !== null && <span className="block text-xs text-suave">em {p.dias} {p.dias === 1 ? 'dia' : 'dias'}</span>}
                  {poucosDias(p) && <span className="block text-xs font-semibold">poucos dias</span>}
                </td>
                <td className="py-2 pr-2">{minutos(p.intervalo_min)}</td>
                <td className="py-2 pr-2">
                  {p.funcao === 'motorista' ? '—' : `${minutos(p.tempo_servico_min)} (em ${p.tempo_servico_n ?? 0} de ${p.atendimentos})`}
                </td>
                <td className="py-2 pr-2">{p.tosas || '—'}</td>
                <td className="py-2 pr-2">{p.problemas}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-sm text-suave">
        Ordenado por pets por dia; quem veio menos de {MIN_DIAS_CLASSIFICAR} dias fica no fim. Toque no título da coluna para ordenar.
      </p>
      <ComoCalcula>
        Pela escala do dia. Pets por dia compara quem veio mais dias com quem veio menos; quem veio menos de{' '}
        {MIN_DIAS_CLASSIFICAR} dias no mês fica no fim, marcado "poucos dias". Tempo de serviço do "Iniciado" ao
        "Finalizado", só nos atendimentos com os dois toques.
      </ComoCalcula>
    </>
  )
}
