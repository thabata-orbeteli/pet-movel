import { describe, expect, it } from 'vitest'
import { filtrar, montarLinhas, numerosDoMes, rotuloMes, saldoDaFatura, somarMeses, type FaturaBanco } from './fechamento'

const f = (x: Partial<FaturaBanco> & { id: string }): FaturaBanco => ({
  cliente_id: x.id, total: 100, saldo_anterior: 0, situacao: 'pronta', bloqueada: false, sem_preco: 0, enviada_em: null,
  reenviar: false, cliente: { nome: `Cliente ${x.id}`, contato: [] }, pagamento: [], ...x,
})

describe('fechamento', () => {
  it('meses', () => {
    expect(rotuloMes('2026-11-01')).toBe('novembro de 2026')
    expect(somarMeses('2026-12-01', 1)).toBe('2027-01-01')
    expect(somarMeses('2027-01-01', -1)).toBe('2026-12-01')
  })

  it('saldo: anterior + total − pagamentos não estornados', () => {
    expect(saldoDaFatura({ total: 100, saldo_anterior: 30, pagamento: [{ valor: 50, estornado_em: null }, { valor: 80, estornado_em: '2026-12-01' }] })).toBe(80)
  })

  it('linhas: quem paga, atendimentos, rótulo e bloqueada', () => {
    const l = montarLinhas([
      f({ id: 'b', situacao: 'paga_parcial', cliente: { nome: 'Bia', contato: [{ nome: 'Rui', principal_paga: true }] } }),
      f({ id: 'a', bloqueada: true, cliente: { nome: 'Ana', contato: [] } }),
    ], { a: 2 })
    expect(l.map((x) => [x.cliente, x.quemPaga, x.atendimentos, x.rotulo])).toEqual([
      ['Ana', 'sem pagador', 2, 'mês em andamento'], ['Bia', 'Rui', 0, 'paga parcial'],
    ])
  })

  it('números do mês saem do saldo, não da situação', () => {
    const l = montarLinhas([
      f({ id: '1', saldo_anterior: 20 }),
      f({ id: '2', situacao: 'enviada', enviada_em: '2026-12-01' }),
      f({ id: '3', situacao: 'paga', pagamento: [{ valor: 100, estornado_em: null }] }),
      f({ id: '4', situacao: 'paga_conferir', pagamento: [{ valor: 40, estornado_em: null }] }),
      f({ id: '5', bloqueada: true }),
      f({ id: '6', situacao: 'paga_parcial', pagamento: [{ valor: 30, estornado_em: null }] }),
      f({ id: '7', situacao: 'enviada', enviada_em: '2026-12-01', reenviar: true }),
    ], {})
    const n = numerosDoMes(l)
    expect(n.aCobrar).toBe(120 + 100 + 60 + 100 + 70 + 100)
    expect(n.comSaldo).toBe(6)
    expect(n.enviadas).toBe(2)
    expect(n.prontasParaEnviar).toBe(3)
    expect(n.pagas).toBe(1)
    expect(n.recebido).toBe(170)
    expect(n.anteriorEmAberto).toBe(20)
    expect(filtrar(l, 'com_saldo')).toHaveLength(6)
    expect(filtrar(l, 'prontas').map((x) => x.id)).toEqual(['1', '6', '7'])   // Tata 31/12: paga em parte e a reenviar também
    expect(filtrar(l, 'conferir').map((x) => x.id)).toEqual(['4'])
  })

  it('R49: o em aberto do banco (dívida acumulada) vale no lugar da conta da própria fatura', () => {
    const f = { id: 'n', cliente_id: 'c', total: 100, saldo_anterior: 0, situacao: 'paga', bloqueada: false, sem_preco: 0,
      enviada_em: null, reenviar: false, cliente: null, pagamento: [] } as unknown as FaturaBanco
    expect(montarLinhas([f], {})[0].saldo).toBe(100)
    const [l] = montarLinhas([f], {}, { n: 0 })
    expect(l.saldo).toBe(0)
    expect(numerosDoMes([l]).aCobrar).toBe(0)
  })

  it('R49: recebido conta o que pagou adiantado e não conta duas vezes o crédito', () => {
    const base = { cliente_id: 'c', situacao: 'paga', bloqueada: false, sem_preco: 0, enviada_em: null, reenviar: false,
      cliente: null, pagamento: [] }
    const nov = { ...base, id: 'n', total: 80, saldo_anterior: 0 } as unknown as FaturaBanco
    const dez = { ...base, id: 'd', total: 80, saldo_anterior: -80 } as unknown as FaturaBanco
    const r = numerosDoMes(montarLinhas([nov, dez], {}, { n: 0, d: 0 }))
    expect(r.recebido).toBe(160)
  })
})


describe('Tata 22/12: endereço na cobrança', () => {
  it('condomínio com torre e apto; casa com rua e bairro', async () => {
    const { localDaFatura } = await import('./fechamento')
    expect(localDaFatura({ nome: 'Ana', contato: [], torre: 'T2', apto: '31', condominio: { nome: 'Domo' } })).toBe('Domo T2 31')
    expect(localDaFatura({ nome: 'Bia', contato: [], rua: 'Rua A', numero: '10', bairro: 'Centro', condominio: null })).toBe('Rua A, 10 · Centro')
    expect(localDaFatura(null)).toBe('')
  })
})
