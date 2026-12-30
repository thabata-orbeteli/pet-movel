import type { Aba, Celula } from './planilha'

/** Como cada prestador foi pago no mês (rpc relatorio_forma_prestadores, Tata 30/12). */
export type FormaPrestador = {
  prestador_id: string; nome: string
  dinheiro: number; pix: number
  /** quem não emite NF e ainda não se disse se foi em dinheiro */
  falta_dizer: number
  /** vale pago com o dinheiro do caixa da van */
  vale_caixa: number
  /** vale pago direto pelo Carlos: a forma não fica gravada */
  vale_carlos: number
}
type Valores = Omit<FormaPrestador, 'prestador_id' | 'nome'>
const CAMPOS = ['dinheiro', 'pix', 'vale_caixa', 'vale_carlos', 'falta_dizer'] as const
const soma = (v: number[]) => Math.round(v.reduce((a, b) => a + b, 0) * 100) / 100

export const normalizarForma = (l: FormaPrestador): FormaPrestador =>
  ({ ...l, ...Object.fromEntries(CAMPOS.map((c) => [c, Number(l[c] ?? 0)])) })
export const totalPagoComo = (x: Valores) => soma(CAMPOS.map((c) => x[c]))
export const totaisForma = (linhas: FormaPrestador[]) =>
  Object.fromEntries(CAMPOS.map((c) => [c, soma(linhas.map((l) => l[c]))])) as Valores

export function abaForma(linhas: FormaPrestador[]): Aba {
  const partes = (x: Valores): Celula[] => [...CAMPOS.map((c) => ({ reais: x[c] })), { reais: totalPagoComo(x) }]
  return {
    nome: 'Como foi pago',
    colunas: ['Prestador', 'Dinheiro', 'Pix', 'Vale do caixa (dinheiro)', 'Vale do Carlos', 'A confirmar', 'Total pago'],
    linhas: [...linhas.map((l) => [l.nome, ...partes(l)]), ['Total', ...partes(totaisForma(linhas))]],
  }
}
