/**
 * Extrato da conta PJ (U28): ler o .xlsx que a Caixa exporta (título "Extrato de …", depois Data Lancamento, Data
 * Movimento, Histórico, Documento, Valor Lançamento, Saldo, CPF/CNPJ, Nome/Razão Social) e montar a planilha do
 * contador (uma aba por mês, "MM.AA", no mesmo formato, com a coluna NF). Também lê a planilha antiga do ano (uma aba
 * por mês, com a coluna NF): o texto da NF que diz o tipo ("Pró-Labore", "Retirada Sócio"…) vira o tipo da linha.
 */
import type { CelulaLida } from './faturaCartao'
import { lerValor } from './faturaCartao'
import { formatarReais, normalizar } from './formatos'
import type { Aba, Celula } from './planilha'

export type TipoLinha =
  | 'cliente' | 'socio_aporte' | 'socio_estorno' | 'deposito' | 'devolucao' | 'outra_entrada'
  | 'fornecedor' | 'prestador' | 'cartao' | 'pro_labore' | 'retirada_socio' | 'imposto' | 'banco' | 'outra_saida'

export const TIPOS_ENTRADA: { valor: TipoLinha; rotulo: string }[] = [
  { valor: 'cliente', rotulo: 'Cliente (receita)' },
  { valor: 'socio_aporte', rotulo: 'Sócio: empréstimo/aporte' },
  { valor: 'socio_estorno', rotulo: 'Sócio: estorno' },
  { valor: 'deposito', rotulo: 'Depósito (dinheiro das vans)' },
  { valor: 'devolucao', rotulo: 'Devolução de Pix' },
  { valor: 'outra_entrada', rotulo: 'Outra entrada' },
]
export const TIPOS_SAIDA: { valor: TipoLinha; rotulo: string }[] = [
  { valor: 'fornecedor', rotulo: 'Fornecedor (despesa)' },
  { valor: 'prestador', rotulo: 'Prestador' },
  { valor: 'cartao', rotulo: 'Fatura do cartão' },
  { valor: 'pro_labore', rotulo: 'Sócio: pró-labore' },
  { valor: 'retirada_socio', rotulo: 'Sócio: retirada (lucros)' },
  { valor: 'imposto', rotulo: 'Imposto' },
  { valor: 'banco', rotulo: 'Banco (tarifa, empréstimo)' },
  { valor: 'outra_saida', rotulo: 'Outra saída' },
]
export const rotuloTipo = (t: TipoLinha) => [...TIPOS_ENTRADA, ...TIPOS_SAIDA].find((x) => x.valor === t)?.rotulo ?? t

export type LinhaLida = {
  data_lancamento: string; data_movimento: string; historico: string; documento: string | null; valor: number
  saldo: number | null; cpf_cnpj: string | null; nome: string | null; nf?: string; tipo?: TipoLinha
}

const dataBr = (c: CelulaLida): string | null => {
  if (c == null || c === '') return null
  if (typeof c === 'number') {
    if (c < 20000 || c > 80000) return null
    return new Date(Date.UTC(1899, 11, 30) + Math.floor(c) * 86400000).toISOString().slice(0, 10)
  }
  const m = c.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/)
  if (!m) return null
  const d = new Date(Date.UTC(+m[3], +m[2] - 1, +m[1]))
  return d.getUTCDate() === +m[1] && d.getUTCMonth() === +m[2] - 1 ? d.toISOString().slice(0, 10) : null
}

/** Texto da coluna NF da planilha antiga que diz o tipo da linha. */
export function tipoDoTexto(nf: string, valor: number): TipoLinha | undefined {
  const t = normalizar(nf)
  if (valor < 0) {
    if (t.startsWith('pro-labore') || t.startsWith('pro labore') || t.startsWith('prolabore')) return 'pro_labore'
    if (t.startsWith('retirada')) return 'retirada_socio'
    if (t.includes('planilha cart')) return 'cartao'
  } else {
    if (t.startsWith('emprestimo') || t.startsWith('aporte')) return 'socio_aporte'
    if (t.startsWith('estorno') || t.startsWith('equivocado')) return 'socio_estorno'
  }
  return undefined
}

const COLUNAS: [keyof LinhaLida | 'nf', (t: string) => boolean][] = [
  ['data_lancamento', (t) => t.startsWith('data lanc')],
  ['data_movimento', (t) => t.startsWith('data mov')],
  ['historico', (t) => t.startsWith('historico')],
  ['documento', (t) => t.startsWith('documento')],
  ['valor', (t) => t.startsWith('valor')],
  ['saldo', (t) => t.startsWith('saldo')],
  ['cpf_cnpj', (t) => t.startsWith('cpf') || t.startsWith('cnpj')],
  ['nome', (t) => t.startsWith('nome')],
  ['nf', (t) => t === 'nf' || t.startsWith('nota')],
]

/**
 * Linhas do extrato numa aba. Pula o título, o cabeçalho e as linhas "SALDO DIA". Erro quando não acha o cabeçalho
 * ou quando a aba está no formato antigo (débito sem o sinal de menos).
 */
export function lerExtrato(grade: CelulaLida[][]): LinhaLida[] {
  const iCab = grade.findIndex((l) => (l ?? []).some((c) => typeof c === 'string' && normalizar(c).startsWith('data lanc')))
  if (iCab < 0) throw new Error('Não achei o cabeçalho do extrato (Data Lançamento, Data Movimento, Histórico…)')
  const col: Partial<Record<string, number>> = {}
  grade[iCab].forEach((c, i) => {
    if (typeof c !== 'string') return
    const t = normalizar(c)
    const k = COLUNAS.find(([, f]) => f(t))?.[0]
    if (k && col[k] === undefined) col[k] = i
  })
  for (const k of ['data_lancamento', 'data_movimento', 'historico', 'valor'] as const) {
    if (col[k] === undefined) throw new Error('Faltam colunas no extrato: preciso das datas, do histórico e do valor')
  }
  const pega = (l: CelulaLida[], k: string) => (col[k] === undefined ? null : l[col[k] as number] ?? null)
  const texto = (c: CelulaLida) => (c == null ? null : String(c).replace(/\s+/g, ' ').trim() || null)
  const linhas: LinhaLida[] = []
  for (let r = iCab + 1; r < grade.length; r++) {
    const l = grade[r] ?? []
    const historico = texto(pega(l, 'historico'))
    if (!historico || normalizar(historico) === 'saldo dia') continue
    const dl = dataBr(pega(l, 'data_lancamento'))
    const dm = dataBr(pega(l, 'data_movimento'))
    const valor = lerValor(pega(l, 'valor'))
    if (!dl || !dm || valor == null) throw new Error(`Linha ${r + 1} do extrato sem data ou valor que eu entenda`)
    if (valor === 0) continue
    const doc = pega(l, 'documento')
    const cpf = pega(l, 'cpf_cnpj')
    const nf = texto(pega(l, 'nf'))
    const linha: LinhaLida = {
      data_lancamento: dl, data_movimento: dm, historico, valor,
      documento: doc == null ? null : String(doc).trim() || null,
      saldo: lerValor(pega(l, 'saldo')),
      // CPF/CNPJ que o Excel virou número perde os zeros da frente
      cpf_cnpj: cpf == null ? null : typeof cpf === 'number' ? String(cpf).padStart(14, '0') : String(cpf).trim() || null,
      nome: texto(pega(l, 'nome')),
    }
    if (nf) {
      linha.nf = nf
      const tipo = tipoDoTexto(nf, valor)
      if (tipo) linha.tipo = tipo
    }
    linhas.push(linha)
  }
  // formato antigo: débito positivo (a maioria; uma anotação à mão no meio não conta)
  const debitos = linhas.filter((x) => /^(DEB|PAG|PAGAMENTO|ENVIO|SAQUE|MENSALIDADE)/i.test(x.historico))
  if (debitos.length && debitos.filter((x) => x.valor > 0).length * 2 > debitos.length) {
    throw new Error('Esta aba está no formato antigo (débito sem o sinal de menos)')
  }
  return linhas
}

/** Lê todas as abas: as que não são extrato no formato atual ficam de fora, com o motivo. */
export function lerExtratoAbas(abas: { nome: string; grade: CelulaLida[][] }[]):
  { linhas: LinhaLida[]; lidas: string[]; ignoradas: { aba: string; motivo: string }[] } {
  const linhas: LinhaLida[] = []
  const lidas: string[] = []
  const ignoradas: { aba: string; motivo: string }[] = []
  for (const a of abas) {
    try {
      const l = lerExtrato(a.grade)
      linhas.push(...l)
      lidas.push(a.nome)
    } catch (e) {
      ignoradas.push({ aba: a.nome, motivo: (e as Error).message })
    }
  }
  return { linhas, lidas, ignoradas }
}

// ---------------------------------------------------------------- planilha do contador
export type LinhaExtrato = {
  id: string; data_lancamento: string; data_movimento: string; historico: string; documento: string | null
  valor: number; saldo: number | null; cpf_cnpj: string | null; nome: string | null; tipo: TipoLinha
  nf: string | null; nf_efetiva: string | null; justificativa: string | null; rotulo: string | null; pendente: boolean
  vinculos: Vinculo[]
  /** "O que foi" digitado na linha (opcional, Thábata 12/12) */
  o_que_foi?: string | null
  /** para onde foi: categoria e "o que foi" do que está ligado (a fatura do cartão aberta nas compras) */
  para_onde?: ParaOnde[]
  /** linha de saque ("SAQUE…"): ganha destinos (U37) */
  saque?: boolean
  /** destinos do saque além das ligações: caixa de uma van, compra ou outro */
  destinos?: DestinoSaque[]
  /** Pix do sócio: a retirada lançada, separada no que é dele e no que é conta da empresa (Tata 30/12) */
  retirada?: RetiradaLinha | null
}
export type RetiradaLinha = { id: string; data: string; valor: number; dele: number; partes: { tipo: 'conta' | 'reserva' | 'caixa'; descricao: string; valor: number }[] }

/** "do sócio R$ 700,00 + Financiamento R$ 400,00" (o que é dele primeiro) */
export function textoRetirada(r: RetiradaLinha): string {
  return [...(r.dele > 0 ? [`do sócio ${formatarReais(r.dele)}`] : []), ...r.partes.map((p) => `${p.descricao} ${formatarReais(p.valor)}`)].join(' + ')
}
export type TipoDestino = 'caixa_van' | 'compra' | 'outro'
export type DestinoSaque = { tipo: TipoDestino; valor: number; van_id?: string | null; van?: string | null; texto?: string | null }
export const ROTULO_DESTINO: Record<TipoDestino, string> = { caixa_van: 'Caixa da van', compra: 'Compra', outro: 'Outro' }
export type ParaOnde = { categoria: string | null; o_que_foi: string | null; valor: number }

/** "Vans › Combustível · Gasolina R$ 100,00 + ..." (o maior primeiro, como vem do banco). */
export function textoParaOnde(lista: ParaOnde[] | undefined, reais: (v: number) => string): string {
  return (lista ?? []).map((p) => [p.categoria, p.o_que_foi].filter(Boolean).join(' · ') + ` ${reais(Math.abs(p.valor))}`).join(' + ')
}
export type Vinculo = {
  tipo: 'lancamento' | 'semana' | 'vale' | 'fatura'; id: string; data: string; valor: number; descricao: string | null
  pessoa: string | null; nf: string | null; automatico?: boolean
}

const br = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`

/** O que vai na coluna NF: a NF, senão a justificativa, senão o tipo (Pró-Labore, Planilha Cartões…). O Pix do sócio vai
 * inteiro como retirada: o contador não vê as contas da empresa pagas com ele (Tata 30/12). */
export const textoNf = (l: Pick<LinhaExtrato, 'nf_efetiva' | 'justificativa' | 'rotulo'>) =>
  l.nf_efetiva ?? l.justificativa ?? l.rotulo ?? ''

/** Aba do mês no formato do extrato da Caixa, com a coluna NF. `mes` = "AAAA-MM-01". */
export function abaExtrato(mes: string, linhas: LinhaExtrato[]): Aba {
  const corpo: Celula[][] = linhas.map((l) => [
    br(l.data_lancamento), br(l.data_movimento), l.historico, l.documento, { reais: l.valor },
    l.saldo == null ? null : { reais: l.saldo }, l.cpf_cnpj, l.nome, textoNf(l),
  ])
  const ultimo = new Date(Date.UTC(+mes.slice(0, 4), +mes.slice(5, 7), 0)).getUTCDate()
  return {
    nome: `${mes.slice(5, 7)}.${mes.slice(2, 4)}`,
    titulo: `Extrato de ${br(mes)} à ${br(mes.slice(0, 8) + ultimo)}`, modelo: 'extrato', larguras: [18, 18, 31, 18, 18, 14, 21, 48, 38],
    colunas: ['Data Lançamento', 'Data Movimento', 'Histórico', 'Documento', 'Valor Lançamento', 'Saldo', 'CPF/CNPJ',
      'Nome/Razão Social', 'NF'],
    linhas: corpo,
  }
}

/** Soma do que está ligado a uma linha e a diferença para o valor do banco (saída: valor negativo). */
export function diferenca(l: Pick<LinhaExtrato, 'valor' | 'vinculos' | 'saque' | 'destinos'>): number {
  const destinos = l.destinos ?? []
  // saque (U37): sem destino nenhum também é diferença (o valor todo), para aparecer na conferência
  if (!l.vinculos.length && !destinos.length && !l.saque) return 0
  const soma = l.vinculos.reduce((s, v) => s + Number(v.valor), 0) + destinos.reduce((s, d) => s + Number(d.valor), 0)
  return Math.round((-l.valor - soma) * 100) / 100
}

/** "Caixa da van · Van 1 R$ 300,00 + Outro · troco R$ 200,00" */
export function textoDestinos(lista: DestinoSaque[] | undefined, reais: (v: number) => string): string {
  return (lista ?? []).map((d) => [ROTULO_DESTINO[d.tipo], d.van, d.texto].filter(Boolean).join(' · ') + ` ${reais(d.valor)}`).join(' + ')
}
