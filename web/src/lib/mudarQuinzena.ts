/**
 * Tata 29/12: mudar a quinzena escolhendo o dia pela rota. Para cada dia possível, olha as 3 primeiras datas da quinzena
 * nova e procura a van que já passa perto (mesma regra de proximidade das sugestões de encaixe). Só sugere.
 */
import { MOTIVO_PROXIMIDADE, proximidade, type Local, type Proximidade, type VanNoDia } from './capacidade'
import { somarDias } from './planejamento'

export const DATAS_NA_PREVISAO = 3
export type DataPrevista = { data: string; proximidade: Proximidade; motivo: string; cargaDepois: number; limite: number; cabe: boolean }
export type OpcaoQuinzena = { data: string; vanId: string; vanNome: string; datas: DataPrevista[]; perto: number; nota: number }

/** As vans possíveis para uma quinzena que começa em `data`, da melhor para a pior rota. */
export function vansDaQuinzena(opcoes: VanNoDia[], local: Local, cargaNova: number, limite: number, data: string, quantas = DATAS_NA_PREVISAO): OpcaoQuinzena[] {
  const datas = Array.from({ length: quantas }, (_, i) => somarDias(data, 14 * i))
  return opcoes.filter((o) => o.data === data).map((primeira) => {
    const previstas = datas.flatMap((d): DataPrevista[] => {
      const o = opcoes.find((x) => x.data === d && x.vanId === primeira.vanId)
      if (!o) return []
      const p = o.locais.reduce<Proximidade>((m, l) => Math.min(m, proximidade(local, l)) as Proximidade, 4)
      const lim = o.limite ?? limite
      const depois = Math.round((o.carga + cargaNova) * 10) / 10
      return [{ data: d, proximidade: p, motivo: MOTIVO_PROXIMIDADE[p], cargaDepois: depois, limite: lim, cabe: depois <= lim + 1e-9 }]
    })
    return {
      data, vanId: primeira.vanId, vanNome: primeira.vanNome, datas: previstas,
      perto: previstas.filter((d) => d.proximidade < 4).length,
      // sem vaga pesa mais do que longe; van fora do expediente numa das datas conta como longe
      nota: previstas.reduce((s, d) => s + d.proximidade + (d.cabe ? 0 : 20), 0) + (quantas - previstas.length) * 4,
    }
  }).sort((a, b) => a.nota - b.nota || a.datas[0].cargaDepois - b.datas[0].cargaDepois || a.vanNome.localeCompare(b.vanNome, 'pt-BR', { numeric: true }))
}

/** Os melhores dias (um por dia, com a melhor van dele) entre `datas`. */
export function melhoresDias(opcoes: VanNoDia[], local: Local, cargaNova: number, limite: number, datas: string[], max = 3, quantas = DATAS_NA_PREVISAO): OpcaoQuinzena[] {
  const todos = datas.flatMap((d) => vansDaQuinzena(opcoes, local, cargaNova, limite, d, quantas).slice(0, 1)).filter((o) => o.datas[0].cabe)
  // com algum dia perto, os de "lugar novo" nem aparecem: só atrapalhariam a rota
  return (todos.some((o) => o.perto) ? todos.filter((o) => o.perto) : todos)
    .sort((a, b) => a.nota - b.nota || a.data.localeCompare(b.data))
    .slice(0, max)
}

/** Posição (1 = primeiro) logo depois da parada mais próxima; sem ninguém perto, no fim. */
export function posicaoNaRota(locais: Local[], local: Local): number {
  let melhor: Proximidade = 4
  let pos = locais.length + 1
  locais.forEach((l, i) => {
    const p = proximidade(local, l)
    if (p < 4 && p <= melhor) { melhor = p; pos = i + 2 }
  })
  return pos
}
