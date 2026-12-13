import { beforeEach, describe, expect, it, vi } from 'vitest'
import { limparCacheCnpj, nomePeloCnpj } from './consultaCnpj'

const resposta = (corpo: unknown, status = 200) =>
  Promise.resolve(new Response(JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json' } }))

describe('nomePeloCnpj (U39)', () => {
  beforeEach(() => limparCacheCnpj())

  it('usa o nome fantasia; sem ele, a razão social', async () => {
    const buscar = vi.fn(() => resposta({ nome_fantasia: 'PET LEGAL', razao_social: 'PET LEGAL COMERCIO LTDA' }))
    expect(await nomePeloCnpj('11.222.333/0001-81', buscar)).toBe('PET LEGAL')
    expect(buscar).toHaveBeenCalledWith('https://brasilapi.com.br/api/cnpj/v1/11222333000181', expect.anything())
    limparCacheCnpj()
    expect(await nomePeloCnpj('11222333000181', vi.fn(() => resposta({ nome_fantasia: '', razao_social: 'RAZAO  LTDA' })))).toBe('RAZAO LTDA')
  })

  it('CPF, CNPJ incompleto ou com dígito errado não consultam', async () => {
    const buscar = vi.fn(() => resposta({ nome_fantasia: 'X' }))
    expect(await nomePeloCnpj('529.982.247-25', buscar)).toBeNull()
    expect(await nomePeloCnpj('11222333', buscar)).toBeNull()
    expect(await nomePeloCnpj('11222333000182', buscar)).toBeNull()
    expect(buscar).not.toHaveBeenCalled()
  })

  it('falha da consulta (sem internet, não achado, resposta estranha) devolve null sem erro', async () => {
    expect(await nomePeloCnpj('11222333000181', vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))))).toBeNull()
    expect(await nomePeloCnpj('11222333000181', vi.fn(() => resposta({ message: 'CNPJ não encontrado' }, 404)))).toBeNull()
    limparCacheCnpj()
    expect(await nomePeloCnpj('11222333000181', vi.fn(() => resposta([1, 2])))).toBeNull()
  })

  it('guarda a resposta: o mesmo CNPJ não consulta duas vezes', async () => {
    const buscar = vi.fn(() => resposta({ nome_fantasia: 'PET LEGAL' }))
    await nomePeloCnpj('11222333000181', buscar)
    await nomePeloCnpj('11.222.333/0001-81', buscar)
    expect(buscar).toHaveBeenCalledTimes(1)
  })
})
