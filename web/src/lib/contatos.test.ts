import { describe, expect, it } from 'vitest'
import { ajustarPrincipais, contatoVazio, faltaCompletar, tornarPrincipal, validarCliente, type Contato } from './contatos'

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

describe('validarCliente com pendência da migração', () => {
  const casa = { nome: 'Bruno', tipo: 'casa' as const, condominio_id: null, rua: '' }
  const em_branco = contatoVazio('x')
  const pend = { endereco: true, contatos: true }

  it('cliente novo continua exigindo CEP e contato', () => {
    const erros = validarCliente({ ...casa, cep: '' }, [em_branco])
    expect(erros).toContain('Informe o CEP (8 números).')
    expect(erros).toContain('Contato 1: informe o nome.')
  })

  it('migrado pode salvar sem CEP e sem contato', () => {
    expect(validarCliente({ ...casa, cep: '' }, [em_branco], pend)).toEqual([])
  })

  it('migrado: o que foi preenchido precisa ser válido', () => {
    expect(validarCliente({ ...casa, cep: '0901' }, [em_branco], pend)).toEqual(['CEP incompleto (8 números).'])
    const parcial = { ...em_branco, nome: 'Ana', whatsapp: null, paga: true }
    expect(validarCliente({ ...casa, cep: '' }, [parcial], pend)).toEqual(['Ana: WhatsApp incompleto.'])
  })

  it('pendência só de endereço mantém a regra dos contatos', () => {
    const erros = validarCliente({ ...casa, cep: '' }, [em_branco], { endereco: true, contatos: false })
    expect(erros).toContain('Contato 1: informe o nome.')
    expect(erros).not.toContain('Informe o CEP (8 números).')
  })

  it('lista o que falta completar', () => {
    expect(faltaCompletar({ ...casa, cep: '' }, [em_branco], pend)).toEqual(['CEP do endereço', 'contato (nome, WhatsApp e papel)'])
    expect(faltaCompletar({ ...casa, cep: '09010000' }, [contato('a', { paga: true })], pend)).toEqual([])
    expect(faltaCompletar({ ...casa, cep: '' }, [em_branco])).toEqual([])
  })
})
