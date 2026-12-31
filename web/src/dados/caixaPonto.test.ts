import { IDBFactory } from 'fake-indexeddb'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { somarDiasData } from '../lib/pontoAdmin'
import { hojeSP } from '../lib/van'

// relativos a hoje: o celular só guarda listas dos últimos 2 dias (com data fixa o teste quebrava dias depois)
const HOJE = hojeSP()
const ONTEM = somarDiasData(HOJE, -1)

let falhar = false
const respostas: Record<string, unknown> = {}
function query(tabela: string) {
  const q: Record<string, unknown> = {}
  for (const m of ['select', 'eq', 'neq', 'order', 'in', 'is', 'gte', 'lt', 'limit', 'maybeSingle']) q[m] = () => q
  q.then = (ok: (v: unknown) => void, erro: (e: unknown) => void) =>
    (falhar ? Promise.reject(new TypeError('Failed to fetch')) : Promise.resolve({ data: respostas[tabela], error: null })).then(ok, erro)
  return q
}
const rpc = (f: string) => (falhar ? Promise.reject(new TypeError('Failed to fetch')) : Promise.resolve({ data: respostas[f], error: null }))
vi.mock('../lib/supabase', () => ({ supabase: { from: (t: string) => query(t), rpc: (f: string) => rpc(f) } }))

const { carregarCaixa, carregarCaixasDoDia } = await import('./caixa')
const { carregarPonto } = await import('./ponto')

beforeEach(() => {
  ;(globalThis as { indexedDB?: IDBFactory }).indexedDB = new IDBFactory()
  falhar = false
  respostas.caixa_van = { id: 'cx', data: ONTEM, saldo_inicial: 100, fechado_em: null }
  respostas.movimento_caixa = []
  respostas.categoria_gasto = [{ id: 'g1', nome: 'Gasolina' }]
  respostas.atendimento = []
  respostas.v_prestador_equipe = [{ id: 'p1', nome: 'Larissa' }]
  respostas.prestadores_do_ponto = [{ id: 'b', nome: 'José Bispo', na_escala: true }]
  respostas.ponto_de_hoje = []
})

describe('caixa e ponto sem sinal (R34)', () => {
  it('caixa: sem sinal devolve o guardado; dia novo sem nada guardado abre vazio com as listas', async () => {
    await carregarCaixa('v1', ONTEM)
    falhar = true
    const g = await carregarCaixa('v1', ONTEM)
    expect(g).toMatchObject({ semSinal: true, caixa: { id: 'cx' }, categorias: [{ id: 'g1', nome: 'Gasolina' }] })
    const novo = await carregarCaixa('v1', HOJE)
    expect(novo).toMatchObject({ semSinal: true, caixa: null, categorias: [{ id: 'g1', nome: 'Gasolina' }], equipe: [{ id: 'p1', nome: 'Larissa' }] })
  })

  it('ponto: sem sinal usa as pessoas guardadas', async () => {
    await carregarPonto(ONTEM)
    falhar = true
    expect(await carregarPonto(HOJE)).toEqual({ pessoas: [{ id: 'b', nome: 'José Bispo', na_escala: true }], hoje: {}, semSinal: true, antigo: true })
  })

  it('nada guardado e sem sinal: erro', async () => {
    falhar = true
    await expect(carregarPonto(ONTEM)).rejects.toThrow()
    await expect(carregarCaixa('v1', ONTEM)).rejects.toThrow()
  })
})

describe('Caixa das vans com van desativada (31/12)', () => {
  it('aparece no dia em que teve caixa e some no dia sem caixa', async () => {
    respostas.van = [{ id: 'v1', nome: 'Van 1', ativa: true }, { id: 'v3', nome: 'Van 3', ativa: false }]
    respostas.caixa_van = [{ id: 'cx3', van_id: 'v3', saldo_inicial: 100, fechado_em: null }]
    expect((await carregarCaixasDoDia(ONTEM)).map((c) => [c.vanNome, c.caixa?.id])).toEqual([['Van 1', undefined], ['Van 3', 'cx3']])
    respostas.caixa_van = []
    expect((await carregarCaixasDoDia(ONTEM)).map((c) => c.vanNome)).toEqual(['Van 1'])
  })
})
