/**
 * Respostas do banco que a equipe da van precisa ver (R37): valor diferente, recebimento a conferir,
 * movimento depois do fechamento do caixa e toque em conflito com a agenda. A fila apaga a ação ao
 * entregar; a resposta fica guardada no celular até a equipe tocar "Ok", em qualquer aba do app.
 */
import { formatarReais } from './formatos'
import { guardarLista, lerLista, type Acao } from './fila'
import { oResponsavel, OResponsavel, aoResponsavel, peloResponsavel } from './empresa'

export type RespostaVan = { id: string; texto: string; hora: string }

export const CHAVE_RESPOSTAS = 'respostas-van'

const caixaFechado = () => `O caixa do dia já tinha sido fechado ${peloResponsavel()}. O lançamento foi guardado e ele foi avisado.`

/** Texto para a equipe, ou null quando a resposta não precisa de aviso. Nunca mostra preço de serviço. */
export function textoDaResposta(acao: Pick<Acao, 'funcao' | 'args'>, resposta: unknown, aviso?: string): string | null {
  const principal = textoPrincipal(acao, resposta)
  const foto = aviso !== 'foto_nao_enviada' ? null
    : acao.funcao === 'anexar_foto_atendimento'
      ? 'Uma foto da observação não foi enviada. Se precisar, tire outra em Avisar › Observação.'
      : `A foto do cupom não foi enviada: o gasto foi guardado sem ela. Mostre o cupom ${aoResponsavel()}.`
  return [principal, foto].filter(Boolean).join(' ') || null
}

function textoPrincipal(acao: Pick<Acao, 'funcao' | 'args'>, resposta: unknown): string | null {
  if (acao.funcao === 'registrar_recebimento') {
    const r = resposta as { resultado?: string; esperado?: number } | null
    if (r?.resultado === 'diferente' && r.esperado !== undefined) {
      return `Valor diferente: esperado ${formatarReais(Number(r.esperado))}, recebido ${formatarReais(Number(acao.args.p_valor))}. ${OResponsavel()} foi avisado.`
    }
    if (r?.resultado === 'conferir') return `Recebimento guardado. ${OResponsavel()} vai conferir o valor.`
    if (r?.resultado === 'apos_fechamento' || r?.resultado === 'recusado') return caixaFechado()
    return null
  }
  if ((acao.funcao === 'registrar_gasto' || acao.funcao === 'registrar_vale' || acao.funcao === 'registrar_dinheiro_carlos')
      && (resposta === 'apos_fechamento' || resposta === 'recusado')) {
    return caixaFechado()
  }
  if (acao.funcao === 'conferir_caixa_van' && resposta === 'diferente') {
    return `O dinheiro contado não bateu com o calculado. O caixa ficou aberto e ${oResponsavel()} foi avisado para revisar.`
  }
  if (acao.funcao === 'conferir_caixa_van' && resposta === 'bateu') return 'Bateu. O caixa do dia foi fechado.'
  if ((acao.funcao === 'registrar_evento' || acao.funcao === 'finalizar_atendimento') && resposta === 'conflito') {
    return `Um toque não bateu com a agenda (atendimento mudado ou cancelado). Ficou guardado e ${oResponsavel()} foi avisado.`
  }
  return null
}

export async function lerRespostas(fabrica?: IDBFactory): Promise<RespostaVan[]> {
  try {
    return (await lerLista<RespostaVan[]>(CHAVE_RESPOSTAS, fabrica))?.dados ?? []
  } catch {
    return []
  }
}

export async function guardarRespostas(lista: RespostaVan[], fabrica?: IDBFactory): Promise<void> {
  try {
    await guardarLista(CHAVE_RESPOSTAS, lista, fabrica)
  } catch {
    // sem IndexedDB: a mensagem continua na tela até recarregar
  }
}

let corrente: Promise<unknown> = Promise.resolve()

/** Lê, muda e grava em fila (duas entregas seguidas não se sobrescrevem). Devolve a lista gravada. */
export function alterarRespostas(mudar: (lista: RespostaVan[]) => RespostaVan[], fabrica?: IDBFactory): Promise<RespostaVan[]> {
  const feito = corrente.then(async () => {
    const nova = mudar(await lerRespostas(fabrica))
    await guardarRespostas(nova, fabrica)
    return nova
  })
  corrente = feito.catch(() => undefined)
  return feito
}
