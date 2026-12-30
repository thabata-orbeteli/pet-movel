import { mensagemErro } from '../lib/erros'
import { clienteNoEndereco, nomeDoLocal, type EnderecoDoDia } from '../lib/enderecoCliente'
import { exigirRede } from '../lib/conexao'
import { guardarLista, lerLista } from '../lib/fila'
import { supabase } from '../lib/supabase'
import type { AtendimentoVan, ContatoVan, EscalaVan, ListaDia, PessoaEquipe, PetVan, ServicoVan } from '../lib/van'

// Só o que a equipe precisa: nenhum valor em dinheiro, nenhum telefone.
const CAMPOS = `id, ordem, situacao, janela_inicio, janela_fim, hora_no_local, hora_iniciado, hora_finalizado, hora_entregue, mandar_descer_em, alerta_motivo, alerta_em, alerta_respondido_em, resposta_suporte, resposta_suporte_em, endereco_avulso, observacao_dia,
  endereco:endereco_cliente!atendimento_endereco_id_fkey(nome, torre, apto, rua, numero, bairro, cidade, recado_equipe,
          condominio:condominio!endereco_cliente_condominio_id_fkey(id, nome, rua, numero, bairro, cidade, tipo)),
  cliente!atendimento_cliente_id_fkey(id, nome, torre, apto, rua, numero, bairro, cidade, empresa_nome, restricao_horario, recado_equipe, demora_descer,
          condominio!cliente_condominio_id_fkey(id, nome, rua, numero, bairro, cidade, tipo)),
  itens:atendimento_item!atendimento_item_atendimento_id_fkey(id, pet_id, feito, g, origem,
          pet!atendimento_item_pet_id_fkey(nome, observacoes, nota_equipe, idoso, nascimento, raca!pet_raca_id_fkey(nome, porte_padrao)), servico!atendimento_item_servico_id_fkey(nome)),
  fotos:atendimento_foto!atendimento_foto_atendimento_id_fkey(id)`

const chave = (vanId: string, data: string) => `lista:${vanId}:${data}`

/**
 * Lista do dia da van. Com sinal: busca no banco e guarda no celular. Sem sinal (ou banco fora):
 * devolve a lista guardada, marcada como "sem sinal". Sem nada guardado, repassa o erro.
 */
export async function carregarDiaVan(vanId: string, data: string): Promise<ListaDia> {
  try {
    exigirRede()
    if (!supabase) throw new Error('O sistema ainda não está ligado ao banco.')
    const b = supabase
    // o que o Carlos tirou antes do dia não é cancelado para a van (Thábata 23/12)
    const at = await b.from('atendimento').select(CAMPOS).eq('data', data).eq('van_id', vanId).not('cancelado_no_dia', 'is', false).order('ordem').order('id')
    if (at.error) throw new Error(mensagemErro(at.error))
    // U64: a equipe vê o cliente no endereço do dia (outro endereço do cliente ou avulso)
    type Banco = AtendimentoVan & { endereco_avulso: string | null; endereco: EnderecoDoDia<AtendimentoVan['cliente']['condominio']> | null }
    const atendimentos: AtendimentoVan[] = ((at.data ?? []) as unknown as Banco[]).map(({ endereco, endereco_avulso, ...a }) => ({
      ...a,
      cliente: clienteNoEndereco(a.cliente, endereco, endereco_avulso),
      local: nomeDoLocal(endereco, endereco_avulso),
    }))
    const clientes = [...new Set(atendimentos.map((a) => a.cliente.id))]
    let contatos: ContatoVan[] = []
    let pets: PetVan[] = []
    if (clientes.length) {
      const [c, p] = await Promise.all([
        b.from('v_contato_equipe').select('cliente_id, nome, quem_e, principal').in('cliente_id', clientes),
        b.from('pet').select('id, nome, cliente_id, raca!pet_raca_id_fkey(porte_padrao)').in('cliente_id', clientes).eq('ativo', true).order('nome'),
      ])
      if (c.error) throw new Error(mensagemErro(c.error))
      if (p.error) throw new Error(mensagemErro(p.error))
      contatos = (c.data ?? []) as ContatoVan[]
      pets = (p.data ?? []) as unknown as PetVan[]
    }
    const [sv, es, eq] = await Promise.all([
      b.from('servico').select('id, nome').eq('ativo', true).order('ordem').order('nome'),
      b.from('escala').select('prestador_id, funcao, confirmado_em').eq('data', data).eq('van_id', vanId),
      b.from('v_prestador_equipe').select('id, nome, funcao').order('nome'),
    ])
    for (const r of [sv, es, eq]) if (r.error) throw new Error(mensagemErro(r.error))
    const servicos = (sv.data ?? []) as ServicoVan[]
    const escala = (es.data ?? []) as EscalaVan[]
    const equipe = (eq.data ?? []) as PessoaEquipe[]
    const lista: ListaDia = {
      data, vanId, atendimentos, contatos, pets, servicos, escala, equipe,
      guardadaEm: new Date().toISOString(), semSinal: false,
    }
    try { await guardarLista(chave(vanId, data), lista) } catch { /* celular sem espaço: segue sem guardar */ }
    return lista
  } catch (e) {
    const guardada = await lerDiaGuardado(vanId, data)
    if (guardada) return guardada
    throw e
  }
}

/** A lista do dia guardada no celular (ou nada). */
export async function lerDiaGuardado(vanId: string, data: string): Promise<ListaDia | null> {
  try {
    const g = await lerLista<ListaDia>(chave(vanId, data))
    return g ? { ...g.dados, semSinal: true } : null
  } catch { return null /* sem IndexedDB */ }
}

/** Tempo real: qualquer mudança nos atendimentos da van ou na escala do dia recarrega (com um pequeno atraso para juntar eventos). */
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
    // o Carlos trocou a dupla: o RLS só manda à van a escala dela
    .on('postgres_changes', { event: '*', schema: 'public', table: 'escala', filter: `data=eq.${data}` }, avisar)
    .subscribe()
  return () => {
    clearTimeout(espera)
    void s.removeChannel(canal)
  }
}

/**
 * Total a receber do cliente que paga no dia (só depois de o Finalizado chegar ao banco).
 * Nulo = nada a receber na van, ou algum serviço sem preço (falar com o Carlos).
 */
export async function valorAReceber(atendimentoId: string): Promise<number | null> {
  if (!supabase) return null
  const r = await supabase.rpc('valor_a_receber', { p_atendimento: atendimentoId })
  if (r.error) throw new Error(mensagemErro(r.error))
  return r.data === null || r.data === undefined ? null : Number(r.data)
}
