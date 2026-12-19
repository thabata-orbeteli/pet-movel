// Contabilidade (Thábata 19/12): as planilhas que vão para o contador, montadas num lugar só para a tela
// Fatura do cartão, a do Extrato bancário e a aba "Enviar ao contador" usarem o mesmo arquivo.
import { listarCategoriasGasto, listarVans } from './cadastros'
import { listarFornecedores } from './contasPagar'
import { extratoMes, extratoMeses } from './extratoBanco'
import { comprasDaFatura } from './faturaCartao'
import { textoSemNf } from '../lib/contasPagar'
import { abaExtrato } from '../lib/extratoBanco'
import { abaContador, textoVan, VAN_POR_VALOR } from '../lib/faturaCartao'
import type { Aba } from '../lib/planilha'

/** Nome do arquivo da fatura do cartão para o contador ("Fatura_cartao_12-2026.xlsx"). */
export const arquivoFaturaContador = (mes: string) => `Fatura_cartao_${mes.slice(5, 7)}-${mes.slice(0, 4)}.xlsx`

/** Planilha do contador de uma fatura já salva: Data, Descrição, Fornecedor, CNPJ, NF, Categoria, Valor, C/D. */
export async function abasFaturaSalva(id: string): Promise<Aba[]> {
  const [compras, fornecedores, categorias, vans] = await Promise.all([
    comprasDaFatura(id), listarFornecedores(), listarCategoriasGasto(), listarVans(),
  ])
  return [abaContador(compras.map((c) => {
    const f = fornecedores.find((x) => x.id === c.fornecedor_id)
    return {
      data: c.data, descricao: c.descricao ?? '', fornecedor: f?.nome ?? '', cnpj: c.cnpjs ?? f?.cnpj ?? '', nf: c.nf ?? textoSemNf(f),
      categoria: categorias.find((x) => x.id === c.categoria_id)?.rotulo ?? '',
      van: c.divisao === 'todas' ? 'Todas' : c.rateio.length === 1 ? vans.find((v) => v.id === c.rateio[0].van_id)?.nome ?? ''
        : textoVan({ van: VAN_POR_VALOR, porVan: Object.fromEntries(c.rateio.map((r) => [r.van_id, Math.abs(r.valor)])) }, vans),
      valor: Math.abs(c.valor), cd: c.valor < 0 ? 'C' : 'D',
    }
  }))]
}

/** Extratos do ano da conta, uma aba por mês (vazio se não houver nenhum mês no sistema). */
export async function abasExtratosAno(ano: number, conta: string | null): Promise<Aba[]> {
  const meses = await extratoMeses(ano, conta)
  const abas: Aba[] = []
  for (const m of meses) abas.push(abaExtrato(m.mes, (await extratoMes(m.mes, conta)).linhas))
  return abas
}
