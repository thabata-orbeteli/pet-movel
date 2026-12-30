import { supabase } from '../lib/supabase'
import type { FormaPagamento, Funcao } from '../lib/prestadores'
import { mensagemErro } from './clientes'

function banco() {
  if (!supabase) throw new Error('O sistema ainda não está ligado ao banco.')
  return supabase
}
function ok<T>(r: { data: T | null; error: { code?: string; message?: string } | null }): T {
  if (r.error) throw new Error(mensagemErro(r.error))
  return r.data as T
}

export type Prestador = {
  nome: string
  funcao: Funcao
  forma_pagamento: FormaPagamento
  whatsapp: string | null
  /** opcional, para "Enviar por e-mail" */
  email?: string | null
  chave_pix: string | null
  /** CNPJ do MEI, só números (U36): o extrato do banco reconhece o Pix por ele */
  cnpj: string | null
  observacoes: string | null
  ativo: boolean
  /** false = não emite NF: fora da Nota Fiscal e do contador; pago com o dinheiro que o sócio retira (Tata 30/12) */
  emite_nf?: boolean
  /** dono da empresa na escala (o Carlos dirigindo): sem diária, comissão, vale nem pagamento semanal (16/12) */
  sem_custo?: boolean
  /** U121: dias em que costuma vir (1 = segunda … 7 = domingo), sem van; vazio = só quando o Carlos chama */
  dias_costume?: number[]
}
export type PrestadorResumo = Prestador & { id: string; valores: ValorPrestador[] }
export type ValorPrestador = { id: string; valor: number; vigencia_inicio: string }
export type ComissaoLiberada = { tipo_comissao_id: string; valor: number | null }
export type Disponibilidade = { data: string; vem: boolean; comentario: string | null }

const CAMPOS = 'nome, funcao, forma_pagamento, whatsapp, email, chave_pix, cnpj, observacoes, ativo, sem_custo, dias_costume, emite_nf'

export async function listarPrestadores(): Promise<PrestadorResumo[]> {
  const dados = ok<(PrestadorResumo & { valores: ValorPrestador[] | null })[]>(
    (await banco()
      .from('prestador')
      .select(`id, ${CAMPOS}, valores:prestador_valor!prestador_valor_prestador_id_fkey(id, valor, vigencia_inicio)`)
      // administrador que trabalha na van fica em Acessos, não na lista de prestadores (0191)
      .is('usuario_id', null)
      .order('nome')) as never,
  )
  return dados.map((p) => ({
    ...p,
    valores: (p.valores ?? []).map((v) => ({ ...v, valor: Number(v.valor) })),
  }))
}

export async function buscarPrestador(id: string) {
  const prestador = ok<Prestador>(await banco().from('prestador').select(CAMPOS).eq('id', id).single())
  const valores = ok<ValorPrestador[]>(
    await banco().from('prestador_valor').select('id, valor, vigencia_inicio').eq('prestador_id', id).order('vigencia_inicio', { ascending: false }),
  ).map((v) => ({ ...v, valor: Number(v.valor) }))
  const comissoes = ok<ComissaoLiberada[]>(
    await banco().from('prestador_comissao').select('tipo_comissao_id, valor').eq('prestador_id', id),
  ).map((c) => ({ ...c, valor: c.valor == null ? null : Number(c.valor) }))
  return { prestador, valores, comissoes }
}

/** Cria ou atualiza o cadastro; devolve o id. */
export async function salvarPrestador(p: Prestador, id?: string): Promise<string> {
  const consulta = id
    ? banco().from('prestador').update(p).eq('id', id).select('id').single()
    : banco().from('prestador').insert(p).select('id').single()
  return ok<{ id: string }>(await consulta).id
}

/**
 * Grava um valor novo a partir de uma data. O histórico nunca é apagado:
 * só se grava (ou, na mesma data de início, corrige) um registro.
 */
export async function gravarValor(prestadorId: string, valor: number, inicio: string) {
  ok(
    await banco()
      .from('prestador_valor')
      .upsert({ prestador_id: prestadorId, valor, vigencia_inicio: inicio }, { onConflict: 'prestador_id,vigencia_inicio' }),
  )
}

/** Define quais comissões a pessoa tem liberadas (e o valor próprio de cada uma, se houver). */
export async function salvarComissoes(prestadorId: string, liberadas: ComissaoLiberada[]) {
  const ids = liberadas.map((c) => c.tipo_comissao_id)
  const apagar = banco().from('prestador_comissao').delete().eq('prestador_id', prestadorId)
  ok(ids.length ? await apagar.not('tipo_comissao_id', 'in', `(${ids.join(',')})`) : await apagar)
  if (liberadas.length) {
    ok(
      await banco()
        .from('prestador_comissao')
        .upsert(
          liberadas.map((c) => ({ prestador_id: prestadorId, tipo_comissao_id: c.tipo_comissao_id, valor: c.valor })),
          { onConflict: 'prestador_id,tipo_comissao_id' },
        ),
    )
  }
}

/** Marcações de um mês (ano; mes de 1 a 12). */
export async function listarDisponibilidade(prestadorId: string, ano: number, mes: number): Promise<Disponibilidade[]> {
  const ini = `${ano}-${String(mes).padStart(2, '0')}-01`
  const prox = mes === 12 ? `${ano + 1}-01-01` : `${ano}-${String(mes + 1).padStart(2, '0')}-01`
  return ok<Disponibilidade[]>(
    await banco().from('disponibilidade').select('data, vem, comentario').eq('prestador_id', prestadorId).gte('data', ini).lt('data', prox).order('data'),
  )
}

/** `vem` nulo apaga a marcação (volta a "sem marcação"). */
export async function gravarDisponibilidade(prestadorId: string, data: string, vem: boolean | null, comentario: string | null) {
  if (vem === null) {
    ok(await banco().from('disponibilidade').delete().eq('prestador_id', prestadorId).eq('data', data))
  } else {
    ok(
      await banco()
        .from('disponibilidade')
        .upsert({ prestador_id: prestadorId, data, vem, comentario }, { onConflict: 'prestador_id,data' }),
    )
  }
}
