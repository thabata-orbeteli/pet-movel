import { describe, expect, it } from 'vitest'
import { crc16, limparChave, limparIdentificador, limparTexto, pixCopiaECola } from './pix'

/** Lê o código de volta (id, tamanho, valor) para conferir campos, ordem e tamanhos. */
function lerTLV(t: string): [string, string][] {
  const r: [string, string][] = []
  let i = 0
  while (i < t.length) {
    const id = t.slice(i, i + 2)
    const n = Number(t.slice(i + 2, i + 4))
    r.push([id, t.slice(i + 4, i + 4 + n)])
    i += 4 + n
  }
  if (i !== t.length) throw new Error('TLV quebrado')
  return r
}

describe('Pix copia e cola (BR Code estático)', () => {
  it('exemplo do manual do BR Code do Banco Central, caractere a caractere', () => {
    expect(pixCopiaECola({ chave: '123e4567-e12b-12d1-a456-426655440000', nome: 'Fulano de Tal', cidade: 'BRASILIA' }))
      .toBe('00020126580014br.gov.bcb.pix0136123e4567-e12b-12d1-a456-4266554400005204000053039865802BR5913Fulano de Tal6008BRASILIA62070503***63041D3D')
  })

  it('CRC16-CCITT: valor de referência "123456789" = 29B1', () => {
    expect(crc16('123456789')).toBe('29B1')
  })

  it('valor com centavos, CNPJ com pontuação, nome e cidade sem acento e nos limites', () => {
    const c = pixCopiaECola({
      chave: '19.780.608/0001-04', nome: 'Studio Pet Móvel Serviços Ltda ME', cidade: 'São Bernardo do Campo',
      valor: 300.5, identificador: 'Fatura 2026-11 Priscila!',
    })
    expect(c).toContain('01141978060800010452040000')
    expect(c).toContain('5406300.50')
    expect(c).toContain('5925Studio Pet Movel Servicos')
    expect(lerTLV(c).map(([id]) => id)).toEqual(['00', '26', '52', '53', '54', '58', '59', '60', '62', '63'])
    expect(lerTLV(c)[1][1]).toBe('0014br.gov.bcb.pix011419780608000104')
    expect(lerTLV(lerTLV(c)[8][1])).toEqual([['05', 'Fatura202611Priscila']])
    expect(c).toContain('6015Sao Bernardo do')
    expect(c).toContain('62240520Fatura202611Priscila')
    expect(c.slice(-8, -4)).toBe('6304')
    expect(c.slice(-4)).toBe(crc16(c.slice(0, -4)))
  })

  it('cidade da empresa no banco (R59, D-068): SAO BERNARDO DO cabe inteira no campo 60', () => {
    const c = pixCopiaECola({ chave: '19780608000104', nome: 'STUDIO PET MOVEL', cidade: 'SAO BERNARDO DO', valor: 120 })
    expect(lerTLV(c).find(([id]) => id === '60')).toEqual(['60', 'SAO BERNARDO DO'])
    expect(c.slice(-4)).toBe(crc16(c.slice(0, -4)))
  })

  it('identificador só letras e números até 25; vazio vira ***', () => {
    expect(limparIdentificador('Fatura 11/2026 · Priscila de Souza Lima')).toBe('Fatura112026PrisciladeSou')
    expect(limparIdentificador('')).toBe('***')
    expect(limparIdentificador(null)).toBe('***')
  })

  it('sem valor não leva o campo 54; valor 0,10 sai com dois decimais', () => {
    const sem = pixCopiaECola({ chave: 'a@b.com', nome: 'X', cidade: 'Y' })
    expect(lerTLV(sem).map(([id]) => id)).not.toContain('54')
    expect(pixCopiaECola({ chave: 'a@b.com', nome: 'X', cidade: 'Y', valor: 0.1 })).toContain('54040.10')
    expect(pixCopiaECola({ chave: 'a@b.com', nome: 'X', cidade: 'Y', valor: 19.999 })).toContain('540520.00')
  })

  it('recusa sem chave, sem nome, valor negativo ou que arredonda para zero', () => {
    const k = '19780608000104'
    expect(() => pixCopiaECola({ chave: '', nome: 'X', cidade: 'Y' })).toThrow('Falta a chave Pix')
    expect(() => pixCopiaECola({ chave: k, nome: '', cidade: 'Y' })).toThrow('Faltam o nome e a cidade do recebedor do Pix')
    expect(() => pixCopiaECola({ chave: k, nome: '/// ', cidade: 'Y' })).toThrow('Faltam o nome e a cidade do recebedor do Pix')
    expect(() => pixCopiaECola({ chave: k, nome: 'X', cidade: 'Y', valor: -1 })).toThrow('Valor do Pix inválido')
    expect(() => pixCopiaECola({ chave: k, nome: 'X', cidade: 'Y', valor: 0.004 })).toThrow('Valor do Pix menor que 1 centavo')
    expect(() => pixCopiaECola({ chave: k, nome: 'X', cidade: 'Y', valor: '300.50' as unknown as number })).toThrow('Valor do Pix inválido')
    expect(pixCopiaECola({ chave: k, nome: 'X', cidade: 'Y', valor: 1.005 })).toContain('54041.01')
  })

  it('chave conferida por tipo', () => {
    expect(limparChave('19.780.608/0001-04')).toBe('19780608000104')
    expect(() => limparChave('19.780.608/0001-0')).toThrow('Chave Pix inválida')
    expect(() => limparChave('19.780.608/0001-05')).toThrow('Chave Pix inválida')
    expect(() => limparChave('11999990000')).toThrow('Chave Pix inválida')
    expect(limparChave('+55 (11) 96511-2022')).toBe('+5511965112022')
    expect(limparChave('Fale@StudioPetMovel.com')).toBe('fale@studiopetmovel.com')
    expect(() => limparChave('joão@x.com')).toThrow('e-mail com acento')
    expect(() => limparChave(`${'a'.repeat(80)}@x.com`)).toThrow('longo demais')
    expect(limparChave('123E4567-E12B-12D1-A456-426655440000')).toBe('123e4567-e12b-12d1-a456-426655440000')
    expect(() => limparChave('qualquer coisa')).toThrow('Chave Pix inválida')
  })

  it('nome e cidade: sem acento, pontuação e quebra de linha viram espaço', () => {
    expect(limparTexto('  Ação  & Cia  ', 25)).toBe('Acao Cia')
    expect(limparTexto('S/A, Ltda. - ME', 25)).toBe('S A Ltda ME')
    expect(limparTexto('A\nB\tC', 25)).toBe('A B C')
  })
})
