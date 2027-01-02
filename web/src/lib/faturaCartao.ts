/**
 * Fatura do cartão (U24): ler o .xlsx (Data, Descrição, Valor, C/D), ler a parcela da descrição, sugerir
 * fornecedor e categoria e montar a planilha do contador. Leitura do .xlsx com fflate + DOMParser (sem biblioteca
 * nova): basta a primeira aba, textos (compartilhados ou não), números e datas (número de série do Excel ou texto).
 */
import { strFromU8, unzipSync } from 'fflate'
import { formatarDocumento } from './contasPagar'
import { acharCategoria } from './categorias'
import { formatarReais, lerReais, normalizar } from './formatos'
import type { Aba } from './planilha'

export type CelulaLida = string | number | null

const NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'

function xml(arquivos: Record<string, Uint8Array>, nome: string): Document | null {
  const a = arquivos[nome]
  return a ? new DOMParser().parseFromString(strFromU8(a), 'application/xml') : null
}

/** "C12" → 2 (base 0) */
function colunaDe(ref: string): number {
  const letras = ref.replace(/[0-9]/g, '').toUpperCase()
  let n = 0
  for (const l of letras) n = n * 26 + (l.charCodeAt(0) - 64)
  return n - 1
}

/** Primeira aba do .xlsx como grade de células (texto, número ou vazia). */
export function lerXlsx(bytes: Uint8Array): CelulaLida[][] {
  const abas = lerAbas(bytes)
  if (!abas.length) throw new Error('A planilha não tem nenhuma aba')
  return abas[0].grade
}

/** Todas as abas do .xlsx, na ordem do workbook, com o nome de cada uma. */
export function lerAbas(bytes: Uint8Array): { nome: string; grade: CelulaLida[][] }[] {
  let arquivos: Record<string, Uint8Array>
  try {
    arquivos = unzipSync(bytes)
  } catch {
    throw new Error('Não consegui abrir o arquivo: escolha a planilha .xlsx da fatura')
  }
  const compartilhados: string[] = []
  const ss = xml(arquivos, 'xl/sharedStrings.xml')
  if (ss) {
    for (const si of Array.from(ss.getElementsByTagNameNS(NS, 'si'))) {
      compartilhados.push(Array.from(si.getElementsByTagNameNS(NS, 't')).map((t) => t.textContent ?? '').join(''))
    }
  }
  // abas pela ordem do workbook (o nome do arquivo nem sempre é sheetN)
  const wb = xml(arquivos, 'xl/workbook.xml')
  const rels = xml(arquivos, 'xl/_rels/workbook.xml.rels')
  const folhas = Array.from(wb?.getElementsByTagNameNS(NS, 'sheet') ?? [])
  const lista = folhas.length
    ? folhas.map((f, i) => {
        const rid = f.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id')
        const rel = rid && rels ? Array.from(rels.getElementsByTagName('Relationship')).find((x) => x.getAttribute('Id') === rid) : null
        const alvo = rel?.getAttribute('Target')
        return { nome: f.getAttribute('name') ?? `Aba ${i + 1}`, caminho: alvo ? (alvo.startsWith('/') ? alvo.slice(1) : `xl/${alvo}`) : `xl/worksheets/sheet${i + 1}.xml` }
      })
    : [{ nome: 'Aba 1', caminho: 'xl/worksheets/sheet1.xml' }]
  return lista.map((a) => ({ nome: a.nome, grade: lerFolha(xml(arquivos, a.caminho), compartilhados) }))
    .filter((a): a is { nome: string; grade: CelulaLida[][] } => a.grade != null)
}

function lerFolha(folha: Document | null, compartilhados: string[]): CelulaLida[][] | null {
  if (!folha) return null
  const grade: CelulaLida[][] = []
  for (const row of Array.from(folha.getElementsByTagNameNS(NS, 'row'))) {
    const r = Number(row.getAttribute('r') ?? grade.length + 1) - 1
    const linha: CelulaLida[] = []
    let proxima = 0
    for (const c of Array.from(row.getElementsByTagNameNS(NS, 'c'))) {
      const ref = c.getAttribute('r')
      const i = ref ? colunaDe(ref) : proxima
      proxima = i + 1
      const t = c.getAttribute('t')
      const v = c.getElementsByTagNameNS(NS, 'v')[0]?.textContent ?? null
      let valor: CelulaLida = null
      if (t === 's') valor = v == null ? null : compartilhados[Number(v)] ?? null
      else if (t === 'inlineStr') valor = Array.from(c.getElementsByTagNameNS(NS, 't')).map((x) => x.textContent ?? '').join('')
      else if (t === 'str' || t === 'e') valor = v
      else if (t === 'b') valor = v === '1' ? 'VERDADEIRO' : 'FALSO'
      else valor = v == null || v === '' ? null : Number(v)
      linha[i] = typeof valor === 'number' && !Number.isFinite(valor) ? null : valor
    }
    grade[r] = Array.from(linha, (x) => x ?? null)
  }
  return Array.from(grade, (x) => x ?? [])
}

const dataIso = (a: number, m: number, d: number): string | null => {
  const dt = new Date(Date.UTC(a, m - 1, d))
  if (dt.getUTCFullYear() !== a || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null
  return dt.toISOString().slice(0, 10)
}

/**
 * Data da compra: número de série do Excel, "DD/MM/AAAA", "DD/MM/AA", "AAAA-MM-DD" ou "DD/MM" (fatura só com
 * dia e mês: o ano é o da fatura; mês depois do mês da fatura = ano anterior). `mesFatura` = "AAAA-MM-01".
 */
export function lerData(c: CelulaLida, mesFatura: string): string | null {
  if (c == null || c === '') return null
  if (typeof c === 'number') {
    if (c < 20000 || c > 80000) return null
    const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(c) * 86400000)
    return d.toISOString().slice(0, 10)
  }
  const t = c.trim()
  let m = t.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (m) return dataIso(+m[1], +m[2], +m[3])
  m = t.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2}|\d{4}))?$/)
  if (!m) return null
  const anoFat = Number(mesFatura.slice(0, 4))
  const mesFat = Number(mesFatura.slice(5, 7))
  let ano = m[3] ? Number(m[3]) : anoFat
  if (m[3] && m[3].length === 2) ano += 2000
  if (!m[3] && Number(m[2]) > mesFat) ano -= 1
  return dataIso(ano, Number(m[2]), Number(m[1]))
}

/** Valor: número ou texto ("1.234,56", "R$ 10,00", "-5,00"). */
export function lerValor(c: CelulaLida): number | null {
  if (c == null || c === '') return null
  if (typeof c === 'number') return Math.round(c * 100) / 100
  let t = c.replace(/R\$|\s/g, '')
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.')
  const n = Number(t)
  return Number.isFinite(n) && t !== '' ? Math.round(n * 100) / 100 : null
}

/** Parcela na descrição: "2/4", "02 DE 04", "PARC 02/04". */
export function lerParcela(descricao: string): { numero: number; total: number } | null {
  // também a forma colada da planilha antiga ("PTDAUTOPECAS2DE6GUARULHOS")
  const m = descricao.match(/(?<!\d)(\d{1,2})\s*(?:\/|DE)\s*(\d{1,2})(?!\d)(?!\s*\/)/i)
  if (!m) return null
  const numero = Number(m[1])
  const total = Number(m[2])
  return numero >= 1 && total >= 2 && total <= 36 && numero <= total ? { numero, total } : null
}

/** A mesma descrição com outro número de parcela ("PTD 03 DE 05" → "PTD 04 DE 05"), como virá na próxima fatura. */
export function trocarParcela(descricao: string, numero: number): string {
  return descricao.replace(/(?<!\d)(\d{1,2})(?=\s*(?:\/|DE)\s*\d{1,2}(?!\d)(?!\s*\/))/i, (n) => String(numero).padStart(n.length, '0'))
}

export type CompraLida = {
  data: string; descricao: string; valor: number; cd: 'C' | 'D'
  /** colunas opcionais da planilha (Fornecedor, CNPJ, NF, Categoria, Van), quando existirem */
  fornecedor?: string; cnpj?: string; nf?: string; categoria?: string; van?: string
}

/**
 * Compras da planilha: acha o cabeçalho (Data, Descrição, Valor, C/D) e lê as linhas com data, descrição e valor.
 * Linhas sem data (resumo do fim, totais) e de valor zero (anuidade zerada) ficam fora. Sem coluna C/D, valor
 * negativo = C.
 */
export function lerFatura(grade: CelulaLida[][], mesFatura: string): CompraLida[] {
  const txt = (c: CelulaLida) => (typeof c === 'string' ? normalizar(c) : '')
  let cab = -1
  let cData = -1, cDesc = -1, cValor = -1, cCd = -1, cForn = -1, cCnpj = -1, cNf = -1, cCat = -1, cVan = -1
  for (let r = 0; r < Math.min(grade.length, 30) && cab < 0; r++) {
    const l = grade[r].map(txt)
    const d = l.findIndex((x) => x === 'data')
    const s = l.findIndex((x) => x.startsWith('descri'))
    const v = l.findIndex((x) => x.startsWith('valor'))
    if (d >= 0 && s >= 0 && v >= 0) {
      cab = r; cData = d; cDesc = s; cValor = v
      cCd = l.findIndex((x) => ['c/d', 'cd', 'd/c', 'credito/debito', 'debito/credito', 'tipo'].includes(x.replace(/\s/g, '')))
      cForn = l.findIndex((x) => x.startsWith('fornecedor'))
      cCnpj = l.findIndex((x) => x.startsWith('cnpj') || x === 'cpf/cnpj')
      cNf = l.findIndex((x) => ['nf', 'nfe', 'nf-e', 'nota', 'nota fiscal', 'numero da nf'].includes(x))
      cCat = l.findIndex((x) => x.startsWith('categoria'))
      cVan = l.findIndex((x) => x === 'van' || x === 'vans')
    }
  }
  if (cab < 0) throw new Error('Não achei o cabeçalho Data, Descrição, Valor e C/D na primeira aba')
  const compras: CompraLida[] = []
  for (const l of grade.slice(cab + 1)) {
    const data = lerData(l[cData] ?? null, mesFatura)
    const descricao = String(l[cDesc] ?? '').trim()
    const bruto = lerValor(l[cValor] ?? null)
    if (!data || !descricao || bruto == null || bruto === 0) continue
    const letra = cCd >= 0 ? String(l[cCd] ?? '').trim().toUpperCase().charAt(0) : ''
    const cd: 'C' | 'D' = letra === 'C' ? 'C' : letra === 'D' ? 'D' : bruto < 0 ? 'C' : 'D'
    const extra = (c: number, max: number) => {
      const v = c >= 0 ? String(l[c] ?? '').trim() : ''
      return v ? v.slice(0, max) : undefined
    }
    const compra: CompraLida = { data, descricao: descricao.slice(0, 300), valor: Math.abs(bruto), cd }
    const fornecedor = extra(cForn, 120), cnpj = extra(cCnpj, 300), nf = extra(cNf, 200), categoria = extra(cCat, 80)
    if (fornecedor) compra.fornecedor = fornecedor
    if (cnpj) compra.cnpj = cnpj
    if (nf) compra.nf = nf
    if (categoria) compra.categoria = categoria
    const van = extra(cVan, 200)
    if (van) compra.van = van
    compras.push(compra)
  }
  if (!compras.length) throw new Error('A planilha não tem compras com data, descrição e valor')
  return compras
}

/** Total da fatura em centavos exatos: D − C. */
export function totalFatura(compras: { valor: number; cd: 'C' | 'D' }[]): number {
  const c = compras.reduce((s, x) => s + Math.round(x.valor * 100) * (x.cd === 'C' ? -1 : 1), 0)
  return c / 100
}

/** Descrição sem parcela, números e pontuação, para comparar compras parecidas. */
export function baseDescricao(descricao: string): string {
  return normalizar(descricao)
    .replace(/(\d{1,2})\s*(\/|\bde\b)\s*(\d{1,2})/g, ' ')
    .replace(/\bparc(ela)?\b/g, ' ')
    .replace(/[^a-z ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export type Historico = { descricao: string | null; fornecedor_id: string | null; categoria_id: string | null }
export type FornecedorSug = { id: string; nome: string; categoria_id: string | null; ativo: boolean }
/** nome pode ser o rótulo "Grupo › Nome" (D-162) */
export type CategoriaSug = { id: string; nome: string; rotulo?: string }

/** Palavras-chave → categoria "Grupo › Nome" (primeira que bater; D-162). */
export const PALAVRAS_CHAVE: [RegExp, string][] = [
  [/auto ?pecas|autopecas|pecas|parafus|pneu/, 'Vans › Peças e equipamentos'],
  [/mecanic|oficina|borrachar|retifica|funilar|auto ?eletric/, 'Vans › Manutenção'],
  [/lava ?rapido|lavagem|lava jato/, 'Vans › Lavagem'],
  [/estacion|parking|zona azul|estapar|\bzul\b|pare ?azul|pedagio|sem parar|conectcar/, 'Vans › Estacionamento'],
  [/detran|multa/, 'Vans › Multas'],
  [/licenciamento|ipva/, 'Vans › IPVA e licenciamento'],
  [/\bgas\b|glp|ultragaz|liquigas|supergasbras/, 'Aquecedor › Gás'],
  [/afia/, 'Equipamentos de banho e tosa › Afiação de tesouras'],
  [/petz|cobasi|petshop|pet shop|tosador|shampoo|veterin/, 'Insumos › Produtos'],
  [/bandana|laco|gravata|adesivo/, 'Insumos › Laços, bandanas, gravatas e adesivos'],
  [/restaurante|lanchonete|padaria|panificadora|ifood|lanche|almoco/, 'Equipe › Alimentação'],
  [/vivo|claro|tim\b|oi\b|google|microsoft|apple|software|internet/, 'Administrativo › Sistemas e telefone'],
  [/uber|99 ?app|taxi/, 'Transporte › Pessoas'],
  [/juros|financ/, 'Financeiro › Financiamento e juros'],
  [/anuidade|tarifa|iof|encargo/, 'Financeiro › Tarifas'],
  [/mercado|supermerc|limpeza|atacad/, 'Insumos › Água e limpeza'],
]

/**
 * Lojas que vendem de tudo (Thábata 12/12): a categoria nunca é sugerida, nem por compra igual, nem pelo fornecedor,
 * nem por palavra-chave; o Carlos classifica cada compra. Inclui postos (combustível da van ou do gerador). Parcela seguinte continua herdando a da anterior.
 */
export const LOJA_VARIAVEL = new RegExp(
  'mercado ?livre|mercado ?pago|leroy|shopee|amazon|magalu|magazine luiza|americanas|aliexpress|shein|casas bahia|kabum|tok ?stok|carrefour|assai'
  // posto: o combustível pode ser da van ou do gerador (Thábata 12/12)
  + '|posto|combust|gasolina|diesel|etanol|ipiranga|shell|petrobras|br mania',
)

export function lojaVariavel(descricao: string): boolean {
  const n = normalizar(descricao)
  // vendedor nomeado no Mercado Livre/Pago ("MERCADOLIVRE*DOGGLACOS") vende sempre a mesma coisa: segue a compra
  // anterior igual (Thábata 12/12); só o genérico ("MERCADOLIVRE*MERCADOLIVRE") fica sem categoria
  const vendedor = n.match(/mercado ?(livre|pago)\s*\*\s*([a-z0-9 ]+)/)?.[2]?.replace(/\d+\s*de\s*\d+/, '').trim()
  if (vendedor && !/^mercado/.test(vendedor) && !/^(mercadoli|mp|ml)\b/.test(vendedor)) return false
  return LOJA_VARIAVEL.test(n)
}

/**
 * Sugestão de fornecedor e categoria: 1º a última compra com a mesma descrição (sem parcela); depois o fornecedor
 * cujo nome aparece na descrição; a categoria vem da compra igual, do fornecedor, da última compra do mesmo
 * fornecedor e, por fim, das palavras-chave. `historico` = mais recente primeiro.
 */
export function sugerir(descricao: string, historico: Historico[], fornecedores: FornecedorSug[], categorias: CategoriaSug[]):
  { fornecedor_id: string | null; categoria_id: string | null } {
  const base = baseDescricao(descricao)
  const ativos = fornecedores.filter((f) => f.ativo)
  const idsAtivos = new Set(ativos.map((f) => f.id))
  const idsCat = new Set(categorias.map((c) => c.id))
  const igual = historico.find((h) => h.descricao && baseDescricao(h.descricao) === base)
  let fornecedor = igual?.fornecedor_id && idsAtivos.has(igual.fornecedor_id) ? igual.fornecedor_id : null
  if (!fornecedor) {
    const achado = ativos
      .map((f) => ({ f, n: baseDescricao(f.nome) }))
      .filter((x) => x.n.length >= 3 && ` ${base} `.includes(` ${x.n} `))
      .sort((a, b) => b.n.length - a.n.length)[0]
    fornecedor = achado?.f.id ?? null
  }
  let categoria = igual?.categoria_id && idsCat.has(igual.categoria_id) ? igual.categoria_id : null
  if (!categoria && fornecedor) {
    const f = ativos.find((x) => x.id === fornecedor)
    if (f?.categoria_id && idsCat.has(f.categoria_id)) categoria = f.categoria_id
    else {
      const h = historico.find((x) => x.fornecedor_id === fornecedor && x.categoria_id && idsCat.has(x.categoria_id))
      categoria = h?.categoria_id ?? null
    }
  }
  if (!categoria) {
    const nome = PALAVRAS_CHAVE.find(([re]) => re.test(base))?.[1]
    categoria = nome ? acharCategoria(nome, categorias)?.id ?? null : null
  }
  if (lojaVariavel(descricao)) categoria = null
  return { fornecedor_id: fornecedor, categoria_id: categoria }
}

export type LinhaContador = {
  data: string; descricao: string; valor: number; cd: 'C' | 'D'; cnpj: string; nf: string
  /** vai na OBSERVAÇÃO, sem o grupo ("Estacionamento") */
  categoria: string
}

const br = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`

/**
 * Aba do contador no padrão da "PLANILHA CONTROLE CARTÃO" da Tata (31/12): "Fatura cartão vct DD/MM/AAAA" em cima e DATA,
 * DESCRIÇÃO, VALOR, TIPO, CNPJ, NF, OBSERVAÇÃO. Sem fornecedor, van nem linha de total.
 */
export function abaContador(linhas: LinhaContador[], nome: string, vencimento: string): Aba {
  return {
    nome, titulo: `Fatura cartão vct ${br(vencimento)}`, modelo: 'cartao',
    colunas: ['DATA', 'DESCRIÇÃO', 'VALOR', 'TIPO', 'CNPJ', 'NF', 'OBSERVAÇÃO'], larguras: [28, 53, 11, 6, 21, 29, 32],
    linhas: linhas.map((l) => [br(l.data), l.descricao, { reais: l.valor }, l.cd,
      l.cnpj.split(',').map((c) => formatarDocumento(c.trim())).join(', '), l.nf, l.categoria]),
  }
}

export type ParcelaAnterior = {
  data: string; descricao: string; fornecedor_id: string | null; nf: string | null; categoria_id: string | null
  /** valor da parcela (positivo) e CNPJs da compra com vários vendedores */
  valor?: number; cnpjs?: string | null
  /** divisão da parcela anterior ("todas", "uma", "duas", "por_van") e o valor de cada van */
  divisao: string; rateio: { van_id: string; valor: number }[]
}

// ---------------------------------------------------------------- van da linha (D-158)
/** Linha dividida igual pelas vans ativas. */
export const VAN_TODAS = 'todas'
/** Linha com um valor para cada van. */
export const VAN_POR_VALOR = 'por_van'
/** van: VAN_TODAS, o id de uma van ou VAN_POR_VALOR (e então porVan tem o valor de cada van); null = falta escolher. */
export type EscolhaVan = { van: string | null; porVan: Record<string, number | null> }
type VanNome = { id: string; nome: string }

/** Reparte o total pelos pesos em centavos exatos (a sobra de centavo vai para o maior peso). */
export function repartir(total: number, pesos: Record<string, number>): Record<string, number> {
  const ids = Object.keys(pesos).filter((k) => pesos[k] > 0)
  const soma = ids.reduce((s, k) => s + pesos[k], 0)
  const tc = Math.round(total * 100)
  const out: Record<string, number> = {}
  if (!ids.length || soma <= 0) return out
  let usado = 0
  for (const k of ids) { const c = Math.floor((tc * pesos[k]) / soma); out[k] = c; usado += c }
  const maior = ids.reduce((a, b) => (pesos[b] > pesos[a] ? b : a))
  out[maior] += tc - usado
  for (const k of ids) out[k] = out[k] / 100
  return out
}

/** Van da parcela anterior, no valor desta parcela. Van que não está mais ativa: fica para escolher. */
export function vanDaAnterior(a: { divisao: string; rateio: { van_id: string; valor: number }[] }, valor: number,
  ativas: Set<string>): EscolhaVan {
  if (a.divisao === 'todas') return { van: VAN_TODAS, porVan: {} }
  if (!a.rateio.length || a.rateio.some((r) => !ativas.has(r.van_id))) return { van: null, porVan: {} }
  if (a.rateio.length === 1) return { van: a.rateio[0].van_id, porVan: {} }
  const pesos: Record<string, number> = {}
  for (const r of a.rateio) pesos[r.van_id] = Math.abs(r.valor)
  return { van: VAN_POR_VALOR, porVan: repartir(valor, pesos) }
}

function acharVan(texto: string, vans: VanNome[]): VanNome | undefined {
  const t = normalizar(texto).replace(/\s+/g, ' ')
  const num = (x: string) => /^v(?:an)?\s*0*(\d+)$/.exec(x)?.[1]
  const n = num(t)
  return vans.find((v) => normalizar(v.nome) === t) ?? (n ? vans.find((v) => num(normalizar(v.nome)) === n) : undefined)
}

/**
 * Coluna "Van" da planilha: "Todas", "Van 2", "Van 2 e Van 3" (igual entre elas) ou "Van 2 R$ 338,00 + Van 3 R$ 127,50".
 * O que não der para entender (van que não existe, valores que não somam) fica para escolher (null).
 */
export function lerVan(texto: string | undefined, vans: VanNome[], valor: number): EscolhaVan | null {
  const t = (texto ?? '').trim()
  if (!t) return null
  if (/^todas/i.test(normalizar(t))) return { van: VAN_TODAS, porVan: {} }
  const partes = t.split(/\s*\+\s*|\s*;\s*|\s+e\s+|,(?!\d)/i).map((x) => x.trim()).filter(Boolean)
  const achadas: { id: string; valor: number | null }[] = []
  for (const parte of partes) {
    const m = /^(.*?)\s*(?:(?:R\$|:)\s*([\d.,]+))?$/i.exec(parte)
    const v = m ? acharVan(m[1], vans) : undefined
    if (!v || achadas.some((a) => a.id === v.id)) return null
    const x = m?.[2] ? lerReais(m[2]) : null
    if (x != null && (Number.isNaN(x) || x <= 0)) return null
    achadas.push({ id: v.id, valor: x })
  }
  if (achadas.length === 1) return { van: achadas[0].id, porVan: {} }
  const comValor = achadas.filter((a) => a.valor != null)
  if (!comValor.length) return { van: VAN_POR_VALOR, porVan: repartir(valor, Object.fromEntries(achadas.map((a) => [a.id, 1]))) }
  if (comValor.length !== achadas.length) return null
  const porVan = Object.fromEntries(achadas.map((a) => [a.id, a.valor]))
  return somaPorVan(porVan) === Math.round(valor * 100) ? { van: VAN_POR_VALOR, porVan } : null
}

/** Soma dos valores por van, em centavos. */
export function somaPorVan(porVan: Record<string, number | null>): number {
  return Object.values(porVan).reduce<number>((s, x) => s + Math.round((x ?? 0) * 100), 0)
}

/** Texto da van para a planilha do contador (o mesmo formato que lerVan entende). */
export function textoVan(e: EscolhaVan, vans: VanNome[]): string {
  if (e.van === VAN_TODAS) return 'Todas'
  const nome = (id: string) => vans.find((v) => v.id === id)?.nome ?? ''
  if (e.van === VAN_POR_VALOR) {
    return vans.filter((v) => (e.porVan[v.id] ?? 0) > 0).map((v) => `${nome(v.id)} ${formatarReais(e.porVan[v.id]!)}`).join(' + ')
  }
  return e.van ? nome(e.van) : ''
}

/** O que falta na van da linha (null = está certo). */
export function problemaVan(e: EscolhaVan, valor: number): string | null {
  if (!e.van) return 'Escolha a van'
  if (e.van !== VAN_POR_VALOR) return null
  const vals = Object.values(e.porVan).filter((x) => x != null && x !== 0)
  if (vals.some((x) => Number.isNaN(x) || (x as number) < 0)) return 'Valor por van inválido'
  if (vals.length === 0) return 'Diga o valor de cada van'
  const falta = Math.round(valor * 100) - somaPorVan(e.porVan)
  return falta === 0 ? null : `Os valores por van precisam somar ${formatarReais(valor)} (${falta > 0 ? 'faltam' : 'sobram'} ${formatarReais(Math.abs(falta) / 100)})`
}

/** Van para o banco: van_id (uma), nada (todas) ou a lista com o valor de cada van. */
export function vanParaEnvio(e: EscolhaVan): { van_id: string | null; vans?: { van_id: string; valor: number }[] } {
  if (e.van === VAN_POR_VALOR) {
    return { van_id: null, vans: Object.entries(e.porVan).filter(([, x]) => x != null && x > 0).map(([van_id, x]) => ({ van_id, valor: x as number })) }
  }
  return { van_id: e.van === VAN_TODAS ? null : e.van }
}

/**
 * Parcela já importada da mesma compra (Thábata 10/12): mesma data da compra (a fatura repete a data original), mesma
 * descrição sem a parcela e o mesmo número de parcelas, parcela anterior a esta. A mais recente ganha. O valor não
 * entra na comparação (os centavos ficam na primeira parcela).
 */
export function acharParcelaAnterior<T extends { data: string; descricao: string }>(compra: { data: string; descricao: string }, anteriores: T[]): T | null {
  const p = lerParcela(compra.descricao)
  if (!p || p.numero < 2) return null
  const k = chaveCompra(compra.descricao)
  let melhor: { a: T; n: number } | null = null
  for (const a of anteriores) {
    if (a.data !== compra.data) continue
    const q = lerParcela(a.descricao)
    if (!q || q.total !== p.total || q.numero >= p.numero || !mesmaLoja(k, chaveCompra(a.descricao))) continue
    if (!melhor || q.numero > melhor.n) melhor = { a, n: q.numero }
  }
  return melhor?.a ?? null
}

// ---------------------------------------------------------------- vários fornecedores na mesma compra (Thábata 12/12)
/** Parte de uma compra dividida entre fornecedores (Mercado Livre): cada uma com fornecedor, NF, valor e categoria. */
export type Parte = { fornecedor: string | null; nf: string; valor: number | null; categoria: string | null }

const centavos = (v: number) => Math.round(v * 100)

/** O que falta para salvar as partes, ou null. */
export function problemaPartes(partes: Parte[] | undefined, valor: number, van: string | null): string | null {
  if (!partes || partes.length < 2) return null
  if (van === VAN_POR_VALOR) return 'Com vários fornecedores, escolha uma van ou todas'
  if (partes.some((x) => !x.fornecedor)) return 'Escolha o fornecedor de cada parte'
  if (partes.some((x) => x.valor == null || x.valor <= 0)) return 'Diga o valor de cada parte'
  const soma = partes.reduce((s, x) => s + centavos(x.valor ?? 0), 0)
  if (soma !== centavos(valor)) {
    const dif = (centavos(valor) - soma) / 100
    return `As partes precisam somar ${formatarReais(valor)} (${dif > 0 ? 'faltam' : 'passou'} ${formatarReais(Math.abs(dif))})`
  }
  return null
}

/**
 * Parcela seguinte de compra dividida (Thábata 12/12): as partes da parcela anterior (mesma data e descrição, várias
 * linhas), com o mesmo fornecedor, NF e categoria; o valor segue a proporção da anterior (centavos na primeira).
 */
export function partesDaAnterior(compra: { data: string; descricao: string; valor: number }, anteriores: ParcelaAnterior[]): Parte[] | null {
  const a = acharParcelaAnterior(compra, anteriores)
  if (!a) return null
  const irmas = anteriores.filter((x) => x.data === a.data && x.descricao === a.descricao)
  if (irmas.length < 2 || irmas.some((x) => x.valor == null)) return null
  const total = irmas.reduce((s, x) => s + centavos(Math.abs(x.valor!)), 0)
  if (!total) return null
  const alvo = centavos(compra.valor)
  const vals = irmas.map((x) => Math.floor((centavos(Math.abs(x.valor!)) * alvo) / total))
  vals[0] += alvo - vals.reduce((s, v) => s + v, 0)
  return irmas.map((x, k) => ({ fornecedor: x.fornecedor_id, nf: x.nf ?? '', valor: vals[k] / 100, categoria: x.categoria_id }))
}

/** Descrição só com letras, sem a parcela e sem espaços ("PTD AUTO PECAS 02 DE 05 GUARULHOS" → "ptdautopecasguarulhos"). */
export function chaveCompra(descricao: string): string {
  return normalizar(descricao).replace(/(?<!\d)\d{1,2}\s*(\/|de)\s*\d{1,2}(?!\d)/g, ' ').replace(/[^a-z]/g, '')
}

/** Mesma loja: igual, ou uma começa com a outra (o banco às vezes corta a cidade do fim). */
function mesmaLoja(a: string, b: string): boolean {
  if (a === b) return a.length > 0
  const [c, l] = a.length < b.length ? [a, b] : [b, a]
  return c.length >= 6 && l.startsWith(c)
}

/**
 * "12.345.678/0001-90 - 98.765.432/0001-10, 1234567800019" → "12345678000190, 98765432000110, 01234567800019"
 * (como o banco guarda; 13 dígitos = CNPJ sem o zero da frente, que o Excel tira). Número que não é CPF/CNPJ fica de fora.
 */
export function listaCnpjs(texto: string): string | null {
  const out: string[] = []
  for (const parte of texto.split(/\s*[,;\n]\s*|\s+e\s+|\s+-\s+|\s+\/\s+/)) {
    let d = parte.replace(/\D/g, '')
    if (d.length === 13) d = '0' + d
    if ((d.length === 11 || d.length === 14) && !out.includes(d)) out.push(d)
  }
  return out.length ? out.join(', ') : null
}

export type LinhaHistorico = { data: string; descricao: string; cnpj: string | null; nf: string | null; observacao: string | null }

/**
 * Planilha antiga do cartão, uma aba por fatura (nome "MM.AAAA"): em cada aba, o cabeçalho com DATA e DESCRIÇÃO e as
 * colunas opcionais CNPJ, NF e OBSERVAÇÃO. Fica só a linha de parcela que tem algum desses dados.
 */
export function lerHistorico(abas: { nome: string; grade: CelulaLida[][] }[]): LinhaHistorico[] {
  const txt = (c: CelulaLida) => (typeof c === 'string' ? normalizar(c).trim() : '')
  const val = (c: CelulaLida | undefined) => {
    const v = c == null ? '' : String(c).trim()
    return v ? v : null
  }
  const out: LinhaHistorico[] = []
  for (const aba of abas) {
    const m = aba.nome.match(/(\d{1,2})\D+(\d{4})/)
    const mesFatura = m ? `${m[2]}-${m[1].padStart(2, '0')}-01` : null
    if (!mesFatura) continue
    let cab = -1, cData = -1, cDesc = -1, cCnpj = -1, cNf = -1, cObs = -1
    for (let i = 0; i < Math.min(aba.grade.length, 30) && cab < 0; i++) {
      const l = aba.grade[i].map(txt)
      const d = l.findIndex((x) => x === 'data')
      const s = l.findIndex((x) => x.startsWith('descri'))
      if (d >= 0 && s >= 0) {
        cab = i; cData = d; cDesc = s
        cCnpj = l.findIndex((x) => x.startsWith('cnpj'))
        cNf = l.findIndex((x) => x === 'nf' || x === 'nota fiscal')
        cObs = l.findIndex((x) => x.startsWith('observa'))
      }
    }
    if (cab < 0) continue
    for (const l of aba.grade.slice(cab + 1)) {
      const descricao = val(l[cDesc])
      const data = lerData(l[cData] ?? null, mesFatura)
      if (!descricao || !data || !lerParcela(descricao)) continue
      // um ou mais CNPJs (compra com vários vendedores)
      const linha = {
        data, descricao: descricao.slice(0, 300), cnpj: cCnpj >= 0 ? listaCnpjs(val(l[cCnpj]) ?? '') : null,
        nf: cNf >= 0 ? val(l[cNf])?.slice(0, 200) ?? null : null, observacao: cObs >= 0 ? val(l[cObs])?.slice(0, 200) ?? null : null,
      }
      if (linha.cnpj || linha.nf || linha.observacao) out.push(linha)
    }
  }
  return out
}

/** Vencimento sugerido: o dia do cartão no mês da fatura (mês curto: o último dia). */
export function vencimentoSugerido(mes: string, dia: number): string {
  const [a, m] = mes.split('-').map(Number)
  const ultimo = new Date(Date.UTC(a, m, 0)).getUTCDate()
  return `${String(a)}-${String(m).padStart(2, '0')}-${String(Math.min(dia, ultimo)).padStart(2, '0')}`
}
