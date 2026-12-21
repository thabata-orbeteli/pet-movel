/** Faturamento por cliente (Tata 21/12): linhas da tela, planilha e PDF. */
import type { FaturamentoCliente } from '../dados/relatorios'
import { formatarReais } from './formatos'
import { rotuloMes } from './fechamento'
import { A4, gerarPdfPaginas, larguraTexto, type ItemPdf, type LinhaPdf } from './pdfSimples'
import { descreverCliente } from './planejamento'
import type { Aba } from './planilha'

/** Mesmo texto do card da Agenda: "Swiss Park L 622 · Priscila" ou "Vila Assunção · Márcia". */
export function nomeComEndereco(l: FaturamentoCliente): string {
  const { condominio, ...c } = l.cliente
  return descreverCliente({ ...c, id: l.cliente_id, restricao_horario: null, condominio: condominio && { ...condominio, id: '' } })
}

/** "Pago", "Pago, a conferir", "Pago em parte", "Não pago" ou "Fatura não gerada". */
export function textoSituacao(l: Pick<FaturamentoCliente, 'situacao' | 'a_conferir'>): string {
  switch (l.situacao) {
    case 'pago': return l.a_conferir ? 'Pago, a conferir' : 'Pago'
    case 'parte': return l.a_conferir ? 'Pago em parte, a conferir' : 'Pago em parte'
    case 'aberto': return 'Não pago'
    case 'sem_fatura': return 'Fatura não gerada'
  }
}

const centavos = (v: number) => Math.round(v * 100) / 100

export function totaisFaturamento(lista: FaturamentoCliente[]) {
  return {
    faturamento: centavos(lista.reduce((s, l) => s + l.valor, 0)),
    clientes: lista.length,
    pagos: lista.filter((l) => l.situacao === 'pago').length,
    emAberto: centavos(lista.reduce((s, l) => s + (l.em_aberto ?? 0), 0)),
  }
}

const dataBr = (d: string) => d.split('-').reverse().join('/')

/** Parte do nome do arquivo: "dezembro de 2026, posição de 21-12-2026" (dá para baixar em dias diferentes sem confundir). */
export function mesEPosicao(mes: string, hoje: string): string {
  return `${rotuloMes(mes)} posição de ${dataBr(hoje).replace(/\//g, '-')}`
}

export function abasFaturamento(lista: FaturamentoCliente[], hoje: string): Aba[] {
  const t = totaisFaturamento(lista)
  return [{
    nome: 'Faturamento por cliente',
    colunas: ['Cliente', 'Valor no mês', `Situação em ${dataBr(hoje)}`, 'Falta pagar'],
    larguras: [50, 16, 26, 16],
    linhas: [
      ...lista.map((l) => [nomeComEndereco(l), { reais: l.valor }, textoSituacao(l),
        l.em_aberto === null ? null : { reais: l.em_aberto }]),
      ['Total', { reais: t.faturamento }, `${t.pagos} de ${t.clientes} pagos`, { reais: t.emAberto }],
    ],
  }]
}

/** Corta o texto com "..." para caber na largura. */
function caber(texto: string, largura: number, tamanho: number): string {
  if (larguraTexto(texto, tamanho) <= largura) return texto
  let t = texto
  while (t && larguraTexto(`${t}...`, tamanho) > largura) t = t.slice(0, -1)
  return `${t.trimEnd()}...`
}

const MARGEM = 40
const DIREITA = A4.largura - MARGEM
const ALTURA_LINHA = 18
/** fim (direita) das colunas de número; a situação começa em X_SITUACAO */
const COL = { valor: 370, falta: DIREITA }
const X_SITUACAO = 385

export function pdfFaturamento(lista: FaturamentoCliente[], mes: string, hoje: string, empresa: string): Uint8Array {
  const paginas: (ItemPdf | LinhaPdf)[][] = []
  let y = 0
  const por = (...i: (ItemPdf | LinhaPdf)[]) => paginas[paginas.length - 1].push(...i)
  const aDireita = (texto: string, fim: number, negrito = false): ItemPdf =>
    ({ texto, y, tamanho: 10, negrito, x: fim - larguraTexto(texto, 10, negrito) })
  const linha = (c: { nome: string; valor: string; situacao: string; falta: string }, negrito = false) => {
    por({ texto: caber(c.nome, COL.valor - 75 - MARGEM, 10), y, tamanho: 10, negrito, x: MARGEM },
      aDireita(c.valor, COL.valor, negrito),
      { texto: caber(c.situacao, 108, 9), y, tamanho: 9, negrito, x: X_SITUACAO }, aDireita(c.falta, COL.falta, negrito),
      { linha: true, y: y + 6, x: MARGEM, ate: DIREITA })
    y += ALTURA_LINHA
  }
  const abrirPagina = () => {
    paginas.push([])
    y = 50
    if (paginas.length === 1) {
      por({ texto: empresa, y, tamanho: 11, x: MARGEM })
      y += 22
      por({ texto: `Faturamento por cliente · ${rotuloMes(mes)}`, y, tamanho: 16, negrito: true, x: MARGEM })
      y += 18
      por({ texto: `Posição em ${dataBr(hoje)}. "Falta pagar" inclui meses anteriores.`, y, tamanho: 10, x: MARGEM })
      y += 28
    }
    linha({ nome: 'Cliente', valor: 'Valor no mês', situacao: 'Situação', falta: 'Falta pagar' }, true)
  }
  abrirPagina()
  for (const l of lista) {
    if (y > A4.altura - 60) abrirPagina()
    linha({
      nome: nomeComEndereco(l), valor: formatarReais(l.valor),
      situacao: textoSituacao(l), falta: l.em_aberto === null ? '-' : formatarReais(l.em_aberto),
    })
  }
  if (y > A4.altura - 60) abrirPagina()
  const t = totaisFaturamento(lista)
  linha({
    nome: 'Total', valor: formatarReais(t.faturamento),
    situacao: `${t.pagos} de ${t.clientes} pagos`, falta: formatarReais(t.emAberto),
  }, true)
  paginas.forEach((p, i) => p.push({ texto: `Página ${i + 1} de ${paginas.length}`, y: A4.altura - 25, tamanho: 9, centro: true }))
  return gerarPdfPaginas(paginas, `Faturamento por cliente - ${rotuloMes(mes)}`)
}
