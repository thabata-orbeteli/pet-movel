import type { DadosPonto } from '../dados/ponto'
import { juntarPendentes } from './ponto'
import type { ItemRotina } from './rotina'
import type { Pendente, SituacaoAtendimento } from './van'

/**
 * Lembretes do app da van (Tata 21/12): número de tarefas da Rotina sem "Feito", aviso no Caixa até a equipe tocar
 * "Conferi o caixa" e no Ponto até todos da escala marcarem a Saída. Quando a equipe toca "Iniciar" no último cliente
 * do dia (Tata 21/12) e ainda falta algo, aparece a faixa "Antes de ir embora". Só dentro do app, sem som.
 */
export type EntradaLembretes = {
  /** itens da Rotina (já com o que está a enviar); null = módulo desligado ou sem dados */
  rotina: ItemRotina[] | null
  /** caixa de hoje; null = ainda não foi aberto */
  caixa: { fechado_em: string | null; equipe_conferiu_em?: string | null } | null
  /** atendimentos de hoje; null = não deu para saber */
  atendimentos: { id: string; ordem: number | null; situacao: SituacaoAtendimento; hora_iniciado: string | null; hora_finalizado: string | null }[] | null
  /** null = sem aba Ponto (ou não deu para saber) */
  ponto: DadosPonto | null
  /** ações da fila ainda a enviar (o que a equipe tocou sem sinal já conta) */
  aEnviar: Pendente[]
}

export type Lembretes = {
  rotina: number
  caixa: boolean
  ponto: number
  /** o último cliente do dia (pela ordem, fora os cancelados) já foi iniciado */
  fimDoDia: boolean
}

export function calcularLembretes(e: EntradaLembretes): Lembretes {
  // Rotina: tudo o que ainda não tem "Feito" (inclui "Não feito", que continua na lista até ser feita)
  const rotina = (e.rotina ?? []).filter((i) => i.situacao !== 'feito').length

  const ativos = (e.atendimentos ?? []).filter((a) => a.situacao !== 'cancelado')
  const ultimo = ativos.reduce<(typeof ativos)[number] | null>((u, a) => (u && (u.ordem ?? 0) > (a.ordem ?? 0) ? u : a), null)
  const iniciando = new Set(e.aEnviar
    .filter((p) => p.funcao === 'finalizar_atendimento' || (p.funcao === 'registrar_evento' && p.args.p_tipo === 'iniciado'))
    .map((p) => String(p.args.p_atendimento ?? '')))
  const fimDoDia = !!ultimo && (!!ultimo.hora_iniciado || !!ultimo.hora_finalizado || ultimo.situacao === 'finalizado' || iniciando.has(ultimo.id))

  // Caixa: só cobra em dia com atendimento; some quando a conferência foi enviada (ou está guardada para enviar)
  const conferindo = e.aEnviar.some((p) => p.funcao === 'conferir_caixa_van')
  const caixa = ativos.length > 0 && !conferindo && !e.caixa?.equipe_conferiu_em && !e.caixa?.fechado_em

  // Ponto: quem está na escala desta van e ainda não marcou a Saída
  let ponto = 0
  if (e.ponto && !e.ponto.antigo) {
    const batidas = e.aEnviar.filter((p) => p.funcao === 'bater_ponto')
    for (const p of e.ponto.pessoas) {
      if (!p.na_escala) continue
      if (!juntarPendentes(e.ponto.hoje[p.id] ?? null, batidas, p.id).saida) ponto++
    }
  }
  return { rotina, caixa, ponto, fimDoDia }
}

/** Itens da faixa "Antes de ir embora" (vazia = não mostra). */
export function itensAntesDeIrEmbora(l: Lembretes): { para: string; texto: string }[] {
  if (!l.fimDoDia) return []
  const itens: { para: string; texto: string }[] = []
  if (l.caixa) itens.push({ para: '/van/caixa', texto: 'Conferir o caixa' })
  if (l.ponto) itens.push({ para: '/van/ponto', texto: l.ponto === 1 ? 'Marcar a saída' : `Marcar a saída (${l.ponto} pessoas)` })
  if (l.rotina) itens.push({ para: '/van/rotina', texto: l.rotina === 1 ? '1 tarefa da rotina' : `${l.rotina} tarefas da rotina` })
  return itens
}
