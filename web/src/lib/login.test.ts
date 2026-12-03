import { describe, expect, it } from 'vitest'
import { DOMINIO_LOGIN, loginParaEmail, rotaInicial } from './login'

const email = (u: string) => `${u}@${DOMINIO_LOGIN}`

describe('loginParaEmail', () => {
  it.each([
    ['VAN 01', 'van01'],
    ['van 01', 'van01'],
    ['Van01', 'van01'],
    ['  VAN 1 ', 'van01'],
    ['VAN 03', 'van03'],
    ['van 003', 'van03'],
    ['admin', 'admin'],
    ['ADMIN', 'admin'],
    [' Dev ', 'dev'],
  ])('"%s" → %s', (digitado, usuario) => {
    expect(loginParaEmail(digitado)).toBe(email(usuario))
  })

  it('ignora acentos e símbolos', () => {
    expect(loginParaEmail('Fínânceiro!')).toBe(email('financeiro'))
  })

  it('devolve null quando não há nome', () => {
    expect(loginParaEmail('   ')).toBeNull()
    expect(loginParaEmail('--')).toBeNull()
  })
})

describe('rotaInicial', () => {
  it('admin vai para /admin, van para /van, sem perfil para /entrar', () => {
    expect(rotaInicial('admin')).toBe('/admin')
    expect(rotaInicial('van')).toBe('/van')
    expect(rotaInicial(null)).toBe('/entrar')
  })
})
