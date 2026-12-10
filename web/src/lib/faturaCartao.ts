/**
 * Fatura do cartão (U24): ler o .xlsx (Data, Descrição, Valor, C/D), ler a parcela da descrição, sugerir
 * fornecedor e categoria e montar a planilha do contador. Leitura do .xlsx com fflate + DOMParser (sem biblioteca
 * nova): basta a primeira aba, textos (compartilhados ou não), números e datas (número de série do Excel ou texto).
 */
import { strFromU8, unzipSync } from 'fflate'
import { normalizar } from './formatos'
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

export type CompraLida = {
  data: string; descricao: string; valor: number; cd: 'C' | 'D'
  /** colunas opcionais da planilha (Fornecedor, CNPJ, NF, Categoria), quando existirem */
  fornecedor?: string; cnpj?: string; nf?: string; categoria?: string
}

/**
 * Compras da planilha: acha o cabeçalho (Data, Descrição, Valor, C/D) e lê as linhas com data, descrição e valor.
 * Linhas sem data (resumo do fim, totais) e de valor zero (anuidade zerada) ficam fora. Sem coluna C/D, valor
 * negativo = C.
 */
export function lerFatura(grade: CelulaLida[][], mesFatura: string): CompraLida[] {
  const txt = (c: CelulaLida) => (typeof c === 'string' ? normalizar(c) : '')
  let cab = -1
  let cData = -1, cDesc = -1, cValor = -1, cCd = -1, cForn = -1, cCnpj = -1, cNf = -1, cCat = -1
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
    const fornecedor = extra(cForn, 120), cnpj = extra(cCnpj, 30), nf = extra(cNf, 60), categoria = extra(cCat, 80)
    if (fornecedor) compra.fornecedor = fornecedor
    if (cnpj) compra.cnpj = cnpj
    if (nf) compra.nf = nf
    if (categoria) compra.categoria = categoria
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
export type CategoriaSug = { id: string; nome: string }

/** Palavras-chave → nome da categoria (primeira que bater). */
export const PALAVRAS_CHAVE: [RegExp, string][] = [
  [/auto ?pecas|mecanic|oficina|pneu|borrachar|retifica|funilar/, 'Mecânica'],
  [/posto|combust|gasolina|diesel|etanol|ipiranga|shell|petrobras/, 'Combustível'],
  [/estacion|parking|zona azul|estapar|\bzul\b|pare ?azul/, 'Estacionamento'],
  [/detran|multa|licenciamento|ipva/, 'Multas e licenciamento'],
  [/petz|cobasi|petshop|pet shop|tosador|shampoo|veterin/, 'Produtos'],
  [/restaurante|lanchonete|padaria|ifood|lanche|almoco/, 'Alimentação'],
  [/vivo|claro|tim\b|oi\b|google|microsoft|apple|software|internet/, 'Sistemas e telefone'],
  [/uber|99 ?app|taxi|pedagio|sem parar|conectcar/, 'Transporte'],
  [/anuidade|tarifa|juros|iof|encargo/, 'Tarifas e financiamento'],
  [/mercado|supermerc|limpeza|atacad/, 'Água e limpeza'],
]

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
    categoria = nome ? categorias.find((c) => normalizar(c.nome) === normalizar(nome))?.id ?? null : null
  }
  return { fornecedor_id: fornecedor, categoria_id: categoria }
}

export type LinhaContador = {
  data: string; descricao: string; fornecedor: string; cnpj: string; nf: string; categoria: string; van: string
  valor: number; cd: 'C' | 'D'
}

const br = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`

/** Planilha do contador: Data, Descrição, Fornecedor, CNPJ, NF, Categoria, Van, Valor, C/D e o total no fim. */
export function abaContador(linhas: LinhaContador[]): Aba {
  return {
    nome: 'Fatura do cartão',
    colunas: ['Data', 'Descrição', 'Fornecedor', 'CNPJ', 'NF', 'Categoria', 'Van', 'Valor', 'C/D'],
    linhas: [
      ...linhas.map((l) => [br(l.data), l.descricao, l.fornecedor, l.cnpj, l.nf, l.categoria, l.van, { reais: l.valor }, l.cd]),
      [],
      ['', 'Total D − C', '', '', '', '', '', { reais: totalFatura(linhas) }, ''],
    ],
  }
}

export type ParcelaAnterior = {
  data: string; descricao: string; fornecedor_id: string | null; nf: string | null; categoria_id: string | null; van_id: string | null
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
      const cnpj = cCnpj >= 0 ? (val(l[cCnpj]) ?? '').replace(/\D/g, '') : ''
      const linha = {
        data, descricao: descricao.slice(0, 300), cnpj: cnpj.length === 11 || cnpj.length === 14 ? cnpj : null,
        nf: cNf >= 0 ? val(l[cNf])?.slice(0, 60) ?? null : null, observacao: cObs >= 0 ? val(l[cObs])?.slice(0, 200) ?? null : null,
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
