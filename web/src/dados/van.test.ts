import { IDBFactory } from 'fake-indexeddb'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// banco falso do supabase-js: cada from() devolve uma "query" encadeável que resolve com `respostas[tabela]`
const respostas: Record<string, { data: unknown; error: unknown }> = {}
let falharRede = false
const consultas: { tabela: string; campos: string }[] = []
function query(tabela: string) {
  const q: Record<string, unknown> = {}
  for (const m of ['eq', 'order', 'in', 'not']) q[m] = () => q
  q.select = (campos: string) => { consultas.push({ tabela, campos }); return q }
  q.then = (ok: (v: unknown) => void, falha: (e: unknown) => void) =>
    (falharRede ? Promise.reject(new TypeError('Failed to fetch')) : Promise.resolve(respostas[tabela])).then(ok, falha)
  return q
}
vi.mock('../lib/supabase', () => ({ supabase: { from: (t: string) => query(t) } }))

beforeEach(() => {
  ;(globalThis as { indexedDB?: IDBFactory }).indexedDB = new IDBFactory()
  falharRede = false
  consultas.length = 0
  respostas.atendimento = { data: [{ id: 'a1', ordem: 1, situacao: 'agendado', cliente: { id: 'c1', nome: 'Bruno' }, itens: [] }], error: null }
  respostas.v_contato_equipe = { data: [{ cliente_id: 'c1', nome: 'Bruno', quem_e: 'dono', principal: true }], error: null }
  respostas.pet = { data: [{ id: 'p1', nome: 'Luna', cliente_id: 'c1' }], error: null }
  respostas.servico = { data: [{ id: 's1', nome: 'Banho' }], error: null }
  respostas.escala = { data: [{ prestador_id: 'e1', funcao: 'motorista', confirmado_em: null }], error: null }
  respostas.v_prestador_equipe = { data: [{ id: 'e1', nome: 'Leonardo' }], error: null }
})

const { carregarDiaVan } = await import('./van')

describe('lista do dia da van (dados)', () => {
  it('busca sem valores nem telefone e guarda no celular; sem sinal devolve a guardada', async () => {
    const l = await carregarDiaVan('v1', '2026-12-03')
    expect(l.semSinal).toBe(false)
    expect(l.contatos).toHaveLength(1)
    expect(l.pets).toEqual([{ id: 'p1', nome: 'Luna', cliente_id: 'c1' }])
    expect(l.servicos).toEqual([{ id: 's1', nome: 'Banho' }])
    expect(l.escala).toHaveLength(1)
    expect(l.equipe).toEqual([{ id: 'e1', nome: 'Leonardo' }])
    expect(consultas.map((c) => c.campos).join(' ')).not.toMatch(/valor|preco|whatsapp|comissao/)
    falharRede = true
    const guardada = await carregarDiaVan('v1', '2026-12-03')
    expect(guardada.semSinal).toBe(true)
    expect(guardada.atendimentos.map((a) => a.id)).toEqual(['a1'])
  })

  it('celular sem rede (23/12): nem tenta o banco, a guardada vem na hora', async () => {
    await carregarDiaVan('v1', '2026-12-03')
    consultas.length = 0
    const rede = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    expect((await carregarDiaVan('v1', '2026-12-03')).semSinal).toBe(true)
    expect(consultas).toHaveLength(0)
    rede.mockRestore()
  })

  it('sem sinal e nada guardado: repassa o erro', async () => {
    falharRede = true
    await expect(carregarDiaVan('v1', '2026-12-04')).rejects.toThrow()
  })
})
