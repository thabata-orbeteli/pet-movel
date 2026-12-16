import { describe, expect, it } from 'vitest'
import {
  formatarCep, formatarReais, formatarWhatsApp, lerReais, limparCep, normalizar, whatsappParaBanco,
} from './formatos'

describe('normalizar', () => {
  it('tira acentos e maiúsculas', () => expect(normalizar(' São Caetano ')).toBe('sao caetano'))
})

describe('CEP', () => {
  it('limpa e corta em 8 dígitos', () => expect(limparCep('09750-000x1')).toBe('09750000'))
  it('formata com hífen', () => {
    expect(formatarCep('09750000')).toBe('09750-000')
    expect(formatarCep('0975')).toBe('0975')
  })
})

describe('WhatsApp', () => {
  it.each([
    ['(11) 99999-8888', '+5511999998888'],
    ['11999998888', '+5511999998888'],
    ['+55 11 99999-8888', '+5511999998888'],
    ['011 99999-8888', '+5511999998888'],
    ['(11) 4444-5555', '+551144445555'],
  ])('"%s" vai para o banco como %s', (digitado, banco) => {
    expect(whatsappParaBanco(digitado)).toBe(banco)
  })

  it.each(['', '9999-8888', '123', '+1 41', '+0 415 555 0100'])('"%s" é recusado', (digitado) => {
    expect(whatsappParaBanco(digitado)).toBeNull()
  })

  it('número de fora do Brasil (16/12): "+" e o código do país', () => {
    expect(whatsappParaBanco('+1 415 555 0100')).toBe('+14155550100')
    expect(whatsappParaBanco('+351 912 345 678')).toBe('+351912345678')
    expect(formatarWhatsApp('+1 415 555 0100')).toBe('+14155550100')
  })

  it('formata para exibir', () => {
    expect(formatarWhatsApp('+5511999998888')).toBe('(11) 99999-8888')
    expect(formatarWhatsApp('+551144445555')).toBe('(11) 4444-5555')
    expect(formatarWhatsApp('1199')).toBe('(11) 99')
    expect(formatarWhatsApp('')).toBe('')
  })

  it('o que é formatado volta igual ao banco', () => {
    expect(whatsappParaBanco(formatarWhatsApp('+5511965112022'))).toBe('+5511965112022')
  })
})

describe('dinheiro', () => {
  it('formata em reais', () => {
    expect(formatarReais(1234.5)).toBe('R$ 1.234,50')
    expect(formatarReais(80)).toBe('R$ 80,00')
  })
  it.each([
    ['R$ 1.234,56', 1234.56],
    ['1234,5', 1234.5],
    ['80', 80],
    ['0,05', 0.05],
  ])('lê "%s" como %d', (texto, valor) => expect(lerReais(texto)).toBe(valor))
  it.each([
    ['19.38', 19.38],
    ['150.00', 150],
    ['19,38', 19.38],
    ['1.234', 1234],
    ['1.234.567,8', 1234567.8],
    ['12.5', 12.5],
  ])('ponto e vírgula: "%s" → %d', (texto, valor) => expect(lerReais(texto)).toBe(valor))
  it('recusa negativo e formatos ambíguos', () => {
    expect(lerReais('-10')).toBeNaN()
    expect(lerReais('-10,00')).toBeNaN()
    expect(lerReais('1.2.3')).toBeNaN()
    expect(lerReais('12.345,6.7')).toBeNaN()
  })
  it('vazio é null e lixo é NaN', () => {
    expect(lerReais('  ')).toBeNull()
    expect(lerReais('abc')).toBeNaN()
    expect(lerReais('1,234')).toBeNaN()
  })
})
