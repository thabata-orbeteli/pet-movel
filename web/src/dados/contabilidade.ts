// Contabilidade (Thábata 19/12): as planilhas que vão para o contador, montadas num lugar só para a tela
// Fatura do cartão, a do Extrato bancário e a aba "Contabilidade" usarem o mesmo arquivo.
import { listarCategoriasGasto } from './cadastros'
import { listarFornecedores } from './contasPagar'
import { extratoMes, extratoMeses } from './extratoBanco'
import { comprasDaFatura, listarCartoes, listarFaturasCartao } from './faturaCartao'
import { juntarAntes, nomeAbaMes, type AbaAntes, type AbaMes, type TipoContador } from '../lib/contadorAntes'
import { textoSemNf } from '../lib/contasPagar'
import { abaExtrato } from '../lib/extratoBanco'
import { abaContador, type LinhaContador } from '../lib/faturaCartao'
import { mensagemErro } from '../lib/erros'
import { baixarPlanilha } from '../lib/planilha'
import { supabase } from '../lib/supabase'

/**
 * Baixa as faturas do cartão do ano, uma aba por mês, no padrão e com o nome da planilha que o contador já recebe
 * ("PLANILHA CONTROLE CARTÃO 2026.xlsx"). Os meses de antes do app vêm da planilha guardada (Tata 31/12).
 * `ate`: só as abas até esse mês (em Contabilidade vale o mês escolhido; Tata 02/01).
 */
export async function baixarFaturasAno(ano: number, ate?: string): Promise<void> {
  const [todas, cartoes, fornecedores, categorias, antes] = await Promise.all([
    listarFaturasCartao(), listarCartoes(), listarFornecedores(), listarCategoriasGasto(), planilhasAntes(),
  ])
  const doAno = todas.filter((f) => f.mes.startsWith(`${ano}-`)).sort((a, b) => a.mes.localeCompare(b.mes))
  const varios = new Set(doAno.map((f) => f.cartao_id)).size > 1   // mais de um cartão no ano: o nome dele vai na aba
  const doApp = await Promise.all(doAno.map(async (fat): Promise<AbaMes> => {
    const cartao = varios ? cartoes.find((c) => c.id === fat.cartao_id)?.nome : null
    const linhas = (await comprasDaFatura(fat.id)).map((c): LinhaContador => {
      const f = fornecedores.find((x) => x.id === c.fornecedor_id)
      return {
        data: c.data, descricao: c.descricao ?? '', cnpj: c.cnpjs ?? f?.cnpj ?? '', nf: c.nf ?? textoSemNf(f, categorias.find((x) => x.id === c.categoria_id)?.rotulo),
        categoria: categorias.find((x) => x.id === c.categoria_id)?.nome ?? '', valor: Math.abs(c.valor), cd: c.valor < 0 ? 'C' : 'D',
      }
    })
    return { mes: fat.mes, ...abaContador(linhas, nomeAbaMes('cartao', fat.mes) + (cartao ? ` ${cartao}` : ''), fat.vencimento) }
  }))
  const abas = juntarAntes('cartao', ano, doApp.filter((a) => !ate || a.mes <= ate), antes.find((a) => a.tipo === 'cartao')?.abas ?? [], ate)
  if (!abas.length) throw new Error(`Nenhuma fatura de ${ano} no sistema`)
  baixarPlanilha(`PLANILHA CONTROLE CARTÃO ${ano}.xlsx`, abas)
}

/** Baixa os extratos do ano da conta, uma aba por mês, com os meses de antes do app. `nome`: da conta, quando há mais de uma. */
export async function baixarExtratosAno(ano: number, conta: string | null, nome?: string, ate?: string): Promise<void> {
  const [meses, antes] = await Promise.all([extratoMeses(ano, conta), planilhasAntes()])
  const doApp: AbaMes[] = []
  for (const m of meses.filter((x) => !ate || x.mes <= ate)) doApp.push({ mes: m.mes, ...abaExtrato(m.mes, (await extratoMes(m.mes, conta)).linhas) })
  const abas = juntarAntes('extrato', ano, doApp, antes.find((a) => a.tipo === 'extrato' && a.conta_id === conta)?.abas ?? [], ate)
  if (!abas.length) throw new Error(`Nenhum extrato de ${ano} no sistema`)
  baixarPlanilha(nome ? `Extratos ${ano} ${nome}.xlsx` : `Extratos ${ano}.xlsx`, abas)
}

export type PlanilhaAntes = { id: string; tipo: TipoContador; conta_id: string | null; abas: AbaAntes[] }

function banco() {
  if (!supabase) throw new Error('O sistema ainda não está ligado ao banco.')
  return supabase
}
function ok<T>(r: { data: T | null; error: { code?: string; message?: string } | null }): T {
  if (r.error) throw new Error(mensagemErro(r.error))
  return r.data as T
}

/** Planilhas dos meses de antes do app, guardadas só para completar os arquivos do ano. */
export async function planilhasAntes(): Promise<PlanilhaAntes[]> {
  return ok<PlanilhaAntes[]>(await banco().from('contador_antes').select('id, tipo, conta_id, abas'))
}

/** Guarda (ou troca) a planilha de antes do app. */
export async function guardarPlanilhaAntes(tipo: TipoContador, conta: string | null, abas: AbaAntes[]): Promise<void> {
  const achada = (await planilhasAntes()).find((a) => a.tipo === tipo && a.conta_id === conta)
  if (achada) ok(await banco().from('contador_antes').update({ abas }).eq('id', achada.id))
  else ok(await banco().from('contador_antes').insert({ tipo, conta_id: conta, abas }))
}
