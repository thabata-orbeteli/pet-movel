import { describe, expect, it } from 'vitest'
import { GRUPOS, MENU_ADMIN, PRINCIPAIS, itemAtivo, menuDaEmpresa } from './Layouts'

const todos = MENU_ADMIN.flatMap((m) => (Array.isArray(m) ? [m] : m.itens)).map(([para]) => para)

describe('Menu do admin (opção B, Tata 19/12)', () => {
  it('nenhuma tela some do menu e as que só abriam por dentro de outras ganham lugar', () => {
    for (const para of ['/admin', '/admin/encaixar', '/admin/caixas', '/admin/pedidos', '/admin/fechamento', '/admin/despesas',
      '/admin/relatorios', '/admin/relatorios?aba=previsao', '/admin/painel', '/admin/clientes', '/admin/condominios', '/admin/precos',
      '/admin/prestadores', '/admin/prestadores/pagamento', '/admin/cadastros', '/admin/acessos',
      '/admin/cobrancas', '/admin/contabilidade', '/admin/prestadores/ponto', '/admin/prestadores/reservas'])
      expect(todos).toContain(para)
  })
  it('5 telas do dia a dia à vista e 4 grupos', () => {
    expect(PRINCIPAIS.map(([, r]) => r)).toEqual(['Painel', 'Agenda', 'Pendências', 'Clientes', 'Caixa das vans', 'Pedidos da equipe'])
    expect(GRUPOS.map((g) => g.rotulo)).toEqual(['Gestão', 'Financeiro', 'Equipe', 'Configurações'])
  })
  it('Previsão é a aba dos Relatórios: só um dos dois fica marcado', () => {
    expect(itemAtivo('/admin/relatorios?aba=previsao', '/admin/relatorios', '?aba=previsao&mes=2026-12')).toBe(true)
    expect(itemAtivo('/admin/relatorios', '/admin/relatorios', '?aba=previsao')).toBe(false)
    expect(itemAtivo('/admin/relatorios', '/admin/relatorios', '?mes=2026-12')).toBe(true)
    expect(itemAtivo('/admin/relatorios?aba=cliente', '/admin/relatorios', '?aba=cliente')).toBe(true)
    expect(itemAtivo('/admin/relatorios', '/admin/relatorios', '?aba=cliente')).toBe(false)
  })
  it('marca o item certo', () => {
    expect(itemAtivo('/admin', '/admin/clientes', '')).toBe(false)
    expect(itemAtivo('/admin', '/admin/semana', '')).toBe(true)
    expect(itemAtivo('/admin', '/admin/lembretes', '')).toBe(true)
    expect(itemAtivo('/admin/prestadores', '/admin/prestadores/pagamento', '')).toBe(false)
    expect(itemAtivo('/admin/prestadores', '/admin/prestadores/ponto', '')).toBe(false)
    expect(itemAtivo('/admin/prestadores', '/admin/prestadores/reservas', '')).toBe(false)
    expect(itemAtivo('/admin/prestadores', '/admin/prestadores/123', '')).toBe(true)
    expect(itemAtivo('/admin/clientes', '/admin/clientes/abc', '')).toBe(true)
    expect(itemAtivo('/admin/fechamento', '/admin/faturas/abc', '')).toBe(true)
  })
})

describe('Módulos por empresa (item 9)', () => {
  const rotulos = (e: Parameters<typeof menuDaEmpresa>[0]) =>
    menuDaEmpresa(e).flatMap((m) => (Array.isArray(m) ? [m[1]] : [m.rotulo, ...m.itens.map(([, r]) => r)]))
  it('sem a informação do banco, tudo aparece', () => {
    expect(rotulos({ nome: 'X', razao_social: null })).toEqual(expect.arrayContaining(['Previsão', 'Despesas', 'E-mail', 'Pedidos da equipe', 'Ponto', 'Contabilidade']))
  })
  it('módulo desligado some do menu; o núcleo fica', () => {
    const r = rotulos({ nome: 'X', razao_social: null, modulos: [] })
    for (const fora of ['Previsão', 'Despesas', 'E-mail', 'Pedidos da equipe', 'Ponto', 'Contabilidade']) expect(r).not.toContain(fora)
    for (const fica of ['Painel', 'Agenda', 'Caixa das vans', 'Clientes', 'Relatórios', 'Cobrança do mês', 'Enviar cobranças', 'Pagamento semanal', 'Reservas'])
      expect(r).toContain(fica)
  })
})
