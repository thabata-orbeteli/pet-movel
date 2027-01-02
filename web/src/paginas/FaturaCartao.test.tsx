import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { amostraFatura } from '../test/amostraFatura'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as cartao from '../dados/faturaCartao'
import * as despesas from '../dados/despesas'
import FaturaCartao from './FaturaCartao'

vi.mock('../dados/faturaCartao')
vi.mock('../dados/despesas')
vi.mock('../dados/contasPagar', () => ({
  listarFornecedores: () => Promise.resolve([{ id: 'f1', nome: 'Boa Viagem', cnpj: null, categoria_id: null, ativo: true }]),
}))
vi.mock('../dados/cadastros', () => ({
  listarCategoriasGasto: () => Promise.resolve(['Vans › Combustível', 'Vans › Peças e equipamentos', 'Insumos › Produtos',
    'Insumos › Água e limpeza', 'Vans › Estacionamento']
    .map((rotulo, i) => ({ id: `c${i}`, nome: rotulo.split(' › ')[1], grupo: rotulo.split(' › ')[0], rotulo, ordem: i, ativa: true, uso: 'mes', codigo: null }))
    .concat([{ id: 'c9', nome: 'Tarifas', grupo: 'Financeiro', rotulo: 'Financeiro › Tarifas', ordem: 9, ativa: true, uso: 'mes', codigo: null,
      dividir_todas: true } as never])),
  criarCategoriaGasto: () => Promise.resolve('nova'),
  listarVans: () => Promise.resolve([
    { id: 'v1', nome: 'Van 1', placa: null, ativa: true, vencimento_licenciamento: null },
    { id: 'v2', nome: 'Van 2', placa: null, ativa: true, vencimento_licenciamento: null },
  ]),
}))
const m = vi.mocked(cartao)

const amostra = () => new File([amostraFatura() as BlobPart], 'fatura.xlsx')

beforeEach(() => {
  vi.resetAllMocks()
  m.historicoDespesas.mockResolvedValue([])
  m.listarFaturasCartao.mockResolvedValue([])
  m.importarFaturaCartao.mockResolvedValue('fc1')
  m.listarCartoes.mockResolvedValue([{ id: 'k1', nome: 'Cartão da empresa', final: '1111 e 2222', dia_vencimento: 15, ativo: true }])
  m.parcelasAnteriores.mockResolvedValue([])
  m.listarHistoricoParcelas.mockResolvedValue([])
})

async function subir() {
  render(<MemoryRouter><FaturaCartao /></MemoryRouter>)
  fireEvent.change(await screen.findByLabelText('Mês da fatura'), { target: { value: '2026-11' } })
  fireEvent.change(screen.getByLabelText('Vencimento'), { target: { value: '2026-12-10' } })
  await userEvent.upload(screen.getByLabelText('Fatura (.xlsx ou .pdf)'), amostra())
  return screen.findByRole('heading', { name: /Conferência/ })
}

/** Compra nova vem sem van (D-158): escolhe "Todas" em cada linha que ainda está sem. */
async function vanTodasNasQueFaltam() {
  for (const li of screen.getAllByRole('listitem').filter((x) => within(x).queryByText('escolha a van'))) {
    await userEvent.click(within(li).getByLabelText('Van'))
    await userEvent.click(within(li).getByRole('option', { name: /Todas as vans/ }))
  }
}

/** Posto não tem categoria fixa (van ou gerador, Thábata 12/12): escolhe "Vans › Combustível" nas linhas de posto. */
async function combustivelNosPostos() {
  for (const li of screen.getAllByRole('listitem').filter((x) => within(x).queryByText(/POSTO/))) {
    await userEvent.click(within(li).getByLabelText('Categoria'))
    await userEvent.click(within(li).getByRole('option', { name: 'Vans › Combustível' }))
  }
}

describe('Fatura do cartão (U24)', () => {
  it('lê a amostra, sugere fornecedor e categoria, mostra D − C e salva tudo de uma vez', async () => {
    await subir()
    expect(screen.getByText('Total D R$ 1.024,70 − Total C R$ 59,90 = R$ 964,80')).toBeInTheDocument()
    expect(screen.getByText('parcela 2/4')).toBeInTheDocument()
    // compra nova sem van não salva (Thábata 10/12: "nas novas deixar aberto pra eu dizer")
    await userEvent.click(screen.getByRole('button', { name: 'Salvar fatura' }))
    // posto vem sem categoria: pode ser da van ou do gerador (Thábata 12/12)
    expect(screen.getByRole('alert')).toHaveTextContent('Escolha a categoria de "POSTO BOA VIAGEM"')
    await combustivelNosPostos()
    await userEvent.click(screen.getByRole('button', { name: 'Salvar fatura' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Escolha a van: "POSTO BOA VIAGEM"')
    expect(m.importarFaturaCartao).not.toHaveBeenCalled()
    await vanTodasNasQueFaltam()
    // "o que foi" é opcional (Thábata 12/12)
    await userEvent.type(within(screen.getAllByRole('listitem').find((x) => within(x).queryByText('POSTO BOA VIAGEM'))!).getByLabelText(/O que foi/), 'Gasolina da van')
    await userEvent.click(screen.getByRole('button', { name: 'Salvar fatura' }))
    expect(m.importarFaturaCartao).toHaveBeenCalledTimes(1)
    const [mes, venc, linhas, confirmar] = m.importarFaturaCartao.mock.calls[0]
    expect([mes, venc, confirmar, m.importarFaturaCartao.mock.calls[0][4]]).toEqual(['2026-11-01', '2026-12-10', false, 'k1'])
    expect(linhas).toHaveLength(7)
    expect(linhas[0]).toMatchObject({ descricao: 'POSTO BOA VIAGEM', fornecedor_id: 'f1', categoria_id: 'c0', van_id: null, cd: 'D',
      o_que_foi: 'Gasolina da van' })
    expect(linhas[1]).toMatchObject({ categoria_id: 'c1', o_que_foi: null })
    expect(linhas[4]).toMatchObject({ descricao: 'ESTORNO MERCADO EXEMPLO', cd: 'C', valor: 59.9 })
    expect(await screen.findAllByRole('button', { name: 'Baixar para o contador (Faturas 2026)' })).toHaveLength(2)
  })

  it('Editar na fatura importada, mesmo paga: abre só as compras dela e troca a NF (Tata 31/12)', async () => {
    m.listarFaturasCartao.mockResolvedValue([
      { id: 'x', mes: '2026-12-01', vencimento: '2026-12-15', total: 60, pago_em: '2026-12-15', forma_pagamento: 'debito', cartao_id: 'k1' },
    ])
    const l = (id: string, fatura: string | null, descricao: string) => ({ id, data: '2026-11-20', tipo: 'despesa', categoria_id: 'c0', descricao, valor: 60,
      divisao: 'todas', parcela_numero: null, parcela_total: null, vencimento: null, pago_em: null, fornecedor_id: 'f1', nf: null, fatura_cartao_id: fatura, rateio: [] })
    vi.mocked(despesas.carregarDespesas).mockResolvedValue({ vans: [{ id: 'v1', nome: 'Van 1', ativa: true }], gastosCaixa: [], fechado: false,
      categorias: [{ id: 'c0', nome: 'Vans › Combustível', codigo: null, uso: 'mes', ativa: true }],
      fornecedores: [{ id: 'f1', nome: 'Boa Viagem', cnpj: null, categoria_id: null, ativo: true }],
      lancamentos: [l('a', 'x', 'POSTO'), l('b', null, 'ALUGUEL')] } as unknown as despesas.DespesasDoMes)
    render(<MemoryRouter><FaturaCartao /></MemoryRouter>)
    await userEvent.click(await screen.findByRole('button', { name: 'Editar fatura de dezembro de 2026' }))
    const lista = within(await screen.findByRole('list', { name: 'Compras da fatura' }))
    expect(lista.queryByText(/ALUGUEL/)).not.toBeInTheDocument()
    expect(lista.getByText('sem NF')).toBeInTheDocument()
    await userEvent.click(lista.getByRole('button', { name: 'Editar POSTO' }))
    await userEvent.type(lista.getByLabelText('Número da NF'), '77')
    await userEvent.click(lista.getByRole('button', { name: 'Salvar' }))
    expect(m.editarCompraCartao).toHaveBeenCalledWith('a', [expect.objectContaining({ nf: '77', fornecedor_id: 'f1', categoria_id: 'c0' })], null)
    await waitFor(() => expect(lista.queryByLabelText('Número da NF')).not.toBeInTheDocument())
  })

  it('fatura do mesmo mês já importada pede confirmação', async () => {
    m.listarFaturasCartao.mockResolvedValue([
      { id: 'x', mes: '2026-11-01', vencimento: '2026-12-10', total: 10, pago_em: null, forma_pagamento: null, cartao_id: 'k1' },
    ])
    await subir()
    await vanTodasNasQueFaltam()
    await combustivelNosPostos()
    await userEvent.click(screen.getByRole('button', { name: 'Salvar fatura' }))
    expect(screen.getByRole('alert')).toHaveTextContent('já foi importada')
    expect(m.importarFaturaCartao).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('checkbox'))
    await userEvent.click(screen.getByRole('button', { name: 'Salvar fatura' }))
    expect(m.importarFaturaCartao.mock.calls[0][3]).toBe(true)
  })

  it('trocar o mês com a conferência aberta pergunta antes; Voltar mantém e Guardar e trocar guarda', async () => {
    m.guardarRascunhoFatura.mockResolvedValue()
    await subir()
    const mes = () => screen.getByLabelText('Mês da fatura')
    fireEvent.change(mes(), { target: { value: '2026-12' } })
    const p = within(screen.getByRole('group', { name: 'Trocar com a conferência aberta' }))
    await userEvent.click(p.getByRole('button', { name: 'Voltar' }))
    expect(mes()).toHaveValue('2026-11')
    expect(screen.getByRole('heading', { name: /Conferência/ })).toBeInTheDocument()
    fireEvent.change(mes(), { target: { value: '2026-12' } })
    await userEvent.click(screen.getByRole('button', { name: 'Guardar e trocar' }))
    await waitFor(() => expect(mes()).toHaveValue('2026-12'))
    expect(m.guardarRascunhoFatura).toHaveBeenCalledWith(expect.objectContaining({ mes: '2026-11-01' }))
    expect(screen.queryByRole('heading', { name: /Conferência/ })).not.toBeInTheDocument()
  })

  it('vencimento sugerido pelo dia do cartão; com dois cartões, tem que escolher (Thábata 10/12)', async () => {
    m.listarCartoes.mockResolvedValue([
      { id: 'k1', nome: 'Cartão da empresa', final: null, dia_vencimento: 15, ativo: true },
      { id: 'k2', nome: 'Cartão Itaú', final: null, dia_vencimento: 31, ativo: true },
    ])
    render(<MemoryRouter><FaturaCartao /></MemoryRouter>)
    fireEvent.change(await screen.findByLabelText('Mês da fatura'), { target: { value: '2027-02' } })
    expect(screen.getByLabelText('Vencimento')).toHaveValue('')
    await userEvent.click(screen.getByLabelText('Cartão'))
    await userEvent.click(screen.getByRole('option', { name: /Cartão Itaú/ }))
    expect(screen.getByLabelText('Vencimento')).toHaveValue('2027-02-28')
    // Tata 20/12: a lista de cartões fica fechada; abre em "Editar cartões"
    expect(screen.queryByText('vence dia 31')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Editar cartões' }))
    expect(screen.getByText('vence dia 31')).toBeInTheDocument()
  })

  it('"+ Novo cartão" pela lista Cartão abre o cadastro com o nome digitado (Tata 20/12)', async () => {
    render(<MemoryRouter><FaturaCartao /></MemoryRouter>)
    const campo = await screen.findByLabelText('Cartão')
    await userEvent.clear(campo)
    await userEvent.type(campo, 'Nubank')
    await userEvent.click(screen.getByRole('option', { name: 'Cadastrar “Nubank”' }))
    expect(screen.getByRole('group', { name: 'Novo cartão' })).toBeInTheDocument()
    expect(screen.getByLabelText('Nome do cartão')).toHaveValue('Nubank')
  })

  it('parcela seguinte da mesma compra vem com fornecedor, NF, categoria e van da anterior (Thábata 10/12)', async () => {
    m.parcelasAnteriores.mockResolvedValue([
      { data: '2026-11-05', descricao: 'AUTO PECAS CENTRAL 01 DE 04', fornecedor_id: 'f1', nf: '777', categoria_id: 'c4',
        divisao: 'uma', rateio: [{ van_id: 'v1', valor: 89.9 }] },
    ])
    await subir()
    expect(screen.getByText('dados da parcela anterior')).toBeInTheDocument()
    await vanTodasNasQueFaltam()
    await combustivelNosPostos()
    await userEvent.click(screen.getByRole('button', { name: 'Salvar fatura' }))
    const linhas = m.importarFaturaCartao.mock.calls[0][2]
    expect(linhas.find((l) => l.descricao.startsWith('AUTO PECAS'))).toMatchObject({ fornecedor_id: 'f1', nf: '777', categoria_id: 'c4', van_id: 'v1' })
  })

  it('fornecedor cadastrado sem CNPJ: o CNPJ se digita na linha e vai junto (Thábata 10/12)', async () => {
    await subir()
    const campos = screen.getAllByLabelText('CNPJ')
    fireEvent.change(campos[0], { target: { value: '12.345.678/0001-99' } })
    await vanTodasNasQueFaltam()
    await combustivelNosPostos()
    await userEvent.click(screen.getByRole('button', { name: 'Salvar fatura' }))
    const linhas = m.importarFaturaCartao.mock.calls[0][2]
    expect(linhas[0]).toMatchObject({ fornecedor_id: 'f1', fornecedor_cnpj: '12345678000199' })
  })

  it('parcela dividida em valores por van vem com os mesmos valores; dá para mudar à mão (D-158)', async () => {
    const auto = { data: '2026-11-05', descricao: 'AUTO PECAS CENTRAL 01 DE 04', fornecedor_id: 'f1', nf: '777', categoria_id: 'c4' }
    m.parcelasAnteriores.mockResolvedValue([{ ...auto, divisao: 'por_van', rateio: [{ van_id: 'v1', valor: 120 }, { van_id: 'v2', valor: 60.5 }] }])
    await subir()
    const li = screen.getAllByRole('listitem').find((x) => within(x).queryByText(/AUTO PECAS/))!
    expect(within(li).getByLabelText('Valor da Van 1')).toHaveValue('R$ 120,00')
    expect(within(li).getByLabelText('Valor da Van 2')).toHaveValue('R$ 60,50')
    // valor que não soma não salva
    fireEvent.change(within(li).getByLabelText('Valor da Van 2'), { target: { value: '20' } })
    expect(within(li).getByText(/precisam somar R\$ 180,50 \(faltam R\$ 40,50\)/)).toBeInTheDocument()
    await vanTodasNasQueFaltam()
    await combustivelNosPostos()
    await userEvent.click(screen.getByRole('button', { name: 'Salvar fatura' }))
    expect(screen.getByRole('alert')).toHaveTextContent('precisam somar')
    fireEvent.change(within(li).getByLabelText('Valor da Van 2'), { target: { value: '60,50' } })
    await userEvent.click(screen.getByRole('button', { name: 'Salvar fatura' }))
    const linhas = m.importarFaturaCartao.mock.calls[0][2]
    expect(linhas.find((l) => l.descricao.startsWith('AUTO PECAS'))).toMatchObject({
      van_id: null, vans: [{ van_id: 'v1', valor: 120 }, { van_id: 'v2', valor: 60.5 }] })
  })

  it('compra dividida entre fornecedores: uma linha por fornecedor, com NF e valor, e a soma bate (Thábata 12/12)', async () => {
    await subir()
    const li = screen.getAllByRole('listitem').find((x) => within(x).queryByText('POSTO BOA VIAGEM'))!
    await userEvent.click(within(li).getByRole('button', { name: 'Dividir entre fornecedores' }))
    fireEvent.change(within(li).getByLabelText('Valor 1'), { target: { value: '150' } })
    await userEvent.type(within(li).getByLabelText('NF 1'), '11')
    await userEvent.click(within(li).getByRole('combobox', { name: 'Fornecedor 2' }))
    await userEvent.type(within(li).getByRole('combobox', { name: 'Fornecedor 2' }), 'Vendedor Exemplo')
    await userEvent.click(within(li).getByRole('option', { name: /Cadastrar/ }))
    await userEvent.type(within(li).getByLabelText('NF 2'), '77')
    fireEvent.change(within(li).getByLabelText('Valor 2'), { target: { value: '90' } })
    expect(within(li).getByText(/precisam somar R\$ 250,00 \(faltam R\$ 10,00\)/)).toBeInTheDocument()
    fireEvent.change(within(li).getByLabelText('Valor 2'), { target: { value: '100' } })
    await vanTodasNasQueFaltam()
    await combustivelNosPostos()
    await userEvent.click(screen.getByRole('button', { name: 'Salvar fatura' }))
    const linhas = m.importarFaturaCartao.mock.calls[0][2]
    expect(linhas).toHaveLength(8)
    expect(linhas[0]).toMatchObject({ descricao: 'POSTO BOA VIAGEM', fornecedor_id: 'f1', nf: '11', valor: 150, categoria_id: 'c0' })
    expect(linhas[1]).toMatchObject({ descricao: 'POSTO BOA VIAGEM', fornecedor_id: null, fornecedor_nome: 'Vendedor Exemplo', nf: '77', valor: 100, categoria_id: 'c0' })
  })

  it('categoria que divide entre todas as vans já vem com "Todas" (Thábata 16/12)', async () => {
    await subir()
    const li = screen.getAllByRole('listitem').find((x) => within(x).queryByText('POSTO BOA VIAGEM'))!
    expect(within(li).getByText('escolha a van')).toBeInTheDocument()
    await userEvent.click(within(li).getByLabelText('Categoria'))
    await userEvent.click(within(li).getByRole('option', { name: 'Financeiro › Tarifas' }))
    expect(within(li).queryByText('escolha a van')).not.toBeInTheDocument()
  })

  it('guarda pela metade e continua depois, com aviso do que falta (Thábata 16/12)', async () => {
    await subir()
    expect(screen.getByText(/Faltam \d+ linhas \(categoria ou van\)/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Guardar e continuar depois' }))
    expect(m.guardarRascunhoFatura).toHaveBeenCalledTimes(1)
    const r = m.guardarRascunhoFatura.mock.calls[0][0]
    expect(r).toMatchObject({ cartao_id: 'k1', mes: '2026-11-01', vencimento: '2026-12-10', linhas: 7 })
    expect(r.faltam).toBeGreaterThan(0)
    expect(m.importarFaturaCartao).not.toHaveBeenCalled()
    expect(await screen.findByRole('status')).toHaveTextContent(`Ainda faltam ${r.faltam} de 7 linhas`)
  })

  it('fatura pela metade aparece no topo e "Continuar" volta a conferência; salvar apaga o rascunho', async () => {
    m.listarRascunhosFatura.mockResolvedValue([{ id: 'r1', cartao_id: 'k1', mes: '2026-11-01', vencimento: '2026-12-10', linhas: 1, faltam: 1,
      updated_at: '2026-12-16T03:00:00Z', estado: { linhas: [{ data: '2026-11-05', descricao: 'TARIFA AVULSA', valor: 10, cd: 'D', fornecedor: null,
        nf: '', categoria: null, van: null, porVan: {}, daParcela: false }], cnpjs: {}, cnpjForn: {} } }])
    render(<MemoryRouter><FaturaCartao /></MemoryRouter>)
    const banner = await screen.findByRole('region', { name: 'Faturas pela metade' })
    expect(banner).toHaveTextContent('faltam 1 de 1 linhas')
    await userEvent.click(within(banner).getByRole('button', { name: 'Continuar' }))
    const li = screen.getAllByRole('listitem').find((x) => within(x).queryByText('TARIFA AVULSA'))!
    await userEvent.click(within(li).getByLabelText('Categoria'))
    await userEvent.click(within(li).getByRole('option', { name: 'Financeiro › Tarifas' }))
    await userEvent.click(screen.getByRole('button', { name: 'Salvar fatura' }))
    expect(m.importarFaturaCartao).toHaveBeenCalledWith('2026-11-01', '2026-12-10', [expect.objectContaining({ descricao: 'TARIFA AVULSA', categoria_id: 'c9' })], false, 'k1')
    expect(m.apagarRascunhoFatura).toHaveBeenCalledWith('k1', '2026-11-01')
  })
})
