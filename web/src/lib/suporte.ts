import { useSyncExternalStore } from 'react'
import { demoraPassou, emAlerta, type AtendimentoDia } from './planejamento'

/**
 * Suporte da van (Thábata 19/12, item 9): o que toca som e aparece em qualquer tela do admin até o Carlos marcar
 * "Visto": "Avisar o Carlos", "Problema" na finalização, pedido de zona azul, espera que passou do tempo, pedido da
 * equipe e os avisos com prioridade.
 */
export type Novidade = { chave: string; texto: string; tipo: string; atendimentoId?: string | null }

/** O que a conferida do minuto lê de cada atendimento de hoje. */
export type AtendimentoSuporte = Pick<AtendimentoDia,
  'id' | 'data' | 'van_id' | 'situacao' | 'hora_no_local' | 'hora_iniciado' | 'hora_finalizado' | 'hora_entregue' | 'alerta_em' | 'alerta_motivo' | 'recado_equipe' | 'recado_problema'
> & { van: string; cliente: string }

/** "Problema" da finalização: avisa se chegou nas últimas 2 horas (abrir o app à noite não toca o da manhã). */
export const PROBLEMA_RECENTE_MS = 2 * 60 * 60 * 1000

export const chaveAvisar = (id: string, alertaEm: string) => `alerta-${id}-${alertaEm}`
export const chaveProblema = (id: string) => `problema-${id}`
export const chaveEspera = (id: string, alertaEm: string) => `demora-${id}-${alertaEm}`

/**
 * Conferida a cada minuto dos atendimentos de hoje (vale também se o tempo real cair com a aba em segundo plano):
 * pedido "Avisar o Carlos" ainda em aberto, "Cliente demorando" acima do "Alerta de espera" e "Problema" recente.
 */
export function suporteDosAtendimentos(lista: AtendimentoSuporte[], minutos: number, agora: number): Novidade[] {
  const comoDia = lista as unknown as AtendimentoDia[]
  const porVan = new Map<string, AtendimentoDia[]>()
  for (const a of comoDia) porVan.set(a.van_id, [...(porVan.get(a.van_id) ?? []), a])
  const saida: Novidade[] = []
  lista.forEach((a, i) => {
    const d = comoDia[i]
    const daVan = porVan.get(a.van_id) ?? []
    const quem = `${a.van} · ${a.cliente}`
    if (a.alerta_em && emAlerta(d, daVan)) {
      saida.push({ chave: chaveAvisar(a.id, a.alerta_em), tipo: 'avisar_carlos', atendimentoId: a.id,
        texto: `${quem}: a van pediu para avisar (${a.alerta_motivo ?? 'sem motivo escrito'}).` })
      // passou do "Alerta de espera" depois do "Cliente demorando": avisa de novo (Tata 19/12)
      const passou = demoraPassou(d, daVan, minutos, agora)
      if (passou !== null) saida.push({ chave: chaveEspera(a.id, a.alerta_em), tipo: 'espera', atendimentoId: a.id,
        texto: `${quem}: ${(a.alerta_motivo ?? '').toLocaleLowerCase('pt-BR')} há ${passou} min.` })
    }
    if (a.recado_problema && a.hora_finalizado && agora - new Date(a.hora_finalizado).getTime() < PROBLEMA_RECENTE_MS) {
      saida.push({ chave: chaveProblema(a.id), tipo: 'problema', atendimentoId: a.id,
        texto: `${quem}: Problema${a.recado_equipe ? `: ${a.recado_equipe}` : ' (a equipe não deixou recado)'}.` })
    }
  })
  return saida
}

// ---------------------------------------------------------------- avisos em aberto (compartilhados entre as telas)

const CHAVE_VISTOS = 'suporte-vistos'
/** Guardado no navegador por 2 dias: recarregar a página não toca de novo o que já foi visto. */
const GUARDAR_VISTOS_MS = 2 * 24 * 60 * 60 * 1000

function lerVistos(): Record<string, number> {
  try { return JSON.parse(localStorage.getItem(CHAVE_VISTOS) ?? '{}') as Record<string, number> } catch { return {} }
}
function guardarVistos(v: Record<string, number>) {
  const limite = Date.now() - GUARDAR_VISTOS_MS
  const limpo = Object.fromEntries(Object.entries(v).filter(([, t]) => t > limite))
  try { localStorage.setItem(CHAVE_VISTOS, JSON.stringify(limpo)) } catch { /* sem armazenamento: vale até recarregar */ }
}

let abertos: Novidade[] = []
const ouvintes = new Set<() => void>()
function mudou(nova: Novidade[]) {
  abertos = nova
  for (const o of ouvintes) o()
}

/** Junta o que chegou; devolve só o que é novo (nem aberto, nem já visto). */
export function adicionarSuporte(lista: Novidade[]): Novidade[] {
  const vistos = lerVistos()
  const novas = lista.filter((n) => !vistos[n.chave] && !abertos.some((x) => x.chave === n.chave))
  if (novas.length) mudou([...novas, ...abertos])
  return novas
}

/** "Visto": um atendimento (cartão da Agenda) ou tudo (faixa). */
export function marcarSuporteVisto(atendimentoId?: string): void {
  const sai = atendimentoId ? abertos.filter((n) => n.atendimentoId === atendimentoId) : abertos
  if (!sai.length) return
  const vistos = lerVistos()
  for (const n of sai) vistos[n.chave] = Date.now()
  guardarVistos(vistos)
  mudou(abertos.filter((n) => !sai.includes(n)))
}

export function useSuporteAberto(): Novidade[] {
  return useSyncExternalStore((o) => { ouvintes.add(o); return () => { ouvintes.delete(o) } }, () => abertos)
}

/** Só para os testes. */
export function limparSuporte(): void {
  abertos = []
  try { localStorage.removeItem(CHAVE_VISTOS) } catch { /* nada */ }
}

// ---------------------------------------------------------------- resposta do Carlos (Tata 19/12)

/** Frases prontas da resposta, conforme o que a van pediu; "Escrever resposta" é sempre possível. */
export function respostasSuporte(motivo: string | null | undefined, zonaAzul: boolean): string[] {
  if (zonaAzul) return ['Ligado']
  const m = (motivo ?? '').toLocaleLowerCase('pt-BR')
  if (m.startsWith('ninguém para receber')) return ['Liguei, alguém está indo buscar', 'Leva o pet na van, entrego depois']
  if (m.startsWith('cliente')) {
    return ['Liguei, o cliente está descendo', 'Não atende, tentem tocar', 'Podem ir para o próximo, volta depois', 'Atendimento cancelado']
  }
  return ['Estou vendo, já retorno', 'Resolvido']
}
