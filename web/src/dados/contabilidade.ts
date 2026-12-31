// Contabilidade (Thábata 19/12): as planilhas que vão para o contador, montadas num lugar só para a tela
// Fatura do cartão, a do Extrato bancário e a aba "Para o contador" usarem o mesmo arquivo.
import { listarCategoriasGasto, listarVans } from './cadastros'
import { listarFornecedores } from './contasPagar'
import { extratoMes, extratoMeses } from './extratoBanco'
import { comprasDaFatura, listarCartoes, listarFaturasCartao } from './faturaCartao'
import { juntarAntes, nomeAbaMes, type AbaAntes, type AbaMes, type TipoContador } from '../lib/contadorAntes'
import { textoSemNf } from '../lib/contasPagar'
import { abaExtrato } from '../lib/extratoBanco'
import { abaContador, textoVan, VAN_POR_VALOR } from '../lib/faturaCartao'
import { mensagemErro } from '../lib/erros'
import { baixarPlanilha, type Aba } from '../lib/planilha'
import { supabase } from '../lib/supabase'

type Cadastros = [Awaited<ReturnType<typeof listarFornecedores>>, Awaited<ReturnType<typeof listarCategoriasGasto>>, Awaited<ReturnType<typeof listarVans>>]

/** Aba do contador de uma fatura já salva: Data, Descrição, Fornecedor, CNPJ, NF, Categoria, Valor, C/D. */
async function abaFaturaSalva(id: string, nome: string, [fornecedores, categorias, vans]: Cadastros): Promise<Aba> {
  const compras = await comprasDaFatura(id)
  return abaContador(compras.map((c) => {
    const f = fornecedores.find((x) => x.id === c.fornecedor_id)
    return {
      data: c.data, descricao: c.descricao ?? '', fornecedor: f?.nome ?? '', cnpj: c.cnpjs ?? f?.cnpj ?? '', nf: c.nf ?? textoSemNf(f),
      categoria: categorias.find((x) => x.id === c.categoria_id)?.rotulo ?? '',
      van: c.divisao === 'todas' ? 'Todas' : c.rateio.length === 1 ? vans.find((v) => v.id === c.rateio[0].van_id)?.nome ?? ''
        : textoVan({ van: VAN_POR_VALOR, porVan: Object.fromEntries(c.rateio.map((r) => [r.van_id, Math.abs(r.valor)])) }, vans),
      valor: Math.abs(c.valor), cd: c.valor < 0 ? 'C' : 'D',
    }
  }), nome)
}

/** Baixa as faturas do cartão do ano ("Fatura_cartao_2026.xlsx"), uma aba por mês, com os meses de antes do app. */
export async function baixarFaturasAno(ano: number): Promise<void> {
  const [todas, cartoes, antes, ...cadastros] = await Promise.all([
    listarFaturasCartao(), listarCartoes(), planilhasAntes(), listarFornecedores(), listarCategoriasGasto(), listarVans(),
  ])
  const doAno = todas.filter((f) => f.mes.startsWith(`${ano}-`))
  const varios = new Set(doAno.map((f) => f.cartao_id)).size > 1   // mais de um cartão no ano: o nome dele vai na aba
  const doApp = await Promise.all(doAno.map(async (f): Promise<AbaMes> => {
    const cartao = varios ? cartoes.find((c) => c.id === f.cartao_id)?.nome : null
    return { mes: f.mes, ...await abaFaturaSalva(f.id, nomeAbaMes('cartao', f.mes) + (cartao ? ` ${cartao}` : ''), cadastros) }
  }))
  const abas = juntarAntes('cartao', ano, doApp, antes.find((a) => a.tipo === 'cartao')?.abas ?? [])
  if (!abas.length) throw new Error(`Nenhuma fatura de ${ano} no sistema`)
  baixarPlanilha(`Fatura_cartao_${ano}.xlsx`, abas)
}

/** Baixa os extratos do ano da conta, uma aba por mês, com os meses de antes do app. `nome`: da conta, quando há mais de uma. */
export async function baixarExtratosAno(ano: number, conta: string | null, nome?: string): Promise<void> {
  const [meses, antes] = await Promise.all([extratoMeses(ano, conta), planilhasAntes()])
  const doApp: AbaMes[] = []
  for (const m of meses) doApp.push({ mes: m.mes, ...abaExtrato(m.mes, (await extratoMes(m.mes, conta)).linhas) })
  const abas = juntarAntes('extrato', ano, doApp, antes.find((a) => a.tipo === 'extrato' && a.conta_id === conta)?.abas ?? [])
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
