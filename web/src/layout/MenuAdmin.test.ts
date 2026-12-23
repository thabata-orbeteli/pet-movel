import { describe, expect, it } from 'vitest'
import { GRUPOS, MENU_ADMIN, PRINCIPAIS, itemAtivo, menuDaEmpresa } from './Layouts'

const todos = MENU_ADMIN.flatMap((m) => (Array.isArray(m) ? [m] : m.itens)).map(([para]) => para)

describe('Menu do admin (opção B, Tata 19/12)', () => {
  it('nenhuma tela some do menu (Pagamento semanal, Ponto e Reservas abrem pela tela Prestadores, Tata 20/12)', () => {
    for (const para of ['/admin', '/admin/encaixar', '/admin/caixas', '/admin/pedidos', '/admin/cobrar', '/admin/receitas', '/admin/despesas',
      '/admin/relatorios', '/admin/metas', '/admin/painel', '/admin/clientes', '/admin/vans-regiao', '/admin/precos',
      '/admin/prestadores', '/admin/parceiros', '/admin/empresa', '/admin/categorias', '/admin/acessos', '/admin/contabilidade'])
      expect(todos).toContain(para)
    expect(GRUPOS.find((g) => g.rotulo === 'Equipe')?.itens.map(([, r]) => r)).toEqual(['Prestadores', 'Comissões', 'Parceiros'])
  })
  it('telas do dia a dia e Relatórios à vista e 3 grupos (U86)', () => {
    expect(PRINCIPAIS.map(([, r]) => r)).toEqual(['Painel', 'Agenda', 'Pendências', 'Clientes', 'Caixa das vans', 'Pedidos da equipe', 'Relatórios'])
    expect(GRUPOS.map((g) => g.rotulo)).toEqual(['Financeiro', 'Equipe', 'Configurações'])
  })
  it('Financeiro: Cobrar clientes, Despesas, Cartão e banco, Metas e previsão, Outras receitas (U87)', () => {
    expect(GRUPOS.find((g) => g.rotulo === 'Financeiro')?.itens.map(([, r]) => r)).toEqual(['Cobrar clientes', 'Despesas', 'Cartão e banco', 'Metas e previsão', 'Outras receitas'])
  })
  it('Configurações: Cadastros dividido (U88)', () => {
    expect(GRUPOS.find((g) => g.rotulo === 'Configurações')?.itens.map(([, r]) => r))
      .toEqual(['Empresa', 'Cadastros', 'Preços', 'Raças', 'Categorias de gasto', 'Acessos'])
  })
  it('marca o item certo', () => {
    expect(itemAtivo('/admin', '/admin/clientes')).toBe(false)
    expect(itemAtivo('/admin', '/admin/semana')).toBe(true)
    expect(itemAtivo('/admin', '/admin/lembretes')).toBe(true)
    // as telas que abrem por Prestadores deixam Prestadores marcado
    expect(itemAtivo('/admin/prestadores', '/admin/prestadores/pagamento')).toBe(true)
    expect(itemAtivo('/admin/prestadores', '/admin/prestadores/reservas')).toBe(true)
    expect(itemAtivo('/admin/prestadores', '/admin/prestadores/123')).toBe(true)
    expect(itemAtivo('/admin/clientes', '/admin/clientes/abc')).toBe(true)
    expect(itemAtivo('/admin/cobrar', '/admin/faturas/abc')).toBe(true)
  })
})

describe('Módulos por empresa (item 9)', () => {
  const rotulos = (e: Parameters<typeof menuDaEmpresa>[0]) =>
    menuDaEmpresa(e).flatMap((m) => (Array.isArray(m) ? [m[1]] : [m.rotulo, ...m.itens.map(([, r]) => r)]))
  it('sem a informação do banco, tudo aparece', () => {
    expect(rotulos({ nome: 'X', razao_social: null })).toEqual(expect.arrayContaining(['Metas e previsão', 'Despesas', 'E-mail', 'Pedidos da equipe', 'Cartão e banco']))
  })
  it('módulo desligado some do menu; o núcleo fica', () => {
    const r = rotulos({ nome: 'X', razao_social: null, modulos: [] })
    for (const fora of ['Metas e previsão', 'Despesas', 'E-mail', 'Pedidos da equipe', 'Cartão e banco']) expect(r).not.toContain(fora)
    for (const fica of ['Painel', 'Agenda', 'Caixa das vans', 'Clientes', 'Relatórios', 'Cobrar clientes', 'Prestadores', 'Parceiros'])
      expect(r).toContain(fica)
  })
})
