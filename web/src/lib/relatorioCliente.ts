/**
 * Relatório por cliente (Thábata 19/12/2026): digita o nome e vê os atendimentos, discriminados e separados por mês.
 * Só admin (tem valores); não vai para o cliente.
 */
import type { AtendimentoCliente } from '../dados/valores'
import { rotuloMes } from './fechamento'
import { descreverItens } from './planejamento'
import type { Aba, Celula } from './planilha'
import { resumirValores, type ValorItem } from './valores'

export const SITUACAO_ATENDIMENTO: Record<string, string> = {
  agendado: 'agendado', em_andamento: 'em andamento', finalizado: 'finalizado', cancelado: 'cancelado',
}

export type LinhaCliente = {
  id: string
  data: string
  van: string
  situacao: string
  servicos: string
  /** nulo = cancelado ou sem serviço */
  valor: number | null
  /** valor pelo preço vigente (ainda não finalizado) */
  previsto: boolean
  semPreco: number
}
export type MesCliente = {
  mes: string
  rotulo: string
  linhas: LinhaCliente[]
  /** sem os cancelados */
  atendimentos: number
  finalizados: number
  total: number
}

/** Um grupo por mês, do mais recente para o mais antigo; dentro do mês, por data. */
export function agruparPorMes(lista: AtendimentoCliente[], valores: Map<string, ValorItem[]>): MesCliente[] {
  const meses = new Map<string, MesCliente>()
  for (const a of [...lista].sort((x, y) => x.data.localeCompare(y.data))) {
    const mes = a.data.slice(0, 7)
    let g = meses.get(mes)
    if (!g) {
      g = { mes, rotulo: rotuloMes(`${mes}-01`), linhas: [], atendimentos: 0, finalizados: 0, total: 0 }
      meses.set(mes, g)
    }
    const cancelado = a.situacao === 'cancelado'
    const r = cancelado ? null : resumirValores(valores.get(a.id))
    g.linhas.push({
      id: a.id, data: a.data, van: a.van?.nome ?? '', situacao: SITUACAO_ATENDIMENTO[a.situacao] ?? a.situacao,
      servicos: descreverItens(a.itens), valor: r ? r.total : null, previsto: r ? !r.gravado : false, semPreco: r?.semPreco ?? 0,
    })
    if (!cancelado) {
      g.atendimentos += 1
      if (a.situacao === 'finalizado') g.finalizados += 1
      g.total = Math.round((g.total + (r?.total ?? 0)) * 100) / 100
    }
  }
  return [...meses.values()].sort((a, b) => b.mes.localeCompare(a.mes))
}

const dataBr = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`

export function abasCliente(nome: string, meses: MesCliente[]): Aba[] {
  const v = (n: number | null): Celula => (n === null ? null : { reais: n })
  return [
    {
      nome: 'Por mês',
      colunas: ['Cliente', 'Mês', 'Atendimentos', 'Finalizados', 'Valor'],
      linhas: meses.map((m) => [nome, m.rotulo, m.atendimentos, m.finalizados, v(m.total)]),
    },
    {
      nome: 'Atendimentos',
      colunas: ['Cliente', 'Mês', 'Data', 'Van', 'Situação', 'Serviços', 'Valor', 'Obs.'],
      linhas: meses.flatMap((m) => m.linhas.map((l) => [nome, m.rotulo, dataBr(l.data), l.van, l.situacao, l.servicos, v(l.valor),
        [l.previsto ? 'previsto' : '', l.semPreco ? `${l.semPreco} sem preço` : ''].filter(Boolean).join('; ')])),
    },
  ]
}
