// Contas a pagar (U23): formas de pagamento, grupos da tela e conferências do cadastro.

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

/** Total a pagar com vencimento no mês de hoje (vencidas de meses anteriores entram: ainda saem neste mês). */
export function totalDoMes(contas: ContaAPagar[], hoje: string): number {
  const fim = `${hoje.slice(0, 7)}-31`
  return contas.filter((c) => c.vencimento <= fim).reduce((s, c) => s + Math.round(c.valor * 100), 0) / 100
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

/** Texto no lugar da NF de um fornecedor que não emite NF. */
export const textoSemNf = (f: { usa_recibo: boolean; sem_nf_texto: string | null } | null | undefined) =>
  f?.usa_recibo ? (f.sem_nf_texto?.trim() || 'Relatório') : ''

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
