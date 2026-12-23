import { useSyncExternalStore } from 'react'
import { opcaoDoAviso, type TipoAvisoVan } from './avisosVan'
import { demoraPassou, emAlerta, type AtendimentoDia } from './planejamento'

/**
 * Avisos da van (Thábata 19 e 23/12): o que aparece em qualquer tela do admin até o Carlos responder ou marcar
 * "Visto": "Chamar o cliente", "Zona azul" (com som), "Observação" (sem som) e a espera que passou do tempo.
 */
export type Novidade = { chave: string; texto: string; tipo: string; atendimentoId?: string | null }

/** O que a conferida do minuto lê de cada atendimento de hoje. */
export type AtendimentoSuporte = Pick<AtendimentoDia,
  'id' | 'data' | 'van_id' | 'situacao' | 'hora_no_local' | 'hora_iniciado' | 'hora_finalizado' | 'hora_entregue' | 'alerta_em' | 'alerta_motivo' | 'alerta_respondido_em' | 'recado_equipe' | 'recado_problema'
> & { van: string; cliente: string }

/** "Problema" da finalização: avisa se chegou nas últimas 2 horas (abrir o app à noite não toca o da manhã). */
export const PROBLEMA_RECENTE_MS = 2 * 60 * 60 * 1000

export const chaveAvisar = (id: string, alertaEm: string) => `alerta-${id}-${alertaEm}`
export const chaveAviso = (id: string) => `aviso-${id}`
export const chaveProblema = (id: string) => `problema-${id}`
export const chaveEspera = (id: string, alertaEm: string) => `demora-${id}-${alertaEm}`

/** Some quando o Carlos responde o "Chamar o cliente" do atendimento. */
export const pedidoRespondido = (n: Novidade) => opcaoDoAviso(n.tipo)?.tipo === 'chamar_cliente'

/**
 * Conferida a cada minuto dos atendimentos de hoje (vale também se o tempo real cair com a aba em segundo plano):
 * "Chamar o cliente" ainda em aberto, a espera acima do "Alerta de espera" e "Problema" recente.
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
        texto: `${quem}: ${a.alerta_motivo ?? 'a van pediu para avisar'}.` })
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

/** Junta o que chegou; devolve só o que é novo (nem aberto, nem já visto). O que já estava aberto só troca o texto. */
export function adicionarSuporte(lista: Novidade[]): Novidade[] {
  const vistos = lerVistos()
  const novas = lista.filter((n) => !vistos[n.chave] && !abertos.some((x) => x.chave === n.chave))
  const texto = new Map(lista.map((n) => [n.chave, n.texto]))
  const trocou = abertos.some((x) => texto.has(x.chave) && texto.get(x.chave) !== x.texto)
  if (novas.length || trocou) mudou([...novas, ...abertos.map((x) => ({ ...x, texto: texto.get(x.chave) ?? x.texto }))])
  return novas
}

/** O que está aberto agora (para a conferida saber o que já estava lá antes de perguntar ao banco). */
export const suporteAberto = (): Novidade[] => abertos

/** "Visto": um atendimento (cartão da Agenda; com `tipo`, só aquele pedido) ou tudo (faixa). */
export function marcarSuporteVisto(atendimentoId?: string, tipo?: TipoAvisoVan): void {
  fecharSuporte((n) => (!atendimentoId || n.atendimentoId === atendimentoId) && (!tipo || opcaoDoAviso(n.tipo)?.tipo === tipo))
}

/** Tira da faixa o que já foi visto ou respondido (aqui ou em outro aparelho). */
export function fecharSuporte(fechar: (n: Novidade) => boolean): void {
  const sai = abertos.filter(fechar)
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
