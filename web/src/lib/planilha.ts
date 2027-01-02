/**
 * Planilhas .xlsx geradas no navegador (T78; requisito: "todos os relatórios podem ser baixados em .xlsx, um
 * arquivo por relatório"). Escreve o mínimo do formato (uma aba por tabela, textos e números) e compacta com
 * fflate. Dinheiro vai como número com o formato "R$ #.##0,00" (o Excel mostra com vírgula no Brasil).
 */
import { strToU8, zipSync } from 'fflate'

/** Célula: texto, número, dinheiro ({ reais }) ou vazia. */
export type Celula = string | number | { reais: number } | null | undefined
/** `larguras`: largura de cada coluna em letras (opcional; sem ela, a largura padrão do Excel). */
export type Aba = {
  nome: string; colunas: string[]; linhas: Celula[][]; larguras?: number[]
  /** linha em cima do cabeçalho ("Fatura cartão vct 15/12/2026") */
  titulo?: string
  /** visual das planilhas que o contador já recebia: 'cartao' = cabeçalho amarelo e bordas; 'extrato' = cabeçalho no centro */
  modelo?: 'cartao' | 'extrato'
}

const esc = (t: string) =>
  t.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '') // controles que o XML não aceita
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** "A", "B", …, "Z", "AA" */
export function letraColuna(i: number): string {
  let s = ''
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s
  return s
}

/** Nome de aba aceito pelo Excel: até 31 letras, sem []:*?/\ e sem repetir. */
function nomesAbas(abas: Aba[]): string[] {
  const usados = new Set<string>()
  return abas.map((a, i) => {
    let n = (a.nome.replace(/[[\]:*?/\\]/g, ' ').trim() || `Aba ${i + 1}`).slice(0, 31)
    while (usados.has(n.toLowerCase())) n = `${n.slice(0, 28)} ${i + 1}`
    usados.add(n.toLowerCase())
    return n
  })
}

function celula(ref: string, c: Celula, estilo?: number): string {
  if (c === null || c === undefined || c === '') return ''
  const s = estilo ? ` s="${estilo}"` : ''
  if (typeof c === 'number') return Number.isFinite(c) ? `<c r="${ref}"${s}><v>${c}</v></c>` : ''
  if (typeof c === 'object') return Number.isFinite(c.reais) ? `<c r="${ref}" s="${estilo ?? 1}"><v>${c.reais}</v></c>` : ''
  return `<c r="${ref}" t="inlineStr"${s}><is><t xml:space="preserve">${esc(c)}</t></is></c>`
}

function folha(a: Aba): string {
  const topo = a.titulo ? 1 : 0
  const cab = a.modelo === 'cartao' ? 3 : a.modelo === 'extrato' ? 6 : 2
  // no modelo do contador o dinheiro vai sem "R$" e, no cartão, toda célula tem borda (até a vazia)
  const estilo = (c: Celula) => {
    const dinheiro = typeof c === 'object' && c !== null
    return a.modelo === 'cartao' ? (dinheiro ? 5 : 4) : a.modelo === 'extrato' && dinheiro ? 7 : undefined
  }
  const linhas = [...(a.titulo ? [[a.titulo]] : []), a.colunas, ...a.linhas].map((l, r) =>
    `<row r="${r + 1}">${l.map((c, i) => {
      const ref = `${letraColuna(i)}${r + 1}`
      if (r <= topo) return celula(ref, c, r < topo ? 2 : cab)
      return (a.modelo === 'cartao' && (c == null || c === '') ? `<c r="${ref}" s="4"/>` : celula(ref, c, estilo(c)))
    }).join('')}</row>`)
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    (a.larguras?.length ? `<cols>${a.larguras.map((l, i) => `<col min="${i + 1}" max="${i + 1}" width="${l}" customWidth="1"/>`).join('')}</cols>` : '') +
    `<sheetData>${linhas.join('')}</sheetData></worksheet>`
}

const ESTILOS = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
  '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
  '<numFmts count="1"><numFmt numFmtId="164" formatCode="&quot;R$&quot; #,##0.00"/></numFmts>' +
  '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>' +
  '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFFFF00"/></patternFill></fill></fills>' +
  '<borders count="2"><border/><border><left style="thin"/><right style="thin"/><top style="thin"/><bottom style="thin"/></border></borders>' +
  '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
  '<cellXfs count="8"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
  '<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
  '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>' +
  // 3 a 5: cartão (cabeçalho amarelo, texto e dinheiro com borda); 6 e 7: extrato (cabeçalho no centro, dinheiro)
  '<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center"/></xf>' +
  '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1"/>' +
  '<xf numFmtId="4" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"/>' +
  '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="center"/></xf>' +
  '<xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs>' +
  '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
  '</styleSheet>'

/** Os bytes do arquivo .xlsx com uma aba por tabela. */
export function gerarXlsx(abas: Aba[]): Uint8Array {
  const nomes = nomesAbas(abas.length ? abas : [{ nome: 'Planilha', colunas: [], linhas: [] }])
  const lista = abas.length ? abas : [{ nome: 'Planilha', colunas: [], linhas: [] }]
  const arquivos: Record<string, Uint8Array> = {
    '[Content_Types].xml': strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
      '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
      lista.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('') +
      '</Types>'),
    '_rels/.rels': strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
      '</Relationships>'),
    'xl/workbook.xml': strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' +
      nomes.map((n, i) => `<sheet name="${esc(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('') +
      '</sheets></workbook>'),
    'xl/_rels/workbook.xml.rels': strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      lista.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('') +
      `<Relationship Id="rId${lista.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
      '</Relationships>'),
    'xl/styles.xml': strToU8(ESTILOS),
  }
  lista.forEach((a, i) => { arquivos[`xl/worksheets/sheet${i + 1}.xml`] = strToU8(folha(a)) })
  return zipSync(arquivos)
}

/** Nome do arquivo só com letras, números, espaços e ". _ -" (o app do computador estraga os outros). */
export function nomeArquivo(relatorio: string, mes: string): string {
  return `${relatorio} ${mes}`.normalize('NFC').replace(/[^\p{L}\p{N} ._-]/gu, ' ').replace(/\s+/g, ' ').trim() + '.xlsx'
}

/** Baixa a planilha no navegador. */
export function baixarPlanilha(arquivo: string, abas: Aba[]): void {
  baixarArquivo(arquivo, gerarXlsx(abas), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
}

/** Baixa no navegador um arquivo montado na tela (planilha, PDF). */
export function baixarArquivo(arquivo: string, bytes: Uint8Array, tipo: string): void {
  const blob = new Blob([bytes as BlobPart], { type: tipo })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = arquivo
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
