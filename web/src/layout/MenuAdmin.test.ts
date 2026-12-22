import { describe, expect, it } from 'vitest'
import { GRUPOS, MENU_ADMIN, PRINCIPAIS, itemAtivo, menuDaEmpresa } from './Layouts'

const todos = MENU_ADMIN.flatMap((m) => (Array.isArray(m) ? [m] : m.itens)).map(([para]) => para)

describe('Menu do admin (opção B, Tata 19/12)', () => {
  it('nenhuma tela some do menu (Pagamento semanal, Ponto e Reservas abrem pela tela Prestadores, Tata 20/12)', () => {
    for (const para of ['/admin', '/admin/encaixar', '/admin/caixas', '/admin/pedidos', '/admin/fechamento', '/admin/despesas',
      '/admin/relatorios', '/admin/relatorios?aba=andamento', '/admin/relatorios?aba=proximo', '/admin/giro', '/admin/painel', '/admin/clientes', '/admin/condominios', '/admin/precos',
      '/admin/prestadores', '/admin/parceiros', '/admin/cadastros', '/admin/acessos', '/admin/cobrancas', '/admin/contabilidade'])
      expect(todos).toContain(para)
    expect(GRUPOS.find((g) => g.rotulo === 'Equipe')?.itens.map(([, r]) => r)).toEqual(['Prestadores', 'Parceiros'])
  })
  it('telas do dia a dia e Relatórios à vista e 3 grupos (U86)', () => {
    expect(PRINCIPAIS.map(([, r]) => r)).toEqual(['Painel', 'Agenda', 'Pendências', 'Clientes', 'Caixa das vans', 'Pedidos da equipe', 'Relatórios'])
    expect(GRUPOS.map((g) => g.rotulo)).toEqual(['Financeiro', 'Equipe', 'Configurações'])
  })
  it('Andamento e Próximo mês são abas dos Relatórios: só um item fica marcado (link antigo ?aba=previsao = Andamento)', () => {
    expect(itemAtivo('/admin/relatorios?aba=andamento', '/admin/relatorios', '?aba=previsao&mes=2026-12')).toBe(true)
    expect(itemAtivo('/admin/relatorios?aba=proximo', '/admin/relatorios', '?aba=proximo')).toBe(true)
    expect(itemAtivo('/admin/relatorios', '/admin/relatorios', '?aba=previsao')).toBe(false)
    expect(itemAtivo('/admin/relatorios', '/admin/relatorios', '?aba=proximo')).toBe(false)
    expect(itemAtivo('/admin/relatorios', '/admin/relatorios', '?mes=2026-12')).toBe(true)
    expect(itemAtivo('/admin/relatorios', '/admin/relatorios', '?aba=cliente')).toBe(true)
    expect(itemAtivo('/admin/relatorios', '/admin/relatorios', '?aba=resultados')).toBe(true)
  })
  it('marca o item certo', () => {
    expect(itemAtivo('/admin', '/admin/clientes', '')).toBe(false)
    expect(itemAtivo('/admin', '/admin/semana', '')).toBe(true)
    expect(itemAtivo('/admin', '/admin/lembretes', '')).toBe(true)
    // as telas que abrem por Prestadores deixam Prestadores marcado
    expect(itemAtivo('/admin/prestadores', '/admin/prestadores/pagamento', '')).toBe(true)
    expect(itemAtivo('/admin/prestadores', '/admin/prestadores/reservas', '')).toBe(true)
    expect(itemAtivo('/admin/prestadores', '/admin/prestadores/123', '')).toBe(true)
    expect(itemAtivo('/admin/clientes', '/admin/clientes/abc', '')).toBe(true)
    expect(itemAtivo('/admin/fechamento', '/admin/faturas/abc', '')).toBe(true)
  })
})

describe('Módulos por empresa (item 9)', () => {
  const rotulos = (e: Parameters<typeof menuDaEmpresa>[0]) =>
    menuDaEmpresa(e).flatMap((m) => (Array.isArray(m) ? [m[1]] : [m.rotulo, ...m.itens.map(([, r]) => r)]))
  it('sem a informação do banco, tudo aparece', () => {
    expect(rotulos({ nome: 'X', razao_social: null })).toEqual(expect.arrayContaining(['Próximo mês', 'Andamento do mês', 'Giro', 'Despesas', 'E-mail', 'Pedidos da equipe', 'Cartão e banco']))
  })
  it('módulo desligado some do menu; o núcleo fica', () => {
    const r = rotulos({ nome: 'X', razao_social: null, modulos: [] })
    for (const fora of ['Próximo mês', 'Andamento do mês', 'Giro', 'Despesas', 'E-mail', 'Pedidos da equipe', 'Cartão e banco']) expect(r).not.toContain(fora)
    for (const fica of ['Painel', 'Agenda', 'Caixa das vans', 'Clientes', 'Relatórios', 'Fechamento', 'Cobranças', 'Prestadores', 'Parceiros'])
      expect(r).toContain(fica)
  })
})
