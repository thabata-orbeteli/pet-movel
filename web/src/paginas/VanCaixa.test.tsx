import 'fake-indexeddb/auto'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as dados from '../dados/caixa'
import { Fila, armazemMemoria, type Enviar } from '../lib/fila'
import RespostasVan from '../componentes/RespostasVan'
import VanCaixa from './VanCaixa'

vi.mock('../lib/caixa', async (original) => ({ ...(await original<typeof import('../lib/caixa')>()), reduzirFoto: vi.fn(async (b: Blob) => b) }))

vi.mock('../dados/caixa')
vi.mock('../auth/sessao', () => ({ useSessao: () => ({ usuario: { id: 'u1', nome: 'VAN 01', perfil: 'van', van_id: 'v1', empresa_id: 'e1' } }) }))
const d = vi.mocked(dados)

let fila: Fila
vi.mock('../lib/fila', async (original) => ({ ...(await original<typeof import('../lib/fila')>()), filaDaVan: () => fila }))
const semSinal: Enviar = async () => { throw new TypeError('Failed to fetch') }
const criarFila = (enviar: Enviar = semSinal) =>
  new Fila({ armazem: armazemMemoria(), enviar, renovarSessao: async () => true, usuarioAtual: async () => 'u1' })

const base = (extra: Partial<dados.DadosCaixa> = {}): dados.DadosCaixa => ({
  caixa: { id: 'cx1', data: '2026-12-03', saldo_inicial: 200, fechado_em: null },
  movimentos: [
    { id: 'm1', tipo: 'gasto', valor: 120, hora: '2026-12-03T11:10:00Z', descricao: 'Gasolina · foto do cupom' },
    { id: 'm2', tipo: 'recebimento', valor: 300, hora: '2026-12-03T12:30:00Z', descricao: 'Recebi · fatura · Priscila' },
    { id: 'm3', tipo: 'vale', valor: 50, hora: '2026-12-03T16:00:00Z', descricao: 'Vale · Larissa · desconta no sábado' },
  ],
  categorias: [{ id: 'g1', nome: 'Gasolina' }, { id: 'g2', nome: 'Água' }],
  clientes: [{ id: 'c1', nome: 'Márcia' }, { id: 'c2', nome: 'Priscila' }],
  equipe: [{ id: 'p1', nome: 'Larissa' }, { id: 'p2', nome: 'Leonardo' }],
  clienteDoAtendimento: { a9: 'c1' },
  ...extra,
})

beforeEach(() => {
  vi.resetAllMocks()
  d.assinarCaixa.mockReturnValue(() => {})
  fila = criarFila()
})

const abrir = (url = '/van/caixa') => render(<MemoryRouter initialEntries={[url]}><VanCaixa /></MemoryRouter>)

describe('Caixa da van', () => {
  it('saldo: emergência + recebimentos − gastos − vales, com a lista do dia', async () => {
    d.carregarCaixa.mockResolvedValue(base())
    abrir()
    const s = within(await screen.findByRole('region', { name: 'Saldo' }))
    expect(s.getByText('R$ 330,00')).toBeInTheDocument()
    expect(s.getByText('Sobrou do dia anterior: R$ 200,00 · suprimento: R$ 0,00')).toBeInTheDocument()
    const lista = within(screen.getByRole('list', { name: 'Movimentos de hoje' }))
    expect(lista.getByText('Gasolina · foto do cupom')).toBeInTheDocument()
    expect(lista.getByText('+ R$ 300,00')).toBeInTheDocument()
    expect(lista.getByText('− R$ 50,00')).toBeInTheDocument()
  })

  it('abre o caixa num toque, sem digitar o saldo (vem do caixa anterior, R60)', async () => {
    const u = userEvent.setup()
    d.carregarCaixa.mockResolvedValue(base({ caixa: null, movimentos: [] }))
    abrir()
    const sec = within(await screen.findByRole('region', { name: 'Abrir o caixa' }))
    expect(sec.queryByRole('textbox')).not.toBeInTheDocument()
    await u.click(sec.getByRole('button', { name: 'Abrir o caixa' }))
    expect(await screen.findByText('Sem o que sobrou do dia anterior: aparece quando tiver sinal')).toBeInTheDocument()
    const [a] = await fila.listar()
    expect(a.funcao).toBe('abrir_caixa')
    expect(a.args).toMatchObject({ p_saldo_inicial: 0, p_hora_celular: a.hora })
  })

  it('"− Gastei" sem sinal: entra na lista "a enviar" e desconta do saldo', async () => {
    const u = userEvent.setup()
    d.carregarCaixa.mockResolvedValue(base())
    abrir()
    await u.click(await screen.findByRole('button', { name: '− Gastei' }))
    const f = within(screen.getByRole('region', { name: 'Gastei' }))
    await u.click(f.getByRole('combobox', { name: 'Categoria' }))
    await u.click(f.getByRole('option', { name: 'Água' }))
    await u.type(f.getByLabelText('Valor'), '12,50')
    // sem foto grava direto, sem pergunta (Thábata 16/12)
    await u.click(f.getByRole('button', { name: 'Guardar' }))
    const lista = within(screen.getByRole('list', { name: 'Movimentos de hoje' }))
    expect(await lista.findByText('Água')).toBeInTheDocument()
    expect(lista.getByText(/a enviar/)).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Saldo' })).getByText('R$ 317,50')).toBeInTheDocument()
    const [a] = await fila.listar()
    expect(a.args).toMatchObject({ p_id: a.id, p_valor: 12.5, p_categoria: 'g2' })
    expect(a.args).not.toHaveProperty('p_foto')
  })

  it('"− Gastei" com foto do cupom: botão grande, miniatura e grava direto (U45)', async () => {
    const u = userEvent.setup()
    d.carregarCaixa.mockResolvedValue(base())
    abrir()
    await u.click(await screen.findByRole('button', { name: '− Gastei' }))
    const f = within(screen.getByRole('region', { name: 'Gastei' }))
    expect(f.getByRole('button', { name: 'Tirar foto do cupom' })).toBeInTheDocument()
    await u.click(f.getByRole('combobox', { name: 'Categoria' }))
    await u.click(f.getByRole('option', { name: 'Água' }))
    await u.upload(f.getByLabelText('Foto do cupom'), new File(['x'], 'cupom.jpg', { type: 'image/jpeg' }))
    expect(f.getByRole('button', { name: 'Trocar foto' })).toBeInTheDocument()
    expect(f.queryByRole('button', { name: 'Tirar foto do cupom' })).not.toBeInTheDocument()
    await u.type(f.getByLabelText('Valor'), '12,50')
    await u.click(f.getByRole('button', { name: 'Guardar' }))
    expect(screen.queryByRole('group', { name: 'Sem foto do cupom' })).not.toBeInTheDocument()
    await waitFor(async () => expect(await fila.listar()).toHaveLength(1))
    const [a] = await fila.listar()
    expect(a.args).toMatchObject({ p_valor: 12.5, p_categoria: 'g2' })
    expect(String(a.args.p_foto)).toMatch(/\.jpg$/)
  })

  it('"Gastos sem cupom": anexa a foto pela fila, sem mudar valor nem categoria (U46)', async () => {
    const u = userEvent.setup()
    d.carregarCaixa.mockResolvedValue(base({
      caixa: { id: 'cx1', data: '2026-12-03', saldo_inicial: 200, fechado_em: '2026-12-03T22:00:00Z' },
      movimentos: [{ id: 'm1', tipo: 'gasto', valor: 120, hora: '2026-12-03T11:10:00Z', descricao: 'Gasolina' }],
      semCupom: [
        { id: 'm1', valor: 120, hora: '2026-12-03T11:10:00Z', descricao: 'Gasolina' },
        { id: 'm0', valor: 15, hora: '2026-12-01T15:00:00Z', descricao: 'Água' },
      ],
    }))
    abrir()
    const sec = within(await screen.findByRole('region', { name: 'Gastos sem cupom' }))
    const item = within(sec.getByRole('listitem', { name: 'Gasto Gasolina' }))
    expect(sec.getByText('01/12 às 12:00')).toBeInTheDocument()
    await u.click(item.getByRole('button', { name: 'Anexar cupom' }))
    expect(item.getByRole('button', { name: 'Tirar foto do cupom' })).toBeInTheDocument()
    await u.click(item.getByRole('button', { name: 'Guardar foto' }))
    expect(item.getByRole('alert')).toHaveTextContent('Tire a foto do cupom.')
    await u.upload(item.getByLabelText('Foto do cupom'), new File(['x'], 'cupom.jpg', { type: 'image/jpeg' }))
    await u.click(item.getByRole('button', { name: 'Guardar foto' }))
    expect(await item.findByText('Foto do cupom a enviar')).toBeInTheDocument()
    const [a] = await fila.listar()
    expect(a.funcao).toBe('anexar_foto_gasto')
    expect(a.args).toMatchObject({ p_id: a.id, p_movimento: 'm1', p_foto: `e1/v1/${a.id}.jpg`, p_hora_celular: a.hora })
    expect(a.args).not.toHaveProperty('p_valor')
    expect(a.args).not.toHaveProperty('p_categoria')
    const lista = within(screen.getByRole('list', { name: 'Movimentos de hoje' }))
    expect(lista.getByText('Gasolina · foto do cupom a enviar')).toBeInTheDocument()
    expect(within(sec.getByRole('listitem', { name: 'Gasto Água' })).getByRole('button', { name: 'Anexar cupom' })).toBeInTheDocument()
  })

  it('sem gasto sem cupom: a seção não aparece (U46)', async () => {
    d.carregarCaixa.mockResolvedValue(base())
    abrir()
    await screen.findByRole('region', { name: 'Saldo' })
    expect(screen.queryByRole('region', { name: 'Gastos sem cupom' })).not.toBeInTheDocument()
  })

  it('"+ Recebi" vindo da lista do dia já escolhe o cliente; valor diferente avisa a equipe', async () => {
    const u = userEvent.setup()
    fila = criarFila(async () => ({ data: { resultado: 'diferente', esperado: 120 }, error: null }))
    d.carregarCaixa.mockResolvedValue(base())
    render(<MemoryRouter initialEntries={['/van/caixa?recebi=a9']}><RespostasVan /><VanCaixa /></MemoryRouter>)
    const f = within(await screen.findByRole('region', { name: 'Recebi' }))
    await waitFor(() => expect(f.getByRole('combobox', { name: 'Cliente' })).toHaveValue('Márcia'))
    await u.type(f.getByLabelText('Valor recebido'), '100')
    await u.click(f.getByRole('button', { name: 'Guardar' }))
    expect(await screen.findByText('Valor diferente: esperado R$ 120,00, recebido R$ 100,00. O Carlos foi avisado.')).toBeInTheDocument()
  })

  it('"+ Recebi" de fatura mostra o valor em aberto do cliente (só o total)', async () => {
    const u = userEvent.setup()
    d.carregarCaixa.mockResolvedValue(base())
    d.saldoEmAberto.mockResolvedValue(80)
    abrir()
    await u.click(await screen.findByRole('button', { name: '+ Recebi' }))
    const f = within(screen.getByRole('region', { name: 'Recebi' }))
    await u.click(f.getByRole('combobox', { name: 'Cliente' }))
    await u.click(f.getByRole('option', { name: 'Priscila' }))
    expect(f.getByLabelText('fatura do mês')).toBeChecked() // 19/12: todo cliente é do plano, "fatura do mês" por padrão
    expect(await f.findByText('R$ 80,00')).toBeInTheDocument()
    expect(f.getByRole('status', { name: 'Em aberto' })).toHaveTextContent('Em aberto: R$ 80,00')
    expect(d.saldoEmAberto).toHaveBeenCalledWith('c2')
    await u.type(f.getByLabelText('Valor recebido'), '80')
    await u.click(f.getByRole('button', { name: 'Guardar' }))
    const [a] = await fila.listar()
    expect(a.args).toMatchObject({ p_cliente: 'c2', p_valor: 80, p_de: 'fatura' })
    expect(a.args).not.toHaveProperty('p_atendimento')
  })

  it('em aberto negativo é crédito; sem valor ou sem sinal, avisa que o Carlos confere', async () => {
    const u = userEvent.setup()
    d.carregarCaixa.mockResolvedValue(base())
    d.saldoEmAberto.mockResolvedValueOnce(-20).mockResolvedValueOnce(null).mockRejectedValueOnce(new Error('Failed to fetch'))
    abrir()
    await u.click(await screen.findByRole('button', { name: '+ Recebi' }))
    const f = within(screen.getByRole('region', { name: 'Recebi' }))
    await u.click(f.getByLabelText('fatura do mês'))
    await u.click(f.getByRole('combobox', { name: 'Cliente' }))
    await u.click(f.getByRole('option', { name: 'Priscila' }))
    expect(await f.findByText(/crédito do cliente/)).toBeInTheDocument()
    expect(f.getByRole('status', { name: 'Em aberto' }).textContent).toMatch(/-\s?R\$\s20,00/)
    await u.click(f.getByRole('combobox', { name: 'Cliente' }))
    await u.click(f.getByRole('option', { name: 'Márcia' }))
    expect(await f.findByText('Sem valor em aberto para mostrar. Pode guardar; o Carlos confere.')).toBeInTheDocument()
    await u.click(f.getByLabelText('hoje'))
    await u.click(f.getByLabelText('fatura do mês'))
    expect(await f.findByText(/Sem sinal: não deu para ver o valor em aberto/)).toBeInTheDocument()
  })

  it('recebimento de fatura sem sinal: fica a enviar e a resposta aparece quando entrega', async () => {
    const u = userEvent.setup()
    let online = false
    fila = criarFila(async () => {
      if (!online) throw new TypeError('Failed to fetch')
      return { data: { resultado: 'diferente', esperado: 90 }, error: null }
    })
    d.carregarCaixa.mockResolvedValue(base())
    d.saldoEmAberto.mockRejectedValue(new TypeError('Failed to fetch'))
    render(<MemoryRouter initialEntries={['/van/caixa']}><RespostasVan /><VanCaixa /></MemoryRouter>)
    await u.click(await screen.findByRole('button', { name: '+ Recebi' }))
    const f = within(screen.getByRole('region', { name: 'Recebi' }))
    await u.click(f.getByLabelText('fatura do mês'))
    await u.click(f.getByRole('combobox', { name: 'Cliente' }))
    await u.click(f.getByRole('option', { name: 'Priscila' }))
    await u.type(f.getByLabelText('Valor recebido'), '70')
    await u.click(f.getByRole('button', { name: 'Guardar' }))
    expect(await screen.findByText(/a enviar/)).toBeInTheDocument()
    online = true
    await fila.sinalVoltou()
    expect(await screen.findByText('Valor diferente: esperado R$ 90,00, recebido R$ 70,00. O Carlos foi avisado.')).toBeInTheDocument()
    // nada de preço por serviço na tela
    expect(screen.queryByText(/Banho|Tosa/)).not.toBeInTheDocument()
  })

  it('"Vale" para uma pessoa da equipe', async () => {
    const u = userEvent.setup()
    d.carregarCaixa.mockResolvedValue(base())
    abrir()
    await u.click(await screen.findByRole('button', { name: 'Vale' }))
    const f = within(screen.getByRole('region', { name: 'Vale' }))
    await u.click(f.getByRole('combobox', { name: 'Pessoa' }))
    await u.click(f.getByRole('option', { name: 'Leonardo' }))
    await u.type(f.getByLabelText('Valor'), '40')
    await u.click(f.getByRole('button', { name: 'Guardar' }))
    await waitFor(async () => expect((await fila.listar())[0]?.args).toMatchObject({ p_prestador: 'p2', p_valor: 40 }))
    expect(await screen.findByText('Vale · Leonardo · desconta no sábado')).toBeInTheDocument()
  })

  it('"Vale" só lista quem está na escala e recusa acima de R$ 100 (R54)', async () => {
    const u = userEvent.setup()
    d.carregarCaixa.mockResolvedValue(base({ escalados: ['p2'] }))
    abrir()
    await u.click(await screen.findByRole('button', { name: 'Vale' }))
    const f = within(screen.getByRole('region', { name: 'Vale' }))
    await u.click(f.getByRole('combobox', { name: 'Pessoa' }))
    expect(f.queryByRole('option', { name: 'Larissa' })).not.toBeInTheDocument()
    await u.click(f.getByRole('option', { name: 'Leonardo' }))
    await u.type(f.getByLabelText('Valor'), '100,01')
    await u.click(f.getByRole('button', { name: 'Guardar' }))
    expect(screen.getByRole('alert')).toHaveTextContent('A van lança até R$ 100 de vale por pessoa no dia; acima disso, peça ao Carlos.')
    expect(await fila.listar()).toHaveLength(0)
  })

  it('sem botão de suprimento: só o Carlos lança (U44, Thábata 13/12)', async () => {
    d.carregarCaixa.mockResolvedValue(base())
    abrir()
    expect(await screen.findByRole('button', { name: '− Gastei' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Suprimento/ })).not.toBeInTheDocument()
    expect(screen.getByText(/Sobrou do dia anterior/)).toBeInTheDocument()
  })

  it('"Conferi o caixa" → Bate: manda o saldo mostrado pela fila (U17)', async () => {
    const u = userEvent.setup()
    d.carregarCaixa.mockResolvedValue(base())
    abrir()
    const c = within(await screen.findByRole('region', { name: 'Conferi o caixa' }))
    await u.click(c.getByRole('button', { name: 'Conferi o caixa' }))
    expect(c.getByText('R$ 330,00')).toBeInTheDocument()
    await u.click(c.getByRole('button', { name: 'Bate' }))
    expect(await c.findByText('Conferência a enviar')).toBeInTheDocument()
    const [a] = await fila.listar()
    expect(a.funcao).toBe('conferir_caixa_van')
    expect(a.args).toEqual({ p_id: a.id, p_contado: 330, p_hora_celular: a.hora })
  })

  it('dia sem suprimento nem gasto, com R$ 0 do dia anterior: confirma o zero (Thábata 28/12)', async () => {
    const u = userEvent.setup()
    d.carregarCaixa.mockResolvedValue(base({ caixa: { id: 'cx1', data: '2026-12-03', saldo_inicial: 0, fechado_em: null }, movimentos: [] }))
    abrir()
    const c = within(await screen.findByRole('region', { name: 'Conferi o caixa' }))
    await u.click(c.getByRole('button', { name: 'Conferi o caixa' }))
    await u.click(c.getByRole('button', { name: 'Bate' }))
    const [a] = await fila.listar()
    expect(a).toMatchObject({ funcao: 'conferir_caixa_van', args: { p_contado: 0 } })
  })

  it('"Conferi o caixa" → Não bate: pede para conferir os lançamentos, depois quanto tem na van (U17)', async () => {
    const u = userEvent.setup()
    d.carregarCaixa.mockResolvedValue(base())
    abrir()
    const c = within(await screen.findByRole('region', { name: 'Conferi o caixa' }))
    await u.click(c.getByRole('button', { name: 'Conferi o caixa' }))
    await u.click(c.getByRole('button', { name: 'Não bate' }))
    expect(c.getByText(/falta lançar algum gasto, vale ou recebimento/)).toBeInTheDocument()
    await u.click(c.getByRole('button', { name: 'Falta lançamento' }))
    expect(c.getByRole('button', { name: 'Conferi o caixa' })).toBeInTheDocument()
    await u.click(c.getByRole('button', { name: 'Conferi o caixa' }))
    await u.click(c.getByRole('button', { name: 'Não bate' }))
    await u.click(c.getByRole('button', { name: 'Está tudo lançado' }))
    await u.click(c.getByRole('button', { name: 'Guardar' }))
    expect(c.getByRole('alert')).toHaveTextContent('Digite quanto tem na van.')
    await u.type(c.getByLabelText('Quanto tem na van'), '310')
    await u.click(c.getByRole('button', { name: 'Guardar' }))
    const [a] = await fila.listar()
    expect(a.args).toMatchObject({ p_contado: 310 })
  })

  it('mostra a última conferência da equipe, com a diferença (U17)', async () => {
    d.carregarCaixa.mockResolvedValue(base({ caixa: { id: 'cx1', data: '2026-12-03', saldo_inicial: 200, fechado_em: null,
      equipe_conferiu_em: '2026-12-03T21:05:00Z', equipe_contado: 320, equipe_saldo_calculado: 330 } }))
    abrir()
    const c = within(await screen.findByRole('region', { name: 'Conferi o caixa' }))
    expect(c.getByRole('status')).toHaveTextContent('Equipe conferiu às 18:05: contou R$ 320,00 (falta de R$ 10,00). O Carlos foi avisado e vai revisar.')
  })

  it('bateu e a equipe fechou: sem o botão de conferir (U18)', async () => {
    d.carregarCaixa.mockResolvedValue(base({ caixa: { id: 'cx1', data: '2026-12-03', saldo_inicial: 200, fechado_em: '2026-12-03T21:05:01Z',
      equipe_conferiu_em: '2026-12-03T21:05:00Z', equipe_contado: 330, equipe_saldo_calculado: 330 } }))
    abrir()
    const c = within(await screen.findByRole('region', { name: 'Conferi o caixa' }))
    expect(c.getByRole('status')).toHaveTextContent('Equipe conferiu às 18:05: bateu. Caixa fechado.')
    expect(c.queryByRole('button', { name: 'Conferi o caixa' })).not.toBeInTheDocument()
  })

  it('caixa fechado: sem botões de movimento', async () => {
    d.carregarCaixa.mockResolvedValue(base({ caixa: { id: 'cx1', data: '2026-12-03', saldo_inicial: 200, fechado_em: '2026-12-03T22:00:00Z' } }))
    abrir()
    expect(await screen.findByText('Caixa fechado.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '− Gastei' })).not.toBeInTheDocument()
  })
})

describe('Caixa sem sinal (R34)', () => {
  it('abre e lança com o que está guardado no celular', async () => {
    const u = userEvent.setup()
    d.carregarCaixa.mockResolvedValue({ ...base({ caixa: null, movimentos: [] }), semSinal: true })
    abrir()
    expect(await screen.findByRole('status', { name: 'Sem sinal' })).toBeInTheDocument()
    const sec = within(screen.getByRole('region', { name: 'Abrir o caixa' }))
    await u.click(sec.getByRole('button', { name: 'Abrir o caixa' }))
    await u.click(await screen.findByRole('button', { name: '− Gastei' }))
    const f = within(screen.getByRole('region', { name: 'Gastei' }))
    await u.click(f.getByRole('combobox', { name: 'Categoria' }))
    await u.click(f.getByRole('option', { name: 'Gasolina' }))
    await u.type(f.getByLabelText('Valor'), '10')
    await u.click(f.getByRole('button', { name: 'Guardar' }))
    expect(await screen.findByText(/a enviar/)).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Saldo' })).getByText('-R$ 10,00')).toBeInTheDocument()
  })
})
