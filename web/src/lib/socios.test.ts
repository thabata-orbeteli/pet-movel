import { describe, expect, it } from 'vitest'
import { cpfParaGravar, cpfValido, formatarCpf } from './socios'

describe('CPF do sócio', () => {
  it('confere os dígitos verificadores', () => {
    expect(cpfValido('123.456.789-09')).toBe(true)
    expect(cpfValido('98765432100')).toBe(true)
    expect(cpfValido('12345678900')).toBe(false)
    expect(cpfValido('11111111111')).toBe(false)
    expect(cpfValido('1234')).toBe(false)
  })
  it('formata e prepara para gravar', () => {
    expect(formatarCpf('12345678909')).toBe('123.456.789-09')
    expect(formatarCpf(null)).toBe('')
    expect(cpfParaGravar(' 123.456.789-09 ')).toBe('12345678909')
    expect(cpfParaGravar('')).toBeNull()
    expect(() => cpfParaGravar('123.456.789-00')).toThrow('CPF inválido')
  })
})
