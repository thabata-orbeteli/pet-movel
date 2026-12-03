import { buscarTudo } from '../lib/paginar'
import { supabase } from '../lib/supabase'
import { mensagemErro } from '../lib/erros'
import { montarLembretes, type AtendimentoLembrete, type Lembrete, type Pendencia } from '../lib/lembretes'

export type LembretesDoDia = { dia: string; lembretes: Lembrete[]; pendencias: Pendencia[] }

/** Clientes com atendimento (não cancelado) no dia, com o contato principal de agenda e o texto da empresa. */
export async function carregarLembretes(dia: string): Promise<LembretesDoDia> {
  if (!supabase) throw new Error('O sistema ainda não está ligado ao banco.')
  const b = supabase
  const [vans, atendimentos, empresa] = await Promise.all([
    b.from('van').select('id, nome').eq('ativa', true).order('nome'),
    buscarTudo((de, ate) =>
      b
        .from('atendimento')
        .select(`id, van_id, ordem, situacao, janela_inicio, janela_fim,
          cliente(id, nome, contatos:contato(nome, whatsapp, principal_agenda)),
          itens:atendimento_item(pet(id, nome, sexo), servico(nome))`)
        .eq('data', dia)
        .neq('situacao', 'cancelado')
        .order('ordem')
        .order('id')
        .range(de, ate),
    ),
    b.from('empresa').select('texto_lembrete').limit(1).maybeSingle(),
  ])
  if (vans.error) throw new Error(mensagemErro(vans.error))
  if (atendimentos.error) throw new Error(mensagemErro(atendimentos.error))
  if (empresa.error) throw new Error(mensagemErro(empresa.error))
  const { lembretes, pendencias } = montarLembretes(
    dia,
    vans.data ?? [],
    atendimentos.data as unknown as AtendimentoLembrete[],
    (empresa.data as { texto_lembrete: string | null } | null)?.texto_lembrete ?? null,
  )
  return { dia, lembretes, pendencias }
}
