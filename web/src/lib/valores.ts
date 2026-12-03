// Valores dos atendimentos nas telas do Carlos (planejamento e ficha). A van nunca usa este arquivo.
import { formatarReais } from './formatos'

/** Uma linha de `valores_atendimentos`: serviço que conta, com valor previsto ou gravado. */
export type ValorItem = {
  atendimento_id: string
  atendimento_item_id: string
  /** nulo = sem preço cadastrado */
  valor: number | null
  /** true depois de finalizado (valor gravado); false = previsto pelo preço vigente */
  gravado: boolean
  ajustado: boolean
  motivo: string | null
  valor_original: number | null
}

export type ResumoValor = {
  total: number
  semPreco: number
  gravado: boolean
  ajustado: boolean
  /** "R$ 120,00" ou "Previsto R$ 120,00" */
  texto: string
}

/** Soma os serviços de um atendimento. Sem nenhum serviço → nulo (nada a mostrar). */
export function resumirValores(itens: readonly ValorItem[] | undefined): ResumoValor | null {
  if (!itens || itens.length === 0) return null
  const total = itens.reduce((s, i) => s + (i.valor ?? 0), 0)
  const semPreco = itens.filter((i) => i.valor == null).length
  const gravado = itens.every((i) => i.gravado)
  const ajustado = itens.some((i) => i.ajustado)
  return { total, semPreco, gravado, ajustado, texto: `${gravado ? '' : 'Previsto '}${formatarReais(total)}` }
}

/** Agrupa as linhas por atendimento. */
export function agruparValores(linhas: readonly ValorItem[]): Map<string, ValorItem[]> {
  const m = new Map<string, ValorItem[]>()
  for (const l of linhas) {
    const lista = m.get(l.atendimento_id)
    if (lista) lista.push(l)
    else m.set(l.atendimento_id, [l])
  }
  return m
}
