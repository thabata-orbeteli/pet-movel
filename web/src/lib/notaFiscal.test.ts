import { describe, expect, it } from 'vitest'
import { erroDocumento, mascararDocumento, nfParaGravar, tipoDocumento } from './notaFiscal'

describe('nota fiscal do cliente', () => {
  it('máscara de CPF e de CNPJ conforme o tamanho', () => {
    expect(mascararDocumento('1234')).toBe('123.4')
    expect(mascararDocumento('12345678909')).toBe('123.456.789-09')
    expect(mascararDocumento('11222333000181')).toBe('11.222.333/0001-81')
    expect(mascararDocumento('11.222.333/0001-8199')).toBe('11.222.333/0001-81')
  })
  it('tipo sai do número', () => {
    expect(tipoDocumento('123.456.789-09')).toBe('PF')
    expect(tipoDocumento('11222333000181')).toBe('PJ')
    expect(tipoDocumento('')).toBeNull()
  })
  it('vazio é aceito; válido passa; dígito errado e incompleto dão erro', () => {
    expect(erroDocumento(null)).toBeNull()
    expect(erroDocumento('')).toBeNull()
    expect(erroDocumento('123.456.789-09')).toBeNull()
    expect(erroDocumento('11.222.333/0001-81')).toBeNull()
    expect(erroDocumento('123.456.789-00')).toMatch(/CPF da nota inválido/)
    expect(erroDocumento('11.222.333/0001-00')).toMatch(/CNPJ da nota inválido/)
    expect(erroDocumento('1234567')).toMatch(/incompleto/)
  })
  it('grava só dígitos e vazio como nulo', () => {
    expect(nfParaGravar({ emite_nf: true, nf_documento: '123.456.789-09', nf_nome: '  Maria ' }))
      .toEqual({ emite_nf: true, nf_documento: '12345678909', nf_nome: 'Maria' })
    expect(nfParaGravar({ emite_nf: true, nf_documento: '', nf_nome: ' ' }))
      .toEqual({ emite_nf: true, nf_documento: null, nf_nome: null })
  })
})
