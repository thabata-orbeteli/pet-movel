import { describe, expect, it } from 'vitest'
import { MENU_ADMIN, itemAtivo, menuDaEmpresa } from './Layouts'

const todos = MENU_ADMIN.flatMap((m) => (Array.isArray(m) ? [m] : m.itens)).map(([para]) => para)

describe('Menu do admin agrupado (item 3)', () => {
  it('nenhuma tela some do menu', () => {
    for (const para of ['/admin', '/admin/encaixar', '/admin/caixas', '/admin/pedidos', '/admin/fechamento', '/admin/despesas',
      '/admin/contas-a-pagar', '/admin/relatorios', '/admin/clientes', '/admin/condominios', '/admin/precos', '/admin/prestadores',
      '/admin/email', '/admin/cadastros', '/admin/acessos']) expect(todos).toContain(para)
  })
  it('Painel, Relatórios e Previsão ficam à vista, fora dos grupos', () => {
    const soltos = MENU_ADMIN.flatMap((m) => (Array.isArray(m) ? [m[1]] : []))
    expect(soltos).toEqual(expect.arrayContaining(['Painel', 'Relatórios', 'Previsão']))
  })
  it('Previsão é a aba dos Relatórios: só um dos dois fica marcado', () => {
    expect(itemAtivo('/admin/relatorios?aba=previsao', '/admin/relatorios', '?aba=previsao&mes=2026-12')).toBe(true)
    expect(itemAtivo('/admin/relatorios', '/admin/relatorios', '?aba=previsao')).toBe(false)
    expect(itemAtivo('/admin/relatorios', '/admin/relatorios', '?mes=2026-12')).toBe(true)
  })
  it('Agenda não fica marcada em outras telas; Prestadores não marca no pagamento', () => {
    expect(itemAtivo('/admin', '/admin/clientes', '')).toBe(false)
    expect(itemAtivo('/admin', '/admin/semana', '')).toBe(true)
    expect(itemAtivo('/admin/prestadores', '/admin/prestadores/pagamento', '')).toBe(false)
    expect(itemAtivo('/admin/prestadores', '/admin/prestadores/123', '')).toBe(true)
    expect(itemAtivo('/admin/clientes', '/admin/clientes/abc', '')).toBe(true)
  })
})

describe('Módulos por empresa (item 9)', () => {
  const rotulos = (e: Parameters<typeof menuDaEmpresa>[0]) =>
    menuDaEmpresa(e).flatMap((m) => (Array.isArray(m) ? [m[1]] : [m.rotulo, ...m.itens.map(([, r]) => r)]))
  it('sem a informação do banco, tudo aparece', () => {
    expect(rotulos({ nome: 'X', razao_social: null })).toEqual(expect.arrayContaining(['Previsão', 'Despesas', 'E-mail', 'Pedidos da equipe']))
  })
  it('módulo desligado some do menu; o núcleo fica', () => {
    const r = rotulos({ nome: 'X', razao_social: null, modulos: [] })
    expect(r).not.toEqual(expect.arrayContaining(['Previsão']))
    for (const fora of ['Despesas', 'Contas a pagar', 'E-mail', 'Pedidos da equipe']) expect(r).not.toContain(fora)
    for (const fica of ['Painel', 'Agenda', 'Caixas', 'Clientes', 'Relatórios', 'Fechamento e cobrança', 'Pagamento semanal']) expect(r).toContain(fica)
  })
})
