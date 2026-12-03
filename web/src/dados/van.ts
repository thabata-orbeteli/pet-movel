import { mensagemErro } from '../lib/erros'
import { guardarLista, lerLista } from '../lib/fila'
import { supabase } from '../lib/supabase'
import type { AtendimentoVan, ContatoVan, ListaDia } from '../lib/van'

// Só o que a equipe precisa: nenhum valor em dinheiro, nenhum telefone.
const CAMPOS = `id, ordem, situacao, janela_inicio, janela_fim, hora_no_local, hora_iniciado, hora_finalizado, hora_entregue,
  cliente(id, nome, torre, apto, rua, numero, bairro, cidade, restricao_horario, recado_equipe,
          condominio(id, nome, rua, numero, bairro, cidade)),
  itens:atendimento_item(id, pet_id, feito, g, origem, pet(nome, observacoes, raca(nome)), servico(nome))`

const chave = (vanId: string, data: string) => `lista:${vanId}:${data}`

/**
 * Lista do dia da van. Com sinal: busca no banco e guarda no celular. Sem sinal (ou banco fora):
 * devolve a lista guardada, marcada como "sem sinal". Sem nada guardado, repassa o erro.
 */
export async function carregarDiaVan(vanId: string, data: string): Promise<ListaDia> {
  try {
    if (!supabase) throw new Error('O sistema ainda não está ligado ao banco.')
    const b = supabase
    const at = await b.from('atendimento').select(CAMPOS).eq('data', data).eq('van_id', vanId).order('ordem').order('id')
    if (at.error) throw new Error(mensagemErro(at.error))
    const atendimentos = (at.data ?? []) as unknown as AtendimentoVan[]
    const clientes = [...new Set(atendimentos.map((a) => a.cliente.id))]
    let contatos: ContatoVan[] = []
    if (clientes.length) {
      const c = await b.from('v_contato_equipe').select('cliente_id, nome, quem_e, principal').in('cliente_id', clientes)
      if (c.error) throw new Error(mensagemErro(c.error))
      contatos = (c.data ?? []) as ContatoVan[]
    }
    const lista: ListaDia = { data, vanId, atendimentos, contatos, guardadaEm: new Date().toISOString(), semSinal: false }
    try { await guardarLista(chave(vanId, data), lista) } catch { /* celular sem espaço: segue sem guardar */ }
    return lista
  } catch (e) {
    let guardada: Awaited<ReturnType<typeof lerLista<ListaDia>>> = null
    try { guardada = await lerLista<ListaDia>(chave(vanId, data)) } catch { /* sem IndexedDB */ }
    if (guardada) return { ...guardada.dados, semSinal: true }
    throw e
  }
}

/** Tempo real: qualquer mudança nos atendimentos da van recarrega (com um pequeno atraso para juntar eventos). */
export function assinarDiaVan(vanId: string, data: string, aoMudar: () => void, atrasoMs = 400): () => void {
  if (!supabase) return () => {}
  const s = supabase
  let espera: ReturnType<typeof setTimeout> | undefined
  const avisar = () => {
    clearTimeout(espera)
    espera = setTimeout(aoMudar, atrasoMs)
  }
  const canal = s
    .channel(`van-${vanId}-${data}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'atendimento', filter: `data=eq.${data}` }, avisar)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'atendimento_item' }, avisar)
    .subscribe()
  return () => {
    clearTimeout(espera)
    void s.removeChannel(canal)
  }
}
