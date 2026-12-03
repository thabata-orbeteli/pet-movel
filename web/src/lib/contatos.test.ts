import { describe, expect, it } from 'vitest'
import { ajustarPrincipais, contatoVazio, tornarPrincipal, validarCliente, type Contato } from './contatos'

const contato = (chave: string, extra: Partial<Contato>): Contato => ({
  ...contatoVazio(chave), nome: chave, whatsapp: '+5511999990000', ...extra,
})

describe('ajustarPrincipais', () => {
  it('o primeiro com o papel vira principal quando não há nenhum', () => {
    const r = ajustarPrincipais([contato('a', { paga: true }), contato('b', { paga: true })])
    expect(r.map((c) => c.principal_paga)).toEqual([true, false])
  })

  it('quem perde o papel perde a marca de principal, e outro assume', () => {
    const r = ajustarPrincipais([
      contato('a', { paga: false, principal_paga: true }),
      contato('b', { paga: true }),
    ])
    expect(r.map((c) => c.principal_paga)).toEqual([false, true])
  })

  it('nunca deixa dois principais no mesmo papel', () => {
    const r = ajustarPrincipais([
      contato('a', { leva_busca: true, principal_leva_busca: true }),
      contato('b', { leva_busca: true, principal_leva_busca: true }),
    ])
    expect(r.filter((c) => c.principal_leva_busca)).toHaveLength(1)
  })
})

describe('tornarPrincipal', () => {
  it('troca o principal do papel', () => {
    const r = tornarPrincipal(
      [contato('a', { agenda: true, principal_agenda: true }), contato('b', { agenda: true })],
      'b', 'agenda',
    )
    expect(r.map((c) => c.principal_agenda)).toEqual([false, true])
  })
})

describe('validarCliente', () => {
  const completo = [contato('Ana', { paga: true, agenda: true, leva_busca: true })]
  const base = { nome: 'Ana', tipo: 'casa' as const, condominio_id: null, cep: '09010000', rua: 'Rua X' }

  it('aceita cliente completo', () => {
    expect(validarCliente(base, completo)).toEqual([])
  })

  it('exige CEP em casa e condomínio quando é de condomínio', () => {
    expect(validarCliente({ ...base, cep: '0901' }, completo)).toContain('Informe o CEP (8 números).')
    expect(validarCliente({ ...base, tipo: 'condominio' }, completo)).toContain('Escolha o condomínio.')
  })

  it('exige contato, papéis e WhatsApp', () => {
    expect(validarCliente(base, [])).toContain('Cadastre pelo menos um contato.')
    const r = validarCliente(base, [contato('Bia', { whatsapp: '119', paga: true })])
    expect(r).toContain('Bia: WhatsApp incompleto.')
    expect(r).toContain('Ninguém tem o papel "Leva e busca".')
  })
})
