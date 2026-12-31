import { describe, expect, it } from 'vitest'
import {
  abasClientesParceiro, montarClientesParceiro, resumirReceitas, textoClientesParceiro, totalParceiro, type ReceitaParceria,
} from './parcerias'

const r = (x: Partial<ReceitaParceria>): ReceitaParceria => ({
  id: 'r', data: '2026-12-05', mes: '2026-12-01', parceiroId: 'p1', parceiro: 'Petlove', descricao: null, valor: 10, nf: null, ...x,
})

describe('resumirReceitas', () => {
  it('separa o mês e acumula o ano até o mês, por parceiro', () => {
    const linhas = [
      r({ id: 'a', mes: '2026-10-01', data: '2026-10-03', valor: 100.1, nf: '1' }),
      r({ id: 'b', valor: 50.2, nf: null }),
      r({ id: 'c', parceiroId: 'p2', parceiro: 'Outro', valor: 30, nf: '9' }),
      r({ id: 'd', mes: '2027-01-01', data: '2027-01-02', valor: 999 }),
    ]
    const s = resumirReceitas(linhas, '2026-12-01')
    expect(s.doMes.map((l) => l.id)).toEqual(['c', 'b'])
    expect(s.totalMes).toBe(80.2)
    expect(s.semNf).toBe(1)
    expect(s.porParceiroAno).toEqual([{ parceiro: 'Petlove', total: 150.3, quantidade: 2 }, { parceiro: 'Outro', total: 30, quantidade: 1 }])
    expect(s.totalAno).toBe(180.3)
  })
  it('mês anterior não conta o que veio depois', () => {
    const s = resumirReceitas([r({ mes: '2026-12-01' })], '2026-11-01')
    expect(s.doMes).toEqual([])
    expect(s.totalAno).toBe(0)
  })
})

describe('montarClientesParceiro', () => {
  const clientes = [{ id: 'c1', nome: 'Bruna' }, { id: 'c2', nome: 'Ana' }, { id: 'c3', nome: 'Sem atendimento' }]
  const atend = [
    { data: '2026-12-02', cliente_id: 'c1', itens: [
      { feito: true, pet: { nome: 'Rex' }, servico: { nome: 'Banho' }, valor: { valor: 60 } },
      { feito: null, pet: { nome: 'Rex' }, servico: { nome: 'Tosa' }, valor: { valor: 40.5 } },
      { feito: false, pet: { nome: 'Rex' }, servico: { nome: 'Hidratação' }, valor: { valor: 30 } },
    ] },
    { data: '2026-12-09', cliente_id: 'c2', itens: [{ feito: true, pet: { nome: 'Mel' }, servico: { nome: 'Tosa' }, valor: null }] },
    { data: '2026-12-09', cliente_id: 'x', itens: [{ feito: true, pet: { nome: 'Outro' }, servico: { nome: 'Banho' }, valor: { valor: 99 } }] },
  ]
  it('um cliente por linha, só serviço feito, ajustes da fatura e falta de preço', () => {
    const l = montarClientesParceiro(clientes, atend, { c1: [{ motivo: 'Desconto', valor: -10 }] })
    expect(l.map((x) => x.cliente)).toEqual(['Ana', 'Bruna'])
    const bruna = l[1]
    expect(bruna.dias).toEqual([{ data: '2026-12-02', pets: [{ pet: 'Rex', servicos: ['Banho', 'Tosa'], valor: 100.5 }] }])
    expect(bruna.total).toBe(90.5)
    expect(l[0].semPreco).toBe(true)
    expect(totalParceiro(l)).toBe(90.5)
  })
  it('pagamento em partes: quita o mês mais antigo primeiro e mantém quem está em aberto (Tata 31/12)', () => {
    const contas = {
      c1: { faturas: [{ mes: '2026-12-01', total: 100.5 }], pago: 40 },
      c3: { faturas: [{ mes: '2026-10-01', total: 80 }, { mes: '2026-11-01', total: 50 }], pago: 90 },
    }
    const l = montarClientesParceiro(clientes, atend, {}, '2026-12-01', contas)
    expect(l.map((x) => [x.cliente, x.antes, x.pago, x.falta])).toEqual([
      ['Ana', [], 0, 0], ['Bruna', [], 40, 60.5], ['Sem atendimento', [{ mes: '2026-11-01', valor: 40 }], 0, 40]])
    const t = textoClientesParceiro(l, 'Adriano', 'dezembro 2026')
    expect(t).toContain('Em aberto de novembro de 2026: R$ 40,00')
    expect(t).toContain('*Falta pagar ao todo: R$ 100,50*')
    // no mês seguinte, só com o que falta de dezembro
    expect(montarClientesParceiro(clientes, [], {}, '2027-01-01', { c1: contas.c1 })).toMatchObject([{ cliente: 'Bruna', antes: [{ mes: '2026-12-01', valor: 60.5 }], falta: 60.5 }])
    // pago tudo: não aparece no mês seguinte
    expect(montarClientesParceiro(clientes, [], {}, '2027-01-01', { c1: { ...contas.c1, pago: 100.5 } })).toEqual([])
  })
  it('texto e planilha para mandar ao parceiro', () => {
    const l = montarClientesParceiro(clientes, atend, {})
    const t = textoClientesParceiro(l, 'Adriano', 'dezembro 2026')
    expect(t).toContain('Clientes Adriano · dezembro 2026')
    expect(t).toContain('02/12 · Rex: Banho + Tosa · R$ 100,50')
    expect(t).toContain('a confirmar')
    expect(t).toContain('*Total do mês: R$ 100,50*')
    const [aba] = abasClientesParceiro(l, 'Adriano')
    expect(aba.nome).toBe('Clientes Adriano')
    expect(aba.linhas.at(-1)).toEqual(['Total do mês', '', '', '', { reais: 100.5 }])
  })
})
