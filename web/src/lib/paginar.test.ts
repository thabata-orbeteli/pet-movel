import { describe, expect, it, vi } from 'vitest'
import { buscarTudo } from './paginar'

describe('buscarTudo', () => {
  it('junta páginas até acabar (2.500 linhas em 3 páginas)', async () => {
    const linhas = Array.from({ length: 2500 }, (_, i) => i)
    const pagina = vi.fn(async (de: number, ate: number) => ({ data: linhas.slice(de, ate + 1), error: null }))
    const r = await buscarTudo(pagina)
    expect(r.data).toHaveLength(2500)
    expect(r.data[2499]).toBe(2499)
    expect(pagina).toHaveBeenCalledTimes(3)
    expect(pagina).toHaveBeenNthCalledWith(2, 1000, 1999)
  })

  it('exatamente 1000 linhas: pede mais uma página vazia e para', async () => {
    const pagina = vi.fn(async (de: number) => ({ data: de === 0 ? Array(1000).fill(0) : [], error: null }))
    expect((await buscarTudo(pagina)).data).toHaveLength(1000)
    expect(pagina).toHaveBeenCalledTimes(2)
  })

  it('devolve o erro', async () => {
    const r = await buscarTudo(async () => ({ data: null, error: { code: '42501' } }))
    expect(r.error).toEqual({ code: '42501' })
  })
})
