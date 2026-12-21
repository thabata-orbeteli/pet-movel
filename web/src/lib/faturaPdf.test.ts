import { describe, expect, it } from 'vitest'
import { diferencaTotal, gradeDaLeitura, montarLinhasPdf, type PedacoPdf } from './faturaPdf'
import { lerFatura } from './faturaCartao'

// Amostra sintética no formato do PDF dos Cartões Caixa (duas colunas; nomes e valores inventados)
const W = 595
const p = (pagina: number, x: number, y: number, texto: string): PedacoPdf => ({ pagina, x, y, texto, larguraPagina: W })
const pedacos: PedacoPdf[] = [
  // página 1: resumo (nada daqui entra)
  p(1, 340, 750, 'VALOR TOTAL DESTA FATURA'), p(1, 402, 727, 'R$ 361,49'), p(1, 399, 388, '361,49'),
  // página 2, coluna da direita: guia de consumo, anuidade sem data e compras
  p(2, 305, 753, 'que vencem no próximo mês aprovadas até dia 30/11/2026.)'),
  p(2, 307, 691, 'Data'), p(2, 331, 691, 'Descrição'), p(2, 428, 691, 'Cidade/País'), p(2, 533, 691, 'Crédito/Débito'),
  p(2, 307, 675, '30/10'), p(2, 331, 675, 'TOTAL DA FATURA ANTERIOR'), p(2, 546, 675, '1.000,00D'),
  p(2, 307, 668, '16/11'), p(2, 331, 668, 'OBRIGADO PELO PAGAMENTO'), p(2, 546, 668, '1.000,00C'),
  p(2, 307, 661, '30/11'), p(2, 331, 661, 'CASHBACK TESTE'), p(2, 552, 661, '2,50C'),
  p(2, 307, 609, 'Total'), p(2, 549, 609, '2,50 C'),
  p(2, 305, 564, 'ANUIDADE TESTE 10/'), p(2, 391, 564, '12'), p(2, 551, 564, '12,50D'),
  p(2, 305, 200, 'ANUIDADE'), p(2, 554, 200, '0,00D'),
  p(2, 311, 538, 'Data'), p(2, 331, 538, 'Descrição'), p(2, 428, 538, 'Cidade/País'), p(2, 533, 538, 'Crédito/Débito'),
  p(2, 315, 530, '03/11'), p(2, 331, 530, 'LOJA ALFA'), p(2, 428, 530, 'SAO PAULO'), p(2, 552, 530, '100,00D'),
  p(2, 315, 394, '16/02'), p(2, 331, 394, 'LOJA BETA 10 DE 10'), p(2, 428, 394, 'SANTO ANDRE'), p(2, 550, 394, '1.050,00D'),
  p(2, 307, 260, 'Total COMPRAS PARCELADAS'), p(2, 544, 260, '1.150,00D'),
  // página 3, coluna da esquerda: parcela que quebra a linha ("04 DE" / "05") e o total da fatura
  p(3, 34, 767, 'Data'), p(3, 54, 767, 'Descrição'), p(3, 151, 767, 'Cidade/País'), p(3, 256, 767, 'Crédito/Débito'),
  p(3, 54, 752, 'LOJA GAMA 04 DE'), p(3, 38, 751, '11/08'), p(3, 151, 751, 'OSASCO'), p(3, 273, 751, '110,27D'), p(3, 54, 747, '05'),
  p(3, 38, 733, '12/11'), p(3, 54, 733, 'LOJA DELTA'), p(3, 121, 733, '01 DE 04'), p(3, 151, 733, 'OSASCO'), p(3, 275, 733, '41,22D'),
  p(3, 83, 549, 'Valor total desta fatura'), p(3, 177, 549, 'R$ 1.311,49 D'),
]

describe('fatura do cartão em PDF (U81)', () => {
  const l = montarLinhasPdf(pedacos)

  it('lê só os lançamentos, junta a parcela quebrada e ignora anterior, pagamento, totais e zerados', () => {
    expect(l.linhas.map((x) => `${x.data} ${x.descricao} ${x.valor}${x.cd}`)).toEqual([
      '30/11 CASHBACK TESTE 2.5C',
      '30/11 ANUIDADE TESTE 10/ 12 12.5D',
      '03/11 LOJA ALFA 100D',
      '16/02 LOJA BETA 10 DE 10 1050D',
      '11/08 LOJA GAMA 04 DE 05 110.27D',
      '12/11 LOJA DELTA 01 DE 04 41.22D',
    ])
  })

  it('linha sem data leva o fechamento e fica marcada para conferir', () => {
    expect(l.fechamento).toBe('30/11/2026')
    expect(l.linhas[1].conferir).toMatch(/fechamento/)
    expect(l.linhas.filter((x) => x.conferir)).toHaveLength(1)
  })

  it('a soma (D − C) bate com o "Valor total desta fatura"', () => {
    expect(l.total).toBe(1311.49)
    expect(diferencaTotal(l)).toBe(0)
    expect(diferencaTotal({ ...l, total: 1300 })).toBe(11.49)
  })

  it('segue pelo mesmo caminho da planilha (ano da parcela antiga vem do mês da fatura)', () => {
    const compras = lerFatura(gradeDaLeitura(l), '2026-12-01')
    expect(compras).toHaveLength(6)
    expect(compras[3]).toMatchObject({ data: '2026-02-16', descricao: 'LOJA BETA 10 DE 10', valor: 1050, cd: 'D' })
  })
})
