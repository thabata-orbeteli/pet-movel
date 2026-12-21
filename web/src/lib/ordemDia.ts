/**
 * U89 (resto da U82, Tata 21/12): ordem sugerida das paradas de uma van e sugestão de passar um atendimento para
 * outra van do mesmo dia que já vai ao mesmo lugar. Só sugere: nada grava sem "Aceitar".
 */
import { cargaItens, proximidade, MOTIVO_PROXIMIDADE, type Local, type Pesos, type Proximidade } from './capacidade'
import type { AtendimentoDia } from './planejamento'

type Atd = Pick<AtendimentoDia, 'id' | 'van_id' | 'ordem' | 'situacao' | 'janela_inicio' | 'janela_fim' | 'itens'> & {
  cliente: Pick<AtendimentoDia['cliente'], 'nome' | 'bairro' | 'restricao_horario' | 'condominio'>
}

const norm = (s: string | null | undefined) =>
  (s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase()

/** "08:00" / "08:00:00" → minutos */
const minutos = (h: string | null | undefined): number | null => {
  const m = /^(\d{1,2}):(\d{2})/.exec(h ?? '')
  return m ? Number(m[1]) * 60 + Number(m[2]) : null
}

/**
 * Restrição de horário escrita no cadastro: "a partir das 13h" (não antes de) e "pronto até 11h" / "até 11h30"
 * (terminar até). Texto que não segue esse jeito é ignorado.
 */
export function lerRestricao(texto: string | null | undefined): { desde: number | null; ate: number | null } {
  const t = norm(texto)
  const hora = (h: string, m?: string) => Number(h) * 60 + (m ? Number(m) : 0)
  const desde = /a partir d[ao]s?\s*(\d{1,2})\s*(?:h|:)\s*(\d{2})?/.exec(t)
  const ate = /ate\s*(?:as\s*)?(\d{1,2})\s*(?:h|:)\s*(\d{2})?/.exec(t)
  return { desde: desde ? hora(desde[1], desde[2]) : null, ate: ate ? hora(ate[1], ate[2]) : null }
}

/** Horário em que a parada pode começar e até quando precisa sair (janela do atendimento + restrição do cliente). */
export function horarioDaParada(a: Atd): { desde: number; ate: number } {
  const r = lerRestricao(a.cliente.restricao_horario)
  const desde = Math.max(minutos(a.janela_inicio) ?? 0, r.desde ?? 0)
  const fins = [minutos(a.janela_fim), r.ate].filter((x): x is number => x != null)
  return { desde, ate: fins.length ? Math.min(...fins) : 24 * 60 }
}

export function localDoAtendimento(a: Atd): Local {
  const c = a.cliente.condominio
  return { condominioId: c?.id ?? null, complexo: c?.complexo ?? null, bairro: c?.bairro ?? a.cliente.bairro ?? null, cep: null }
}

/**
 * Ordem sugerida da lista (ativos) de uma van: o que já começou ou terminou fica no topo como está; o resto se agrupa
 * por região (complexo, senão bairro) e por condomínio, e cada grupo vai na ordem do prazo mais cedo (janela "até"),
 * depois do horário de início, depois da ordem de hoje. Devolve os ids na ordem nova.
 */
export function ordemSugerida(ativos: Atd[]): string[] {
  const porOrdem = [...ativos].sort((a, b) => a.ordem - b.ordem || a.id.localeCompare(b.id))
  const fixos = porOrdem.filter((a) => a.situacao !== 'agendado')
  const livres = porOrdem.filter((a) => a.situacao === 'agendado')
  const pos = new Map(porOrdem.map((a, i) => [a.id, i]))
  const h = new Map(livres.map((a) => [a.id, horarioDaParada(a)]))
  const chave = (a: Atd) => {
    const l = localDoAtendimento(a)
    const regiao = norm(l.complexo) || norm(l.bairro) || `so:${a.id}`
    return { regiao, cond: l.condominioId ?? `so:${a.id}` }
  }
  type Grupo = { itens: Atd[]; ate: number; desde: number; primeiro: number }
  const resumir = (itens: Atd[]): Grupo => ({
    itens,
    ate: Math.min(...itens.map((a) => h.get(a.id)!.ate)),
    desde: Math.min(...itens.map((a) => h.get(a.id)!.desde)),
    primeiro: Math.min(...itens.map((a) => pos.get(a.id)!)),
  })
  const cmp = (x: Grupo, y: Grupo) => x.ate - y.ate || x.desde - y.desde || x.primeiro - y.primeiro
  const agrupar = (lista: Atd[], k: (a: Atd) => string) => {
    const m = new Map<string, Atd[]>()
    for (const a of lista) m.set(k(a), [...(m.get(k(a)) ?? []), a])
    return [...m.values()].map(resumir).sort(cmp)
  }
  const saida: string[] = fixos.map((a) => a.id)
  for (const regiao of agrupar(livres, (a) => chave(a).regiao)) {
    for (const cond of agrupar(regiao.itens, (a) => chave(a).cond)) {
      for (const a of agrupar(cond.itens, (x) => x.id)) saida.push(a.itens[0].id)
    }
  }
  return saida
}

// ---------------------------------------------------------------- troca entre vans

export type SugestaoTroca = {
  atendimentoId: string
  cliente: string
  deVan: string
  paraVan: string
  /** posição na tela da van de destino (logo depois de quem está no mesmo lugar) */
  posicaoNaTela: number
  motivo: string
  cargaDepois: number
  limiteVan: number
}

/**
 * Atendimento ainda não começado que, na van dele, fica longe de todos, enquanto outra van do mesmo dia (com equipe
 * na escala, quando a escala já foi lançada) vai ao mesmo condomínio, complexo ou bairro e tem vaga no limite.
 * No máximo uma sugestão por atendimento (a van mais perto; empate: a mais vazia).
 */
export function sugerirTrocas(args: {
  vans: { id: string; nome: string; limite_pets?: number | null }[]
  atendimentos: Atd[]
  escala: { van_id: string }[]
  limite: number
  pesos: Pesos
}): SugestaoTroca[] {
  const ativos = args.atendimentos.filter((a) => a.situacao !== 'cancelado')
  const comEquipe = new Set(args.escala.map((e) => e.van_id))
  const vans = args.vans.filter((v) => !comEquipe.size || comEquipe.has(v.id))
  const carga = (a: Atd) => cargaItens(a.itens.map((i) => ({ pet: i.pet.id, servico: i.servico.id })), args.pesos)
  const cargaVan = new Map(args.vans.map((v) => [v.id, ativos.filter((a) => a.van_id === v.id).reduce((s, a) => s + carga(a), 0)]))
  const nomeVan = new Map(args.vans.map((v) => [v.id, v.nome]))
  const melhor = (a: Atd, vanId: string): { p: Proximidade; ultimo: number } => {
    const daVan = ativos.filter((x) => x.van_id === vanId && x.id !== a.id).sort((x, y) => x.ordem - y.ordem || x.id.localeCompare(y.id))
    let p: Proximidade = 4
    let ultimo = -1
    daVan.forEach((x, i) => {
      const q = proximidade(localDoAtendimento(a), localDoAtendimento(x))
      if (q < p) { p = q; ultimo = i } else if (q === p && q < 4) ultimo = i
    })
    return { p, ultimo }
  }
  const saida: SugestaoTroca[] = []
  for (const a of ativos) {
    if (a.situacao !== 'agendado') continue
    const aqui = melhor(a, a.van_id).p
    const c = carga(a)
    let escolhida: { van: string; p: Proximidade; ultimo: number } | null = null
    for (const v of vans) {
      if (v.id === a.van_id) continue
      const m = melhor(a, v.id)
      if (m.p > 2 || m.p >= aqui) continue
      if ((cargaVan.get(v.id) ?? 0) + c > (v.limite_pets ?? args.limite) + 1e-9) continue
      if (!escolhida || m.p < escolhida.p || (m.p === escolhida.p && (cargaVan.get(v.id) ?? 0) < (cargaVan.get(escolhida.van) ?? 0))) {
        escolhida = { van: v.id, p: m.p, ultimo: m.ultimo }
      }
    }
    if (!escolhida) continue
    saida.push({
      atendimentoId: a.id,
      cliente: a.cliente.nome,
      deVan: a.van_id,
      paraVan: escolhida.van,
      posicaoNaTela: escolhida.ultimo + 2,
      motivo: `${nomeVan.get(escolhida.van)} ${MOTIVO_PROXIMIDADE[escolhida.p]}`,
      cargaDepois: Math.round(((cargaVan.get(escolhida.van) ?? 0) + c) * 10) / 10,
      limiteVan: vans.find((v) => v.id === escolhida!.van)?.limite_pets ?? args.limite,
    })
  }
  return saida
}
