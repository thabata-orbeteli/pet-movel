// PDF só com texto e linhas finas (Helvetica, sem dependência nova). Usado no recibo de distribuição (U34) e no
// faturamento por cliente (várias páginas).
// Texto em WinAnsi: os acentos do português cabem; o que não couber vira "?".

const LARG = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556,
  556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556,
  833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556,
  556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260,
  334, 584]

/** Largura aproximada do texto em pontos (Helvetica; negrito ~5% mais largo; acento conta como a letra sem acento). */
export function larguraTexto(texto: string, tamanho: number, negrito = false): number {
  let s = 0
  for (const ch of texto.normalize('NFD').replace(/[̀-ͯ]/g, '')) {
    const c = ch.charCodeAt(0)
    s += c >= 32 && c <= 126 ? LARG[c - 32] : 556
  }
  return (s * tamanho * (negrito ? 1.05 : 1)) / 1000
}

/** Quebra o texto em linhas que cabem na largura. */
export function quebrarTexto(texto: string, largura: number, tamanho: number, negrito = false): string[] {
  const linhas: string[] = []
  let atual = ''
  for (const p of texto.split(/\s+/).filter(Boolean)) {
    const tenta = atual ? `${atual} ${p}` : p
    if (atual && larguraTexto(tenta, tamanho, negrito) > largura) {
      linhas.push(atual)
      atual = p
    } else atual = tenta
  }
  if (atual) linhas.push(atual)
  return linhas
}

export type ItemPdf = { texto: string; y: number; tamanho: number; negrito?: boolean; x?: number; centro?: boolean }
/** Linha horizontal fina, de x a ate. */
export type LinhaPdf = { linha: true; y: number; x: number; ate: number }

export const A4 = { largura: 595, altura: 842 }

function winAnsi(texto: string): string {
  let s = ''
  for (const ch of texto) {
    const c = ch.codePointAt(0) ?? 63
    const b = c === 0x2013 || c === 0x2014 ? 45 : c >= 32 && c <= 255 && !(c >= 127 && c < 160) ? c : 63
    const t = String.fromCharCode(b)
    s += t === '(' || t === ')' || t === '\\' ? `\\${t}` : t
  }
  return s
}

function conteudoPagina(itens: (ItemPdf | LinhaPdf)[]): string {
  const { largura, altura } = A4
  return itens.map((i) => {
    if ('linha' in i) return `0.8 G 0.5 w ${i.x.toFixed(2)} ${(altura - i.y).toFixed(2)} m ${i.ate.toFixed(2)} ${(altura - i.y).toFixed(2)} l S`
    const fonte = i.negrito ? 'F2' : 'F1'
    const x = i.centro ? (largura - larguraTexto(i.texto, i.tamanho, i.negrito)) / 2 : (i.x ?? 72)
    return `BT /${fonte} ${i.tamanho} Tf ${x.toFixed(2)} ${(altura - i.y).toFixed(2)} Td (${winAnsi(i.texto)}) Tj ET`
  }).join('\n')
}

/** Monta o PDF de uma página (y medido do topo da página, em pontos). */
export function gerarPdf(itens: ItemPdf[], titulo = 'Documento'): Uint8Array {
  return gerarPdfPaginas([itens], titulo)
}

/** Monta o PDF com uma lista de itens por página. */
export function gerarPdfPaginas(paginas: (ItemPdf | LinhaPdf)[][], titulo = 'Documento'): Uint8Array {
  const { largura, altura } = A4
  // objetos 1 a 4 fixos; depois, a página e o conteúdo dela, um par por página; por último, as informações
  const objPagina = (i: number) => 5 + i * 2
  const objetos = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Kids [${paginas.map((_, i) => `${objPagina(i)} 0 R`).join(' ')}] /Count ${paginas.length} >>`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
    ...paginas.flatMap((itens, i) => {
      const conteudo = conteudoPagina(itens)
      return [
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${largura} ${altura}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${objPagina(i) + 1} 0 R >>`,
        `<< /Length ${conteudo.length} >>\nstream\n${conteudo}\nendstream`,
      ]
    }),
    `<< /Title (${winAnsi(titulo)}) /Producer (Sistema de gestao) >>`,
  ]
  let pdf = '%PDF-1.4\n%\xe2\xe3\xcf\xd3\n'
  const pos: number[] = []
  objetos.forEach((o, i) => {
    pos.push(pdf.length)
    pdf += `${i + 1} 0 obj\n${o}\nendobj\n`
  })
  const xref = pdf.length
  pdf += `xref\n0 ${objetos.length + 1}\n0000000000 65535 f \n`
  pdf += pos.map((p) => `${String(p).padStart(10, '0')} 00000 n \n`).join('')
  pdf += `trailer\n<< /Size ${objetos.length + 1} /Root 1 0 R /Info ${objetos.length} 0 R >>\nstartxref\n${xref}\n%%EOF\n`
  // cada caractere já é um byte (0–255)
  return Uint8Array.from(pdf, (c) => c.charCodeAt(0))
}
