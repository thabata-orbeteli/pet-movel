import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactElement } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as dados from '../dados/cadastros'
import * as contas from '../dados/contasPagar'
import { MemoryRouter } from 'react-router'
import { CategoriasGasto, Empresa, VansRegiao } from './Cadastros'

vi.mock('../dados/cadastros')
vi.mock('../dados/clientes', () => ({
  listarEnderecosClientes: () => Promise.resolve([
    { id: 'c1', bairro: 'Jardim', cidade: 'Santo André', cep: '09010000' },
    { id: 'c2', bairro: 'Jardim', cidade: 'Santo André', cep: '09010100' },
    { id: 'c3', bairro: 'Rudge Ramos', cidade: 'São Bernardo do Campo', cep: null },
  ]),
  listarCondominios: () => Promise.resolve([]),
  listarBairrosAtendidos: () => Promise.resolve([]),
  cadastrarBairroAtendido: vi.fn(), removerBairroAtendido: vi.fn(),
}))
vi.mock('../dados/contasPagar', () => ({
  listarFornecedores: () => Promise.resolve([]), listarContasFixas: () => Promise.resolve([]),
  criarFornecedor: vi.fn(), editarFornecedor: vi.fn(), criarContaFixa: vi.fn(), editarContaFixa: vi.fn(),
}))
vi.mock('../dados/faseTestes', () => ({ lerModoTeste: () => Promise.resolve(false) }))
vi.mock('../dados/precos', () => ({ listarServicos: () => Promise.resolve([]), mudarServico: vi.fn() }))
vi.mock('../dados/rotina', () => ({ listarTarefasRotina: () => Promise.resolve([]), respostasRotina: () => Promise.resolve([]), salvarTarefaRotina: vi.fn() }))
const m = vi.mocked(dados)

const abrir = (tela: ReactElement, aba = '') => render(<MemoryRouter initialEntries={[`/x${aba && `?aba=${aba}`}`]}>{tela}</MemoryRouter>)

beforeEach(() => {
  vi.resetAllMocks()
  m.listarVans.mockResolvedValue([{ id: 'v1', nome: 'Van 1', placa: 'ABC1D23', ativa: true, vencimento_licenciamento: '2027-03-15' }])
  m.listarFeriados.mockResolvedValue([
    { id: 'f1', data: '2026-12-25', nome: 'Natal', abrangencia: 'nacional', cidade: null, meio_expediente: false },
    { id: 'f0', data: '2026-01-26', nome: 'Aniversário de Santo André', abrangencia: 'municipal', cidade: 'Santo André', meio_expediente: false },
  ])
  m.listarCategoriasGasto.mockResolvedValue([])
  m.criarFeriado.mockResolvedValue(undefined)
  m.lerMinutosAlerta.mockResolvedValue(10)
  m.salvarMinutosAlerta.mockResolvedValue(undefined)
  m.lerEmpresa.mockResolvedValue({ chave_pix: '19780608000104', whatsapp: null, email: null, site: null, texto_lembrete: null,
    razao_social: null, cnpj: null, endereco: null, cidade_recibo: null, recibo_numero_inicial: null })
  m.salvarEmpresa.mockResolvedValue(undefined)
  m.listarSocios.mockResolvedValue([
    { id: 's1', nome: 'Carlos', cpf: '12345678909', pro_labore: 1500, retirada_padrao: 5000, ativo: true },
  ])
  m.salvarSocio.mockResolvedValue(undefined)
})

describe('Cadastros', () => {
  it('desativar van pede confirmação; reativar não', async () => {
    const u = userEvent.setup()
    m.ativarVan.mockResolvedValue(undefined)
    const confirmar = vi.spyOn(window, 'confirm').mockReturnValue(false)
    const { unmount } = abrir(<VansRegiao />)
    await u.click(await screen.findByRole('button', { name: 'Desativar Van 1' }))
    expect(m.ativarVan).not.toHaveBeenCalled()
    confirmar.mockReturnValue(true)
    await u.click(screen.getByRole('button', { name: 'Desativar Van 1' }))
    expect(m.ativarVan).toHaveBeenCalledWith('v1', false)
    unmount()
    confirmar.mockClear()
    m.listarVans.mockResolvedValue([{ id: 'v1', nome: 'Van 1', placa: null, ativa: false, vencimento_licenciamento: null }])
    abrir(<VansRegiao />)
    await u.click(await screen.findByRole('button', { name: 'Reativar Van 1' }))
    expect(confirmar).not.toHaveBeenCalled()
    expect(m.ativarVan).toHaveBeenLastCalledWith('v1', true)
    confirmar.mockRestore()
  })

  it('lista feriados por data com dia da semana e abrangência', async () => {
    abrir(<VansRegiao />, 'feriados')
    expect(await screen.findByText('25/12/2026 · Natal')).toBeInTheDocument()
    expect(screen.getByText('sexta-feira · Nacional')).toBeInTheDocument()
    expect(screen.getByText(/Municipal · Santo André/)).toBeInTheDocument()
  })

  it('feriado: diz se vai trabalhar; municipal não pergunta (Thábata 23/12)', async () => {
    const u = userEvent.setup()
    m.listarFeriados.mockResolvedValue([
      { id: 'f1', data: '2099-12-25', nome: 'Natal', abrangencia: 'nacional', cidade: null, meio_expediente: false, trabalha: null },
      { id: 'f0', data: '2099-04-08', nome: 'Santo André', abrangencia: 'municipal', cidade: 'Santo André', meio_expediente: false },
    ])
    abrir(<VansRegiao />, 'feriados')
    const natal = within(await screen.findByRole('group', { name: 'Vai trabalhar? Natal' }))
    expect(screen.queryByRole('group', { name: /Vai trabalhar\? Santo André/ })).not.toBeInTheDocument()
    await u.click(natal.getByRole('button', { name: 'Não' }))
    await waitFor(() => expect(m.definirTrabalhaFeriado).toHaveBeenCalledWith('2099-12-25', false))
  })

  it('feriado municipal exige cidade', async () => {
    const u = userEvent.setup()
    abrir(<VansRegiao />, 'feriados')
    await screen.findByText('25/12/2026 · Natal')
    await u.click(screen.getByRole('button', { name: '+ Feriado' }))
    const form = screen.getByRole('form', { name: 'Feriado' })
    await u.type(within(form).getByLabelText('Nome do feriado'), 'Aniversário de São Caetano')
    await u.click(within(form).getByRole('combobox', { name: 'Abrangência' }))
    await u.click(await screen.findByRole('option', { name: 'Municipal' }))
    await u.click(within(form).getByRole('button', { name: 'Salvar feriado' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Escolha a cidade')
    expect(m.criarFeriado).not.toHaveBeenCalled()

    await u.click(within(form).getByLabelText('Cidade'))
    await u.click(screen.getByRole('option', { name: 'São Caetano do Sul' }))
    await u.click(within(form).getByRole('button', { name: 'Salvar feriado' }))
    await waitFor(() =>
      expect(m.criarFeriado).toHaveBeenCalledWith({
        data: `${new Date().getFullYear()}-01-01`, nome: 'Aniversário de São Caetano',
        abrangencia: 'municipal', cidade: 'São Caetano do Sul', meio_expediente: false,
      }),
    )
  })
})

describe('Cadastros · alerta de espera (T32)', () => {
  it('mostra os minutos atuais e salva um valor de 1 a 120', async () => {
    const u = userEvent.setup()
    abrir(<VansRegiao />)
    const sec = within(screen.getByRole('region', { name: 'Alerta de espera' }))
    const campo = sec.getByRole('textbox', { name: 'Minutos de espera' })
    await waitFor(() => expect(campo).toHaveValue('10'))
    await u.clear(campo)
    await u.type(campo, '200')
    await u.click(sec.getByRole('button', { name: 'Salvar' }))
    expect(sec.getByRole('alert')).toHaveTextContent('Use um número inteiro de 1 a 120 minutos.')
    expect(m.salvarMinutosAlerta).not.toHaveBeenCalled()
    await u.clear(campo)
    await u.type(campo, '15')
    await u.click(sec.getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(m.salvarMinutosAlerta).toHaveBeenCalledWith(15))
    expect(await sec.findByText('Salvo.')).toBeInTheDocument()
  })
})

describe('Cadastros · categorias de gasto (T67)', () => {
  const cats = [
    { id: 'das', nome: 'DAS', ordem: 0, ativa: true, uso: 'mes' as const, codigo: 'das', grupo: 'Impostos', rotulo: 'Impostos › DAS' },
    { id: 'c1', nome: 'Combustível', ordem: 1, ativa: true, uso: 'ambos' as const, codigo: null, grupo: 'Vans', rotulo: 'Vans › Combustível' },
  ]

  it('cria categoria escolhendo o grupo e onde aparece (D-162)', async () => {
    const u = userEvent.setup()
    m.listarCategoriasGasto.mockResolvedValue(cats)
    m.criarCategoriaGasto.mockResolvedValue('nova')
    abrir(<CategoriasGasto />)
    const sec = within(await screen.findByRole('region', { name: 'Categorias de gasto' }))
    expect(sec.getByRole('heading', { name: 'Vans' })).toBeInTheDocument()
    await u.click(sec.getByRole('button', { name: '+ Categoria' }))
    await u.click(sec.getByRole('combobox', { name: 'Grupo da nova categoria' }))
    await u.click(await screen.findByRole('option', { name: 'Vans' }))
    await u.type(sec.getByLabelText('Nome da nova categoria'), 'Pneus')
    await u.click(sec.getByRole('combobox', { name: 'Onde a nova categoria aparece' }))
    await u.click(await screen.findByRole('option', { name: 'Despesas do mês' }))
    await u.click(sec.getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(m.criarCategoriaGasto).toHaveBeenCalledWith('Pneus', 2, 'mes', 'Vans'))
  })

  it('muda onde a categoria aparece', async () => {
    const u = userEvent.setup()
    m.listarCategoriasGasto.mockResolvedValue(cats)
    m.mudarUsoCategoriaGasto.mockResolvedValue(undefined)
    abrir(<CategoriasGasto />)
    const lista = await screen.findByRole('combobox', { name: 'Onde Vans › Combustível aparece' })
    expect(lista).toHaveValue('As duas')
    await u.click(lista)
    await u.click(await screen.findByRole('option', { name: 'Caixa da van' }))
    await waitFor(() => expect(m.mudarUsoCategoriaGasto).toHaveBeenCalledWith('c1', 'van'))
  })

  it('DAS é fixa: sem renomear, desativar nem mudar onde aparece', async () => {
    m.listarCategoriasGasto.mockResolvedValue(cats)
    abrir(<CategoriasGasto />)
    expect(await screen.findByText(/fixa · Despesas do mês/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Renomear DAS' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Desativar DAS' })).not.toBeInTheDocument()
    expect(screen.queryByRole('combobox', { name: 'Onde DAS aparece' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Desativar Vans › Combustível' })).toBeInTheDocument()
  })

  it('dados da empresa: muda o texto do lembrete e salva; vazio volta ao padrão (R80)', async () => {
    const u = userEvent.setup()
    abrir(<Empresa />)
    const sec = within(await screen.findByRole('region', { name: 'Empresa' }))
    expect(await sec.findByDisplayValue('19780608000104')).toBeInTheDocument()
    await u.type(sec.getByLabelText(/Texto do lembrete de amanhã/), 'Oi {{nome}, amanhã tem banho!')
    await u.type(sec.getByLabelText('E-mail'), 'contato@petmovel.com.br')
    await u.click(sec.getByRole('button', { name: 'Salvar dados da empresa' }))
    expect(m.salvarEmpresa).toHaveBeenCalledWith({ chave_pix: '19780608000104', whatsapp: null, email: 'contato@petmovel.com.br',
      site: null, texto_lembrete: 'Oi {nome}, amanhã tem banho!', razao_social: null, cnpj: null, endereco: null, cidade_recibo: null,
      recibo_numero_inicial: null })
    expect(await sec.findByRole('status')).toHaveTextContent('Salvo.')
  })

  it('dados do recibo de distribuição: número do primeiro recibo e cidade (U34)', async () => {
    const u = userEvent.setup()
    abrir(<Empresa />)
    const sec = within(await screen.findByRole('region', { name: 'Empresa' }))
    await u.type(await sec.findByLabelText(/Número do primeiro recibo/), '12a')
    await u.type(sec.getByLabelText('Cidade que vai antes da data do recibo'), 'Cidade Exemplo')
    await u.click(sec.getByRole('button', { name: 'Salvar dados da empresa' }))
    expect(m.salvarEmpresa).toHaveBeenCalledWith(expect.objectContaining({ recibo_numero_inicial: 12, cidade_recibo: 'Cidade Exemplo' }))
  })
})

describe('Cadastros · licenciamento e multas das vans (U10)', () => {
  it('mostra o vencimento do licenciamento e grava ao editar', async () => {
    const u = userEvent.setup()
    m.editarVan.mockResolvedValue(undefined)
    abrir(<VansRegiao />)
    expect(await screen.findByText(/licenciamento vence 15\/03\/2027/)).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'Editar Van 1' }))
    const form = screen.getByRole('form', { name: 'Van' })
    const campo = within(form).getByLabelText('Vencimento do licenciamento')
    expect(campo).toHaveValue('2027-03-15')
    await u.clear(campo)
    await u.type(campo, '2027-04-10')
    await u.click(within(form).getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(m.editarVan).toHaveBeenCalledWith('v1', 'Van 1', 'ABC1D23', '2027-04-10'))
  })

  it('lista as multas da van, cadastra uma nova e marca como paga', async () => {
    const u = userEvent.setup()
    m.listarMultas.mockResolvedValue([
      { id: 'm1', van_id: 'v1', data_hora: '2026-11-20T13:30:00Z', local: 'Av. Goiás', descricao: 'Auto 123', valor: 130.16,
        vencimento: '2099-01-10', pago_em: null, observacao: null, foto: null },
      { id: 'm2', van_id: 'v1', data_hora: '2026-10-02T12:00:00Z', local: 'Rua B', descricao: null, valor: 88.38,
        vencimento: '2026-10-30', pago_em: '2026-10-25', observacao: null, foto: null },
    ])
    m.criarMulta.mockResolvedValue(undefined)
    m.marcarMultaPaga.mockResolvedValue(undefined)
    abrir(<VansRegiao />)
    await u.click(await screen.findByRole('button', { name: 'Multas da Van 1' }))
    const regiao = screen.getByRole('region', { name: 'Multas da Van 1' })
    expect(await within(regiao).findByText('20/11/2026 10:30 · R$ 130,16')).toBeInTheDocument()
    expect(within(regiao).getByText('Vence em 10/01/2099')).toBeInTheDocument()
    expect(within(regiao).getByText('Paga em 25/10/2026')).toBeInTheDocument()

    await u.click(within(regiao).getByRole('button', { name: 'Marcar como paga' }))
    await waitFor(() => expect(m.marcarMultaPaga).toHaveBeenCalledWith('m1', expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/)))

    await u.click(within(regiao).getByRole('button', { name: '+ Multa' }))
    const form = within(regiao).getByRole('form', { name: 'Multa' })
    await u.type(within(form).getByLabelText('Data e hora da infração'), '2026-12-01T09:15')
    await u.type(within(form).getByLabelText('Local'), 'Rua das Flores')
    await u.type(within(form).getByLabelText('Valor'), '195,23')
    await u.type(within(form).getByLabelText('Vencimento'), '2027-01-05')
    await u.click(within(form).getByRole('button', { name: 'Salvar multa' }))
    await waitFor(() => expect(m.criarMulta).toHaveBeenCalledWith({
      van_id: 'v1', data_hora: '2026-12-01T09:15:00-03:00', local: 'Rua das Flores', descricao: null, valor: 195.23,
      vencimento: '2027-01-05', observacao: null,
    }, null, null))
  })
  it('bairros atendidos montados pelos clientes, com busca (U19)', async () => {
    const u = userEvent.setup()
    abrir(<VansRegiao />, 'bairros')
    expect(await screen.findByRole('heading', { name: 'Bairros atendidos (2)' })).toBeInTheDocument()
    expect(screen.getByText('2 clientes · CEP 09010-000, 09010-100')).toBeInTheDocument()
    await u.type(screen.getByLabelText('Buscar bairro'), 'rudge')
    expect(screen.queryByText('Jardim · Santo André')).not.toBeInTheDocument()
    expect(screen.getByText('Rudge Ramos · São Bernardo do Campo')).toBeInTheDocument()
  })
})

describe('Cadastros · sócios (U33)', () => {
  it('lista os sócios com CPF, pró-labore e retirada padrão e edita', async () => {
    abrir(<Empresa />, 'socios')
    expect(await screen.findByText(/CPF 123\.456\.789-09/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Editar' }))
    const form = screen.getByRole('form', { name: 'Sócio' })
    const campo = within(form).getByLabelText('Retirada padrão por mês')
    fireEvent.change(campo, { target: { value: '4000' } })
    fireEvent.blur(campo)
    fireEvent.click(within(form).getByRole('button', { name: 'Salvar sócio' }))
    await waitFor(() => expect(m.salvarSocio).toHaveBeenCalledWith(
      { nome: 'Carlos', cpf: '12345678909', pro_labore: 1500, retirada_padrao: 4000, ativo: true }, 's1'))
  })

  it('novo sócio com CPF inválido não salva', async () => {
    abrir(<Empresa />, 'socios')
    await userEvent.click(await screen.findByRole('button', { name: '+ Sócio' }))
    const form = screen.getByRole('form', { name: 'Sócio' })
    fireEvent.change(within(form).getByLabelText('Nome'), { target: { value: 'Bia' } })
    fireEvent.change(within(form).getByLabelText('CPF'), { target: { value: '123.456.789-00' } })
    fireEvent.click(within(form).getByRole('button', { name: 'Salvar sócio' }))
    expect(await screen.findByText('CPF inválido: confira os números')).toBeInTheDocument()
    expect(m.salvarSocio).not.toHaveBeenCalled()
  })

  it('fornecedor que não emite NF: diz o que sai no lugar da NF (Thábata 10 e 12/12)', async () => {
    abrir(<Empresa />, 'fornecedores')
    await userEvent.click(await screen.findByRole('button', { name: '+ Fornecedor' }))
    const form = screen.getByRole('form', { name: 'Fornecedor' })
    fireEvent.change(within(form).getByLabelText('Nome'), { target: { value: 'Zul' } })
    await userEvent.click(within(form).getByLabelText(/Não emite NF/))
    fireEvent.change(within(form).getByLabelText(/No lugar da NF/), { target: { value: 'NF lançada pela contabilidade' } })
    await userEvent.click(within(form).getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(vi.mocked(contas).criarFornecedor).toHaveBeenCalledWith(
      expect.objectContaining({ nome: 'Zul', usa_recibo: true, sem_nf_texto: 'NF lançada pela contabilidade' })))
  })

  it('CNPJ digitado no fornecedor novo preenche o nome pela consulta (U39)', async () => {
    const { limparCacheCnpj } = await import('../lib/consultaCnpj')
    limparCacheCnpj()
    const buscar = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ nome_fantasia: 'PET LEGAL', razao_social: 'PET LEGAL LTDA' }), { status: 200 }))
    abrir(<Empresa />, 'fornecedores')
    await userEvent.click(await screen.findByRole('button', { name: '+ Fornecedor' }))
    const form = screen.getByRole('form', { name: 'Fornecedor' })
    fireEvent.change(within(form).getByLabelText('CNPJ (ou CPF)'), { target: { value: '529.982.247-25' } })
    fireEvent.change(within(form).getByLabelText('CNPJ (ou CPF)'), { target: { value: '11.222.333/0001-81' } })
    await waitFor(() => expect(within(form).getByLabelText('Nome')).toHaveValue('PET LEGAL'))
    expect(buscar).toHaveBeenCalledTimes(1)
    // a pessoa pode trocar o nome sugerido
    fireEvent.change(within(form).getByLabelText('Nome'), { target: { value: 'Pet Legal' } })
    await userEvent.click(within(form).getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(vi.mocked(contas).criarFornecedor).toHaveBeenCalledWith(
      expect.objectContaining({ nome: 'Pet Legal', cnpj: '11222333000181' })))
    buscar.mockRestore()
  })

  it('consulta do CNPJ que falha não trava o cadastro (U39)', async () => {
    const { limparCacheCnpj } = await import('../lib/consultaCnpj')
    limparCacheCnpj()
    const buscar = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'))
    abrir(<Empresa />, 'fornecedores')
    await userEvent.click(await screen.findByRole('button', { name: '+ Fornecedor' }))
    const form = screen.getByRole('form', { name: 'Fornecedor' })
    fireEvent.change(within(form).getByLabelText('CNPJ (ou CPF)'), { target: { value: '11222333000181' } })
    await waitFor(() => expect(buscar).toHaveBeenCalled())
    fireEvent.change(within(form).getByLabelText('Nome'), { target: { value: 'Loja X' } })
    await userEvent.click(within(form).getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(vi.mocked(contas).criarFornecedor).toHaveBeenCalledWith(expect.objectContaining({ nome: 'Loja X' })))
    buscar.mockRestore()
  })
})

describe('Configurações dividida em telas (U88)', () => {
  it('Cadastros troca de aba e mostra os condomínios', async () => {
    abrir(<VansRegiao />)
    expect(await screen.findByRole('region', { name: 'Vans' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('tab', { name: 'Condomínios' }))
    expect(await screen.findByRole('button', { name: '+ Novo condomínio' })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Vans' })).not.toBeInTheDocument()
  })
})
