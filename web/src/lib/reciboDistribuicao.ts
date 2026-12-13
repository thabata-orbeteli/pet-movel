// Recibo de distribuição de lucros (U34): texto do modelo que a Thábata já usa e o PDF.
import { reaisPorExtenso } from './extenso'
import { formatarReais } from './formatos'
import { A4, gerarPdf, quebrarTexto, type ItemPdf } from './pdfSimples'

export type ReciboDistribuicao = {
  numero: number
  valor: number
  mes: string // AAAA-MM-01
  socio: { nome: string; cpf: string | null }
  empresa: { nome: string; razao_social: string | null; cnpj: string | null; endereco: string | null; cidade: string | null }
  anterior: { numero: number; valor: number } | null
}

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro',
  'novembro', 'dezembro']

const so = (t: string | null) => (t ?? '').replace(/\D/g, '')
function cnpjFmt(t: string | null) {
  const n = so(t)
  return n.length === 14 ? `${n.slice(0, 2)}.${n.slice(2, 5)}.${n.slice(5, 8)}/${n.slice(8, 12)}-${n.slice(12)}` : (t ?? '')
}
function cpfFmt(t: string | null) {
  const n = so(t)
  return n.length === 11 ? `${n.slice(0, 3)}.${n.slice(3, 6)}.${n.slice(6, 9)}-${n.slice(9)}` : (t ?? '')
}

/** Número com 3 dígitos (012); acima de 999 fica como está. */
export const numeroRecibo = (n: number) => String(n).padStart(3, '0')

/** "30 de novembro de 2026": último dia do mês da competência. */
export function dataPorExtenso(mes: string): string {
  const [a, m] = mes.split('-').map(Number)
  const ultimo = new Date(Date.UTC(a, m, 0)).getUTCDate()
  return `${ultimo} de ${MESES[m - 1]} de ${a}`
}

/** As linhas do recibo, na ordem do modelo. */
export function textoRecibo(r: ReciboDistribuicao) {
  const [a, m] = r.mes.split('-')
  const valor = formatarReais(r.valor)
  return {
    cabecalho: [
      (r.empresa.razao_social || r.empresa.nome).toUpperCase(),
      r.empresa.cnpj ? `CNPJ: ${cnpjFmt(r.empresa.cnpj)}` : '',
      ...(r.empresa.endereco ?? '').split('\n').map((l) => l.trim()).filter(Boolean),
    ].filter(Boolean),
    titulo: 'Distribuição de Lucro',
    numero: `Recibo No. ${numeroRecibo(r.numero)}`,
    valor,
    associado: `Associado: ${r.socio.nome}`,
    cpf: `CPF. No. ${cpfFmt(r.socio.cpf)}`,
    quantia: `Recebi a quantia de ${valor}, (${reaisPorExtenso(r.valor)}.)`,
    origem: 'Proveniente Antecipação de Lucros.',
    competencia: `Referente à Competência do mês ${m}/${a}.`,
    localData: `${r.empresa.cidade ? `${r.empresa.cidade}, ` : ''}${dataPorExtenso(r.mes)}`,
    assinatura: r.socio.nome,
  }
}

export function pdfRecibo(r: ReciboDistribuicao): Uint8Array {
  const t = textoRecibo(r)
  const itens: ItemPdf[] = []
  let y = 80
  t.cabecalho.forEach((l, i) => { itens.push({ texto: l, y, tamanho: i === 0 ? 14 : 11, negrito: i === 0, centro: true }); y += 18 })
  y += 30
  itens.push({ texto: t.titulo, y, tamanho: 16, negrito: true, centro: true })
  y += 50
  const corpo = (texto: string, negrito = false) => { itens.push({ texto, y, tamanho: 12, negrito }); y += 28 }
  corpo(t.numero, true)
  corpo(t.valor, true)
  corpo(t.associado)
  corpo(t.cpf)
  quebrarTexto(t.quantia, A4.largura - 144, 12).forEach((l) => { itens.push({ texto: l, y, tamanho: 12 }); y += 17 })
  y += 11
  corpo(t.origem)
  corpo(t.competencia)
  y += 40
  itens.push({ texto: t.localData, y, tamanho: 12, centro: true })
  y += 90
  itens.push({ texto: '_______________________________________', y, tamanho: 12, centro: true })
  y += 18
  itens.push({ texto: t.assinatura, y, tamanho: 12, centro: true })
  return gerarPdf(itens, `Recibo ${numeroRecibo(r.numero)} - Distribuição de Lucro`)
}

/** Nome do arquivo: recibo-012-2026-11-nome.pdf */
export function arquivoRecibo(r: ReciboDistribuicao): string {
  const nome = r.socio.nome.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
  return `recibo-${numeroRecibo(r.numero)}-${r.mes.slice(0, 7)}-${nome}.pdf`
}
