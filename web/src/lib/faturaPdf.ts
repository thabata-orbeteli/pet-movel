/**
 * U81 (Tata 21/12): fatura do cartão em PDF (Cartões Caixa) → as mesmas linhas da planilha (Data, Descrição, Valor, C/D).
 *
 * O texto vem do pdf.js com a posição (x, y) de cada pedaço. A página tem duas colunas e a descrição das parcelas às
 * vezes quebra a linha ("MERCADOLIVRE 04 DE" / "05"), então cada lançamento é montado a partir do valor (que termina
 * em D ou C): na mesma altura ficam a data e a descrição; logo abaixo, só a continuação curta da descrição.
 * Fica de fora: "TOTAL DA FATURA ANTERIOR", "OBRIGADO PELO PAGAMENTO", linhas "Total…" e tudo sem D/C (juros,
 * boleto, limites). Linha sem data (anuidade) leva a data de fechamento e vai para "conferir"; nunca some.
 */

export type PedacoPdf = { pagina: number; x: number; y: number; texto: string; larguraPagina: number }

export type LinhaPdf = { data: string; descricao: string; valor: number; cd: 'C' | 'D'; conferir?: string }

export type LeituraPdf = {
  linhas: LinhaPdf[]
  /** "Valor total desta fatura" do PDF (null se não achou) */
  total: number | null
  /** fechamento "DD/MM/AAAA" (data das linhas sem data) */
  fechamento: string | null
}

const VALOR = /^(-?[\d.]+,\d{2})\s?([DC])$/
const DATA_CURTA = /^\d{2}\/\d{2}$/
const IGNORAR = /^(total\b|total da fatura anterior|obrigado pelo pagamento|valor total desta fatura)/i
const MESMA_LINHA = 2.5
const CONTINUACAO = 7

const numero = (t: string) => Number(t.replace(/\./g, '').replace(',', '.'))
const limpar = (t: string) => t.replace(/\s+/g, ' ').trim()

type Cabecalho = { y: number; xData: number; xDesc: number; xCidade: number | null }

/** Lança as linhas de uma coluna (pedaços da mesma página e do mesmo lado). */
function lerColuna(pedacos: PedacoPdf[], fechamento: string | null): LinhaPdf[] {
  const usados = new Set<PedacoPdf>()
  // cabeçalhos "Data · Descrição · Cidade/País" (a posição de cada coluna da tabela)
  const cabecalhos: Cabecalho[] = []
  for (const p of pedacos) {
    if (p.texto.trim() !== 'Descrição') continue
    const naLinha = pedacos.filter((q) => Math.abs(q.y - p.y) <= MESMA_LINHA)
    const data = naLinha.find((q) => q.texto.trim() === 'Data')
    const cidade = naLinha.find((q) => /^cidade/i.test(q.texto.trim()))
    cabecalhos.push({ y: p.y, xData: data?.x ?? p.x - 20, xDesc: p.x, xCidade: cidade?.x ?? null })
  }
  const cabecalhoDe = (y: number): Cabecalho | null =>
    cabecalhos.filter((c) => c.y > y).sort((a, b) => a.y - b.y)[0] ?? cabecalhos.sort((a, b) => b.y - a.y)[0] ?? null

  const valores = pedacos.filter((p) => VALOR.test(p.texto.trim())).sort((a, b) => b.y - a.y)
  const linhas: LinhaPdf[] = []
  for (const v of valores) {
    const [, bruto, cd] = VALOR.exec(v.texto.trim())!
    const cab = cabecalhoDe(v.y)
    const limiteDesc = cab?.xCidade != null ? cab.xCidade - 3 : v.x - 40
    const naLinha = pedacos.filter((p) => p !== v && Math.abs(p.y - v.y) <= MESMA_LINHA && p.x < v.x)
    const data = naLinha.find((p) => DATA_CURTA.test(p.texto.trim()) && (!cab || p.x < cab.xDesc - 2))
    const desc = naLinha.filter((p) => p !== data && p.x < limiteDesc).sort((a, b) => a.x - b.x)
    // continuação logo abaixo (ex.: "05" de "04 DE 05"), alinhada com a descrição
    const xDesc = desc[0]?.x ?? cab?.xDesc ?? 0
    const cont = pedacos.filter((p) => !usados.has(p) && p.y < v.y - MESMA_LINHA + 0.5 && p.y >= v.y - CONTINUACAO
      && Math.abs(p.x - xDesc) <= 4 && /^\d{1,2}$/.test(p.texto.trim()))
    const descricao = limpar([...desc, ...cont].map((p) => p.texto).join(' '))
    ;[v, ...naLinha, ...cont].forEach((p) => usados.add(p))
    if (!descricao || IGNORAR.test(descricao) || numero(bruto) === 0) continue
    const linha: LinhaPdf = { data: data?.texto.trim() ?? fechamento?.slice(0, 5) ?? '', descricao, valor: numero(bruto), cd: cd as 'C' | 'D' }
    if (!data) linha.conferir = fechamento ? `sem data na fatura: usei o fechamento (${fechamento})` : 'sem data na fatura'
    linhas.push(linha)
  }
  return linhas
}

export function montarLinhasPdf(pedacos: PedacoPdf[]): LeituraPdf {
  const textos = pedacos.map((p) => p.texto)
  const fechamento = textos.map((t) => /aprovadas até (?:o )?dia (\d{2}\/\d{2}\/\d{4})/i.exec(t)?.[1]).find(Boolean) ?? null

  let total: number | null = null
  for (const p of pedacos) {
    if (!/^valor total desta fatura$/i.test(p.texto.trim())) continue
    const ao = pedacos.filter((q) => q.pagina === p.pagina && q !== p && Math.abs(q.y - p.y) <= MESMA_LINHA && q.x > p.x)
      .sort((a, b) => a.x - b.x)
      .map((q) => /R\$\s*([\d.]+,\d{2})/.exec(q.texto)?.[1]).find(Boolean)
    if (ao) total = numero(ao)
  }

  const linhas: LinhaPdf[] = []
  const paginas = [...new Set(pedacos.map((p) => p.pagina))].sort((a, b) => a - b)
  for (const pg of paginas) {
    const daPagina = pedacos.filter((p) => p.pagina === pg)
    const meio = (daPagina[0]?.larguraPagina ?? 0) / 2
    for (const lado of [daPagina.filter((p) => p.x < meio), daPagina.filter((p) => p.x >= meio)]) {
      linhas.push(...lerColuna(lado, fechamento))
    }
  }
  return { linhas, total, fechamento }
}

/** Grade igual à da planilha (Data, Descrição, Valor, C/D), para seguir pelo mesmo caminho do .xlsx. */
export function gradeDaLeitura(l: LeituraPdf): (string | number | null)[][] {
  return [['Data', 'Descrição', 'Valor', 'C/D'], ...l.linhas.map((x) => [x.data, x.descricao, x.valor, x.cd])]
}

/** Diferença (em reais) entre o que foi lido (D − C) e o total do PDF; null se o PDF não trouxe o total. */
export function diferencaTotal(l: LeituraPdf): number | null {
  if (l.total == null) return null
  const lido = l.linhas.reduce((s, x) => s + Math.round(x.valor * 100) * (x.cd === 'D' ? 1 : -1), 0)
  return (lido - Math.round(l.total * 100)) / 100
}
