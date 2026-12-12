import { describe, expect, it } from 'vitest'
import { cnpjValido, diasDoMes, mudarMes, proximaMarcacao, validarPrestador, valorComissao, valorVigente } from './prestadores'

describe('valorVigente', () => {
  const h = [
    { vigencia_inicio: '2026-01-01', valor: 140 },
    { vigencia_inicio: '2026-06-01', valor: 150 },
  ]
  it('usa o mais recente até a data', () => {
    expect(valorVigente(h, '2026-05-31')?.valor).toBe(140)
    expect(valorVigente(h, '2026-06-01')?.valor).toBe(150)
    expect(valorVigente(h, '2026-12-03')?.valor).toBe(150)
  })
  it('não há valor antes do primeiro início', () => {
    expect(valorVigente(h, '2025-12-31')).toBeNull()
  })
})

describe('valorComissao', () => {
  it('próprio ou padrão', () => {
    expect(valorComissao(null, 25)).toBe(25)
    expect(valorComissao(undefined, 25)).toBe(25)
    expect(valorComissao(0, 25)).toBe(0)
    expect(valorComissao(30, 25)).toBe(30)
  })
})

describe('diasDoMes', () => {
  it('começa na segunda e deixa de fora vazio (dezembro de 2026 começa numa terça)', () => {
    const s = diasDoMes(2026, 12)
    expect(s[0]).toEqual([null, '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06'])
    expect(s.every((x) => x.length === 7)).toBe(true)
    expect(s.flat().filter(Boolean)).toHaveLength(31)
    expect(s.at(-1)!.at(-1)).toBeNull()
  })
  it('mês que começa na segunda não tem vazio no início (junho de 2026)', () => {
    expect(diasDoMes(2026, 6)[0][0]).toBe('2026-06-01')
  })
  it('fevereiro bissexto', () => {
    expect(diasDoMes(2028, 2).flat().filter(Boolean)).toHaveLength(29)
  })
})

describe('mudarMes', () => {
  it('vira o ano', () => {
    expect(mudarMes(2026, 12, 1)).toEqual({ ano: 2027, mes: 1 })
    expect(mudarMes(2026, 1, -1)).toEqual({ ano: 2025, mes: 12 })
    expect(mudarMes(2026, 5, 1)).toEqual({ ano: 2026, mes: 6 })
  })
})

describe('proximaMarcacao', () => {
  it('alterna sem marcação → vem → não vem → sem marcação', () => {
    expect(proximaMarcacao(null)).toBe(true)
    expect(proximaMarcacao(true)).toBe(false)
    expect(proximaMarcacao(false)).toBeNull()
  })
})

describe('validarPrestador', () => {
  const ok = { nome: 'Angélica', funcao: 'banhista' as const, forma_pagamento: 'diaria' as const, whatsapp: '' }
  it('aceita cadastro completo, com ou sem WhatsApp', () => {
    expect(validarPrestador(ok)).toEqual([])
    expect(validarPrestador({ ...ok, whatsapp: '(11) 98888-1234' })).toEqual([])
  })
  it('aponta o que falta', () => {
    expect(validarPrestador({ nome: ' ', funcao: null, forma_pagamento: null, whatsapp: '' })).toHaveLength(3)
    expect(validarPrestador({ ...ok, whatsapp: '(11) 9888' })).toEqual(['O WhatsApp está incompleto ou inválido.'])
  })
})

describe('CNPJ do prestador (U36)', () => {
  it('confere os dígitos verificadores', () => {
    expect(cnpjValido('11.222.333/0001-81')).toBe(true)
    expect(cnpjValido('11222333000100')).toBe(false)
    expect(cnpjValido('11111111111111')).toBe(false)
  })
  it('CNPJ errado vira erro do cadastro; vazio passa', () => {
    const base = { nome: 'Zé', funcao: 'banhista' as const, forma_pagamento: 'diaria' as const, whatsapp: '' }
    expect(validarPrestador({ ...base, cnpj: '11222333000100' })).toEqual(['CNPJ inválido: confira os números.'])
    expect(validarPrestador({ ...base, cnpj: '' })).toEqual([])
  })
})
