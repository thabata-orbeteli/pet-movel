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
    expect(rotaInicial('admin')).toBe('/admin/painel')
    expect(rotaInicial('van')).toBe('/van')
    expect(rotaInicial(null)).toBe('/entrar')
  })
})

describe('regra igual na Edge Function', () => {
  it('front e função geram o mesmo e-mail', async () => {
    const funcao = await import('../../../supabase/functions/_shared/login.ts')
    for (const nome of ['VAN 01', 'van 3', 'admin', 'Dev', 'Fínânceiro', '  ']) {
      expect(funcao.loginParaEmail(nome)).toBe(loginParaEmail(nome))
    }
  })
})

describe('validarPedido (Edge Function acessos)', () => {
  it('valida criar, senha e ativo', async () => {
    const { validarPedido } = await import('../../../supabase/functions/_shared/login.ts')
    const van = '00000000-0000-0000-0000-000000000001'
    expect(validarPedido({ acao: 'criar', login: 'VAN 01', nome: 'Van 1', perfil: 'van', van_id: van, senha: '123456' }))
      .toMatchObject({ pedido: { acao: 'criar', van_id: van } })
    expect(validarPedido({ acao: 'criar', login: 'VAN 01', nome: 'Van 1', perfil: 'van', senha: '123456' }))
      .toEqual({ erro: 'Escolha a van.' })
    expect(validarPedido({ acao: 'criar', login: 'admin', nome: 'Carlos', perfil: 'admin', senha: '123' }))
      .toEqual({ erro: 'A senha precisa de pelo menos 6 caracteres.' })
    expect(validarPedido({ acao: 'criar', login: 'x', nome: 'X', perfil: 'dono', senha: '123456' }))
      .toEqual({ erro: 'Perfil inválido.' })
    expect(validarPedido({ acao: 'senha', usuario_id: van, senha: 'nova-senha' })).toMatchObject({ pedido: { acao: 'senha' } })
    expect(validarPedido({ acao: 'ativo', usuario_id: van, ativo: 'sim' })).toEqual({ erro: 'Informe se o acesso fica ativo.' })
    expect(validarPedido({ acao: 'apagar' })).toEqual({ erro: 'Ação desconhecida.' })
  })
})

describe('mensagens de falha parcial da Edge Function acessos', () => {
  it('dizem o que aconteceu e pedem para tentar de novo', async () => {
    const f = await import('../../../supabase/functions/_shared/login.ts')
    for (const m of [f.ERRO_SESSOES_SENHA, f.ERRO_SESSOES_DESATIVAR, f.ERRO_BLOQUEIO, f.ERRO_DESBLOQUEIO]) {
      expect(m).toMatch(/Tente .*de novo\.$/)
    }
  })
  it('aceita o e-mail inteiro digitado no lugar do nome', () => {
    expect(loginParaEmail('dev@acesso.studiopetmovel.com.br')).toBe('dev@acesso.studiopetmovel.com.br')
    expect(loginParaEmail('VAN 01@acesso.studiopetmovel.com.br')).toBe('van01@acesso.studiopetmovel.com.br')
  })
})
