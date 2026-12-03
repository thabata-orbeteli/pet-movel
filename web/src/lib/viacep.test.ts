import { describe, expect, it, vi } from 'vitest'
import { buscarCep } from './viacep'

const resposta = (corpo: unknown, ok = true) =>
  vi.fn().mockResolvedValue({ ok, json: async () => corpo }) as unknown as typeof fetch

describe('buscarCep', () => {
  it('preenche rua, bairro e cidade', async () => {
    const f = resposta({ logradouro: 'Rua Jurubatuba', bairro: 'Centro', localidade: 'São Bernardo do Campo', uf: 'SP' })
    expect(await buscarCep('09725-000', f)).toEqual({
      rua: 'Rua Jurubatuba', bairro: 'Centro', cidade: 'São Bernardo do Campo', uf: 'SP',
    })
    expect(f).toHaveBeenCalledWith('https://viacep.com.br/ws/09725000/json/', expect.anything())
  })

  it('CEP inexistente devolve null', async () => {
    expect(await buscarCep('00000000', resposta({ erro: true }))).toBeNull()
  })

  it('falha da API devolve null', async () => {
    expect(await buscarCep('09725000', resposta({}, false))).toBeNull()
    const quebrada = vi.fn().mockRejectedValue(new Error('sem rede')) as unknown as typeof fetch
    expect(await buscarCep('09725000', quebrada)).toBeNull()
  })

  it('CEP incompleto nem consulta', async () => {
    const f = resposta({})
    expect(await buscarCep('0972', f)).toBeNull()
    expect(f).not.toHaveBeenCalled()
  })
})
