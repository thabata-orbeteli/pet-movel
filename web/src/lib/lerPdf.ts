import type { PedacoPdf } from './faturaPdf'

/**
 * Texto do PDF com a posição de cada pedaço, lido no navegador (pdf.js, sem servidor). O pdf.js só é baixado quando
 * alguém sobe um PDF.
 */
export async function lerPedacosPdf(bytes: Uint8Array): Promise<PedacoPdf[]> {
  const pdfjs = await import('pdfjs-dist')
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString()
  const doc = await pdfjs.getDocument({ data: bytes }).promise
  const pedacos: PedacoPdf[] = []
  for (let n = 1; n <= doc.numPages; n++) {
    const pagina = await doc.getPage(n)
    const largura = pagina.getViewport({ scale: 1 }).width
    const conteudo = await pagina.getTextContent()
    for (const it of conteudo.items) {
      if (!('str' in it) || !it.str.trim()) continue
      pedacos.push({ pagina: n, x: it.transform[4], y: it.transform[5], texto: it.str, larguraPagina: largura })
    }
  }
  return pedacos
}
