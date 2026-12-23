/** Rotina da van (U14): leitura da van (guardada no celular) e do Carlos (cadastro e histórico). */
import { mensagemErro } from '../lib/erros'
import { exigirRede } from '../lib/conexao'
import { guardarLista, lerLista } from '../lib/fila'
import { somarDias, type RegistroRotina, type TarefaRotina } from '../lib/rotina'
import { supabase } from '../lib/supabase'

function banco() {
  if (!supabase) throw new Error('O sistema ainda não está ligado ao banco.')
  return supabase
}
function ok<T>(r: { data: T | null; error: { code?: string; message?: string } | null }): T {
  if (r.error) throw new Error(mensagemErro(r.error))
  return r.data as T
}

type Opcao = { id: string; nome: string }
type TarefaBanco = { id: string; nome: string; van_id: string | null; dias_semana: number[] | null; a_cada_dias: number | null; data_inicio: string; ativo: boolean }
type RegistroBanco = { id: string; tarefa_id: string; van_id: string; data: string; feito: boolean; quem: string | null; comentario: string | null; hora_celular: string }

const CAMPOS_TAREFA = 'id, nome, van_id, dias_semana, a_cada_dias, data_inicio, ativo'
const CAMPOS_REGISTRO = 'id, tarefa_id, van_id, data, feito, quem, comentario, hora_celular'

const tarefa = (t: TarefaBanco): TarefaRotina => ({
  id: t.id, nome: t.nome, vanId: t.van_id, diasSemana: t.dias_semana, aCadaDias: t.a_cada_dias, dataInicio: t.data_inicio, ativo: t.ativo,
})
const registro = (r: RegistroBanco, nomes: Opcao[]): RegistroRotina => ({
  id: r.id, tarefaId: r.tarefa_id, vanId: r.van_id, data: r.data, feito: r.feito, quem: r.quem,
  quemNome: r.quem ? nomes.find((n) => n.id === r.quem)?.nome ?? '' : 'sem escala', comentario: r.comentario, hora: r.hora_celular,
})

/** Quantos dias de respostas a van guarda: o bastante para a tarefa "a cada N dias" mais longa ficar atrasada. */
const DIAS_RESPOSTAS_VAN = 60

export type DadosRotinaVan = {
  tarefas: TarefaRotina[]
  registros: RegistroRotina[]
  equipe: Opcao[]
  escalados: string[]
  semSinal?: boolean
}

/** Tarefas da van (dela e de todas) e as respostas recentes. Sem sinal: o guardado no celular. */
export async function carregarRotinaVan(vanId: string, data: string): Promise<DadosRotinaVan> {
  const chave = `rotina:${vanId}`
  try {
    exigirRede()
    const b = banco()
    const [ts, rs, eq, es] = await Promise.all([
      b.from('rotina_tarefa').select(CAMPOS_TAREFA).eq('ativo', true).order('nome'),
      b.from('rotina_registro').select(CAMPOS_REGISTRO).eq('van_id', vanId).gte('data', somarDias(data, -DIAS_RESPOSTAS_VAN)),
      b.from('v_prestador_equipe').select('id, nome').order('nome'),
      b.from('escala').select('prestador_id').eq('van_id', vanId).eq('data', data),
    ])
    const equipe = ok<Opcao[]>(eq) ?? []
    const d: DadosRotinaVan = {
      tarefas: (ok<TarefaBanco[]>(ts) ?? []).map(tarefa),
      registros: (ok<RegistroBanco[]>(rs) ?? []).map((r) => registro(r, equipe)),
      equipe,
      escalados: (ok<{ prestador_id: string }[] | null>(es) ?? []).map((e) => e.prestador_id),
    }
    try { await guardarLista(chave, d) } catch { /* sem espaço no celular */ }
    return d
  } catch (e) {
    let g: { dados: DadosRotinaVan } | null = null
    try { g = await lerLista<DadosRotinaVan>(chave) } catch { /* sem IndexedDB */ }
    if (g) return { ...g.dados, escalados: [], semSinal: true }
    throw e
  }
}

// ---------------------------------------------------------------- Carlos

export const listarTarefasRotina = async (): Promise<TarefaRotina[]> =>
  (ok<TarefaBanco[]>(await banco().from('rotina_tarefa').select(CAMPOS_TAREFA).order('nome')) ?? []).map(tarefa)

export type TarefaForm = Omit<TarefaRotina, 'id'> & { id?: string }

export async function salvarTarefaRotina(t: TarefaForm): Promise<void> {
  const linha = {
    nome: t.nome.trim(), van_id: t.vanId, dias_semana: t.diasSemana, a_cada_dias: t.aCadaDias, data_inicio: t.dataInicio, ativo: t.ativo,
  }
  const b = banco().from('rotina_tarefa')
  ok(t.id ? await b.update(linha).eq('id', t.id) : await b.insert(linha))
}

/** Respostas de uma tarefa (todas as vans) entre `de` e `ate`. */
export async function respostasRotina(tarefaId: string, de: string, ate: string): Promise<RegistroRotina[]> {
  const b = banco()
  const [rs, ps] = await Promise.all([
    b.from('rotina_registro').select(CAMPOS_REGISTRO).eq('tarefa_id', tarefaId).gte('data', de).lte('data', ate),
    b.from('prestador').select('id, nome'),
  ])
  const nomes = ok<Opcao[]>(ps) ?? []
  return (ok<RegistroBanco[]>(rs) ?? []).map((r) => registro(r, nomes))
}
