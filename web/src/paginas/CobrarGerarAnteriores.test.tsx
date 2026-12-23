import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// Banco simulado (R52): gerar_faturas recusa enquanto faltar um mês anterior, como a 0040.
const gerados = new Set<string>()
let recusarNovembro: string | null = null
const rpc = vi.fn(async (nome: string, args: Record<string, unknown>) => {
  if (nome === 'gerar_faturas') {
    const mes = args.p_mes as string
    if (mes === '2026-11-01' && recusarNovembro) return { data: null, error: { code: '22023', message: recusarNovembro } }
    if (mes > '2026-11-01' && !gerados.has('2026-11-01')) {
      return { data: null, error: { code: '22023', message: 'Gere antes as faturas de 11/2026' } }
    }
    gerados.add(mes)
    return { data: null, error: null }
  }
  if (nome === 'resumo_fechamento') {
    return { data: { mes: args.p_mes, fechado: false, fechado_em: null, faturas: 1, bloqueadas: 0, sem_preco: 0, pendentes: [] }, error: null }
  }
  if (nome === 'em_aberto_faturas') return { data: { f1: 120 }, error: null }
  return { data: null, error: null }
})
function consulta(tabela: string) {
  const q = {
    select: () => q, eq: () => q, gte: () => q, lt: () => q, order: () => q,
    range: async () => ({
      data: tabela === 'fatura' && gerados.has('2026-12-01')
        ? [{ id: 'f1', cliente_id: 'c1', total: 120, saldo_anterior: 0, situacao: 'pronta', bloqueada: false, sem_preco: 0,
             enviada_em: null, reenviar: false, cliente: { nome: 'Priscila', contato: [] }, pagamento: [] }]
        : [],
      error: null,
    }),
  }
  return q
}
const canal = vi.hoisted(() => { const c = { on: () => c, subscribe: () => c }; return c })
vi.mock('../lib/supabase', () => ({ supabase: { rpc: (n: string, a: Record<string, unknown>) => rpc(n, a), from: (t: string) => consulta(t), channel: () => canal, removeChannel: () => {} } }))
vi.mock('../lib/van', async (o) => ({ ...(await o<typeof import('../lib/van')>()), hojeSP: () => '2026-12-03' }))

const { default: CobrarClientes } = await import('./CobrarClientes')
const abrir = () => render(<MemoryRouter initialEntries={['/admin/cobrar?mes=2026-12']}><CobrarClientes /></MemoryRouter>)

beforeEach(() => { gerados.clear(); recusarNovembro = null; rpc.mockClear() })

describe('Cobrar clientes gera os meses que faltam (R52)', () => {
  it('banco pede novembro antes: gera novembro, depois dezembro, e mostra as faturas sem aviso', async () => {
    abrir()
    expect(await screen.findByText('Priscila')).toBeInTheDocument()
    const geracoes = rpc.mock.calls.filter(([n]) => n === 'gerar_faturas').map(([, a]) => a.p_mes)
    expect(geracoes).toEqual(['2026-12-01', '2026-11-01', '2026-12-01'])
    expect(screen.queryByText(/Faturas não atualizadas/)).not.toBeInTheDocument()
  })

  it('se o mês anterior também falha, mostra o motivo com link para o mês', async () => {
    recusarNovembro = 'O mês 11/2026 está fechado'
    abrir()
    const aviso = await screen.findByText(/Faturas não atualizadas: O mês 11\/2026 está fechado/)
    expect(aviso.querySelector('a')).toHaveAttribute('href', '/admin/cobrar?mes=2026-11')
  })
})
