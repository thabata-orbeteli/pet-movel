import { beforeEach, describe, expect, it, vi } from 'vitest'

// Banco simulado que corta em 1000 linhas por consulta, como o Supabase (R50).
type Linha = Record<string, unknown>
const tabelas: Record<string, Linha[]> = {}
const rpc = vi.fn()
const pedidos: { tabela: string; de: number; ate: number }[] = []

function consulta(tabela: string) {
  const filtros: ((l: Linha) => boolean)[] = []
  const ordens: string[] = []
  const q = {
    select: () => q,
    eq: (c: string, v: unknown) => { filtros.push((l) => l[c] === v); return q },
    gte: (c: string, v: string) => { filtros.push((l) => String(l[c]) >= v); return q },
    lt: (c: string, v: string) => { filtros.push((l) => String(l[c]) < v); return q },
    order: (c: string) => { ordens.push(c); return q },
    limit: () => q,
    maybeSingle: () => Promise.resolve({ data: { chave_pix: '12345678000199' }, error: null }),
    range: (de: number, ate: number) => {
      pedidos.push({ tabela, de, ate })
      const linhas = (tabelas[tabela] ?? []).filter((l) => filtros.every((f) => f(l)))
      linhas.sort((a, b) => {
        for (const c of ordens) { const x = String(a[c]), y = String(b[c]); if (x !== y) return x < y ? -1 : 1 }
        return 0
      })
      const fim = Math.min(ate, de + 999) // limite do servidor
      return Promise.resolve({ data: linhas.slice(de, fim + 1), error: null })
    },
  }
  return q
}

vi.mock('../lib/supabase', () => ({
  supabase: { from: (t: string) => consulta(t), rpc: (...a: unknown[]) => rpc(...a) },
}))

const { carregarCobranca } = await import('./cobranca')
const { carregarFechamento } = await import('./fechamento')

const MES = '2026-12-01'
const pad = (n: number, t = 4) => String(n).padStart(t, '0')

beforeEach(() => {
  pedidos.length = 0
  // 1.100 faturas de dezembro e 50 de novembro (não podem entrar)
  tabelas.fatura = [
    ...Array.from({ length: 1100 }, (_, i) => ({
      id: `f${pad(i)}`, cliente_id: `c${pad(i)}`, mes: MES, total: 100, saldo_anterior: 0, situacao: 'aberta',
      bloqueada: false, sem_preco: 0, enviada_em: null, reenviar: false, token: `t${i}`,
      cliente: { nome: `Cliente ${i}`, forma_cobranca: 'mensal', contato: [{ nome: 'Ana', whatsapp: '5511999990000', principal_paga: true }] },
      pagamento: [],
    })),
    ...Array.from({ length: 50 }, (_, i) => ({ id: `n${pad(i)}`, cliente_id: `c${pad(i)}`, mes: '2026-11-01', total: 80 })),
  ]
  // 1.200 atendimentos finalizados de um mesmo cliente, um por dia/ordem, espalhados em dezembro
  tabelas.atendimento = Array.from({ length: 1200 }, (_, i) => ({
    id: `a${pad(i)}`, cliente_id: 'c0000', situacao: 'finalizado',
    data: `2026-12-${pad((i % 30) + 1, 2)}`, ordem: Math.floor(i / 30),
    itens: [{ feito: true, pet: { nome: `Pet ${pad(i)}` }, servico: { nome: 'Banho' } }],
  }))
  rpc.mockReset().mockImplementation((nome: string, args: Record<string, unknown>) => {
    if (nome === 'em_aberto_faturas') {
      return Promise.resolve({ data: Object.fromEntries((args.p_faturas as string[]).map((id) => [id, 100])), error: null })
    }
    if (nome === 'resumo_fechamento') {
      return Promise.resolve({ data: { mes: MES, fechado: false, fechado_em: null, faturas: 1100, bloqueadas: 0, sem_preco: 0, pendentes: [] }, error: null })
    }
    return Promise.resolve({ data: null, error: null })
  })
})

describe('listas grandes da etapa 4 vêm inteiras (R50)', () => {
  it('cobrança: todas as faturas do mês e todos os dias no texto', async () => {
    const d = await carregarCobranca(MES)
    expect(d.faturas).toHaveLength(1100)
    expect(d.faturas.every((f) => f.mes === MES)).toBe(true)
    const pets = d.faturas.find((f) => f.clienteId === 'c0000')!.dias.flatMap((x) => x.pets)
    expect(pets).toHaveLength(1200)
    expect(d.faturas.find((f) => f.clienteId === 'c0000')!.dias).toHaveLength(30)
    // em aberto vem do banco, para todas as faturas
    expect(rpc).toHaveBeenCalledWith('em_aberto_faturas', { p_faturas: expect.arrayContaining(['f0000', 'f1099']) })
    expect(d.faturas.every((f) => f.emAberto === 100)).toBe(true)
    expect(pedidos.filter((p) => p.tabela === 'atendimento').length).toBeGreaterThan(1)
  })

  it('fechamento: todas as faturas e a contagem de atendimentos completa', async () => {
    const d = await carregarFechamento(MES, MES)
    expect(d.faturas).toHaveLength(1100)
    expect(d.atendimentos.c0000).toBe(1200)
    expect(Object.keys(d.emAberto)).toHaveLength(1100)
  })
})
