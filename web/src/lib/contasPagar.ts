// Contas a pagar (U23): formas de pagamento, grupos da tela e conferências do cadastro.
import { lerParcela, trocarParcela } from './faturaCartao'

export type FormaPagamento = 'pix' | 'boleto' | 'cartao' | 'debito' | 'dinheiro'
export const FORMAS: { valor: FormaPagamento; rotulo: string }[] = [
  { valor: 'pix', rotulo: 'Pix' },
  { valor: 'boleto', rotulo: 'Boleto' },
  { valor: 'cartao', rotulo: 'Cartão' },
  { valor: 'debito', rotulo: 'Débito' },
  { valor: 'dinheiro', rotulo: 'Dinheiro' },
]
export const rotuloForma = (f: string | null) => FORMAS.find((x) => x.valor === f)?.rotulo ?? ''

/** Soma dias a uma data AAAA-MM-DD */
export function somarDias(data: string, n: number): string {
  const d = new Date(`${data}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

export type ContaAPagar = { id: string; vencimento: string; valor: number }
export type GruposContas<T> = { vencidas: T[]; semana: T[]; proximas: T[] }

/** Vencidas (antes de hoje), desta semana (hoje e os 6 dias seguintes) e próximas; cada grupo por vencimento. */
export function agruparContas<T extends ContaAPagar>(contas: T[], hoje: string): GruposContas<T> {
  const fimSemana = somarDias(hoje, 6)
  const ordem = [...contas].sort((a, b) => a.vencimento.localeCompare(b.vencimento))
  return {
    vencidas: ordem.filter((c) => c.vencimento < hoje),
    semana: ordem.filter((c) => c.vencimento >= hoje && c.vencimento <= fimSemana),
    proximas: ordem.filter((c) => c.vencimento > fimSemana),
  }
}

/** "Todas em aberto": das contas fixas, só até a do mês seguinte (o banco cria 6 meses à frente; Tata 31/12). */
export function semFixasDistantes<T extends { mes: string; conta_fixa_id: string | null }>(contas: T[], hoje: string): T[] {
  const limite = somarMesesInicio(hoje, 1)
  return contas.filter((c) => !c.conta_fixa_id || c.mes <= limite)
}

/** Total a pagar com vencimento no mês de hoje (vencidas de meses anteriores entram: ainda saem neste mês). */
export function totalDoMes(contas: ContaAPagar[], hoje: string): number {
  const fim = `${hoje.slice(0, 7)}-31`
  return contas.filter((c) => c.vencimento <= fim).reduce((s, c) => s + Math.round(c.valor * 100), 0) / 100
}

// ---------------------------------------------------------------- parcelas futuras do cartão (Thábata 20/12)
export type FaturaBase = { id: string; mes: string; vencimento: string; cartao_id: string | null }
export type CompraBase = {
  descricao: string | null; valor: number; fornecedor_id: string | null
  data?: string; categoria_id?: string | null; nf?: string | null; rateio?: { van_id: string; valor: number }[]
}
export type ParcelaFutura = {
  /** mês da fatura em que a parcela vai cair (AAAA-MM-01) */
  mes: string
  vencimento: string
  descricao: string
  /** "3/10" */
  parcela: string
  valor: number
  fornecedor_id: string | null
  cartao_id: string | null
  /** da compra, para mostrar em Despesas (Tata 30/12): a parcela seguinte herda data, categoria, NF e vans */
  compra?: Pick<CompraBase, 'data' | 'categoria_id' | 'nf' | 'rateio'> & { descricao: string }
}

/** Mesmo dia, n meses depois (dia 31 em mês curto = último dia). */
export function somarMesesData(data: string, n: number): string {
  const ini = somarMesesInicio(data, n)
  const [a, m] = ini.split('-').map(Number)
  const ultimo = new Date(Date.UTC(a, m, 0)).getUTCDate()
  return `${ini.slice(0, 8)}${String(Math.min(Number(data.slice(8, 10)), ultimo)).padStart(2, '0')}`
}
function somarMesesInicio(data: string, n: number): string {
  const [a, m] = data.split('-').map(Number)
  const t = a * 12 + (m - 1) + n
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}-01`
}

/**
 * Parcelas que ainda vão cair nas próximas faturas: da última fatura importada de cada cartão, cada compra "N de M"
 * com N < M gera as parcelas N+1 … M, uma por mês, no vencimento da fatura (mesmo dia, meses seguintes). Estornos
 * (valor negativo) ficam fora. Quando a fatura do mês seguinte for importada, ela vira a última e a conta recomeça dela.
 */
export function parcelasFuturas(faturas: FaturaBase[], compras: Map<string, CompraBase[]>): ParcelaFutura[] {
  const ultima = new Map<string, FaturaBase>()
  for (const f of faturas) {
    const chave = f.cartao_id ?? ''
    const atual = ultima.get(chave)
    if (!atual || f.mes > atual.mes) ultima.set(chave, f)
  }
  const saida: ParcelaFutura[] = []
  for (const f of ultima.values()) {
    for (const c of compras.get(f.id) ?? []) {
      if (!c.descricao || c.valor <= 0) continue
      const p = lerParcela(c.descricao)
      if (!p || p.numero >= p.total) continue
      for (let k = 1; k <= p.total - p.numero; k++) {
        saida.push({
          mes: somarMesesInicio(f.mes, k), vencimento: somarMesesData(f.vencimento, k),
          descricao: c.descricao, parcela: `${p.numero + k}/${p.total}`, valor: c.valor,
          fornecedor_id: c.fornecedor_id, cartao_id: f.cartao_id,
          compra: { data: c.data, categoria_id: c.categoria_id, nf: c.nf, rateio: c.rateio, descricao: trocarParcela(c.descricao, p.numero + k) },
        })
      }
    }
  }
  return saida.sort((a, b) => a.vencimento.localeCompare(b.vencimento) || a.descricao.localeCompare(b.descricao))
}

/** CNPJ (14) ou CPF (11) só com números; vazio = sem documento. */
export function lerDocumento(texto: string): { valor: string | null } | { erro: string } {
  const n = texto.replace(/\D/g, '')
  if (!n) return { valor: null }
  if (n.length !== 11 && n.length !== 14) return { erro: 'CNPJ com 14 números (ou CPF com 11)' }
  return { valor: n }
}

export function formatarDocumento(n: string | null): string {
  if (!n) return ''
  if (n.length === 14) return `${n.slice(0, 2)}.${n.slice(2, 5)}.${n.slice(5, 8)}/${n.slice(8, 12)}-${n.slice(12)}`
  if (n.length === 11) return `${n.slice(0, 3)}.${n.slice(3, 6)}.${n.slice(6, 9)}-${n.slice(9)}`
  return n
}

// ---------------------------------------------------------------- fornecedores por planilha (D-159)
export type FornecedorPlanilha = { nome: string; cnpj: string | null; categoria: string | null; recibo: boolean }
type Celula = string | number | null

/**
 * Planilha de fornecedores: cabeçalho com Nome (ou Fornecedor) e, opcionais, CNPJ, Categoria e Relatório (ou Recibo: "sim" = não emite NF, manda relatório).
 * Linha sem nome é pulada; mesmo nome repetido fica só a primeira.
 */
export function lerFornecedores(grade: Celula[][]): FornecedorPlanilha[] {
  const txt = (c: Celula) => (typeof c === 'string' ? c.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim() : '')
  for (let r = 0; r < Math.min(grade.length, 30); r++) {
    const l = grade[r].map(txt)
    const cNome = l.findIndex((x) => x === 'nome' || x === 'fornecedor' || x === 'razao social')
    if (cNome < 0) continue
    const cCnpj = l.findIndex((x) => x.startsWith('cnpj') || x === 'cpf/cnpj')
    const cCat = l.findIndex((x) => x.startsWith('categoria'))
    const cRec = l.findIndex((x) => x.startsWith('recibo') || x.startsWith('relatorio'))
    const vistos = new Set<string>()
    const out: FornecedorPlanilha[] = []
    for (const linha of grade.slice(r + 1)) {
      const cel = (c: number) => (c >= 0 && linha[c] != null ? String(linha[c]).trim() : '')
      const nome = cel(cNome).replace(/\s+/g, ' ').slice(0, 120)
      if (!nome || vistos.has(nome.toLowerCase())) continue
      vistos.add(nome.toLowerCase())
      out.push({ nome, cnpj: cel(cCnpj) || null, categoria: cel(cCat) || null, recibo: /^(s|sim|x|recibo)$/i.test(cel(cRec)) })
    }
    if (!out.length) throw new Error('A planilha não tem fornecedores')
    return out
  }
  throw new Error('Não achei o cabeçalho Nome (ou Fornecedor) na primeira aba')
}

/** Texto no lugar da NF: o do fornecedor que não emite NF ou "Imposto" para categoria do grupo Impostos (DAS, INSS: não
 *  têm fornecedor nem NF; Tata 02/01). `categoria` é o rótulo "Grupo › Nome". Mesma regra de priv.categoria_imposto. */
export const textoSemNf = (f: { usa_recibo: boolean; sem_nf_texto: string | null } | null | undefined, categoria?: string | null) =>
  f?.usa_recibo ? (f.sem_nf_texto?.trim() || 'Relatório') : categoria === 'Impostos' || categoria?.startsWith('Impostos › ') ? 'Imposto' : ''

// U55: "Começa em" da conta fixa (sempre o dia 1 do mês)
const MESES_CURTOS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']

/** '2027-01-01' → 'jan/27' */
export function rotuloMesAno(data: string): string {
  return `${MESES_CURTOS[Number(data.slice(5, 7)) - 1]}/${data.slice(2, 4)}`
}

/** Os próximos 12 meses a partir do mês de hoje (inclusive), e o já gravado se estiver fora da lista */
export function opcoesComecaEm(hoje: string, atual: string | null = null): { valor: string; rotulo: string }[] {
  let a = Number(hoje.slice(0, 4))
  let m = Number(hoje.slice(5, 7))
  const lista: string[] = []
  for (let i = 0; i < 12; i++) {
    lista.push(`${a}-${String(m).padStart(2, '0')}-01`)
    if (++m > 12) { m = 1; a++ }
  }
  if (atual && !lista.includes(atual)) lista.unshift(atual)
  return lista.map((v) => ({ valor: v, rotulo: rotuloMesAno(v) }))
}
