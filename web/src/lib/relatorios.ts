/** Contas da tela Relatórios (T77). */
import { formatarReais } from './formatos'
import type { LinhaPrestador } from '../dados/relatorios'

export type Variacao = { texto: string; sinal: 1 | 0 | -1 }

/**
 * Diferença para o mês anterior, com sinal: "+ R$ 235,00", "− 3", "igual". Nulo quando um dos dois meses não tem o
 * número (ex.: em aberto de mês sem faturas).
 */
export function variacao(atual: number | null, anterior: number | null, reais: boolean): Variacao | null {
  if (atual === null || anterior === null) return null
  const dif = Math.round((atual - anterior) * 100) / 100
  if (dif === 0) return { texto: 'igual', sinal: 0 }
  const abs = Math.abs(dif)
  const valor = reais ? formatarReais(abs) : abs.toLocaleString('pt-BR')
  return { texto: `${dif > 0 ? '+' : '−'} ${valor}`, sinal: dif > 0 ? 1 : -1 }
}

export type ColunaPrestador = 'nome' | 'dias' | 'pets' | 'pets_por_dia' | 'intervalo_min' | 'espera_entregar_min'
  | 'espera_buscar_min' | 'tempo_servico_min' | 'tosas' | 'problemas'

/** Ordena por uma coluna; vazios sempre no fim; empate pelo nome. */
export function ordenarPrestadores(linhas: LinhaPrestador[], coluna: ColunaPrestador, crescente: boolean): LinhaPrestador[] {
  return [...linhas].sort((a, b) => {
    if (coluna === 'nome') return (crescente ? 1 : -1) * a.nome.localeCompare(b.nome, 'pt-BR')
    const x = a[coluna]
    const y = b[coluna]
    if (x === null && y === null) return a.nome.localeCompare(b.nome, 'pt-BR')
    if (x === null) return 1
    if (y === null) return -1
    return (crescente ? x - y : y - x) || a.nome.localeCompare(b.nome, 'pt-BR')
  })
}

/** "48 min" / "—" */
export const minutos = (m: number | null | undefined) => (m === null || m === undefined ? '—' : `${m} min`)
