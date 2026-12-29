import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as dados from '../dados/clientes'
import ClienteEditar from './ClienteEditar'

vi.mock('../dados/clientes', async (original) => ({
  ...(await original<typeof import('../dados/clientes')>()),
  listarCondominios: vi.fn(),
  salvarCliente: vi.fn(),
  buscarCliente: vi.fn(),
  listarEnderecosClientes: vi.fn(),
  listarBairrosAtendidos: vi.fn(),
  buscarNfCliente: vi.fn(),
  salvarNfCliente: vi.fn(),
  clientesParecidos: vi.fn(),
  emAbertoCliente: vi.fn(),
}))

const m = vi.mocked(dados)

function abrir(caminho = '/admin/clientes/novo') {
  return render(
    <MemoryRouter initialEntries={[caminho]}>
      <Routes>
        <Route path="/admin/clientes/novo" element={<ClienteEditar />} />
        <Route path="/admin/clientes/:id" element={<ClienteEditar />} />
      </Routes>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  vi.resetAllMocks()
  m.listarCondominios.mockResolvedValue([
    { id: 'c1', nome: 'Swiss Park', cep: '09010000', rua: 'Av. Dom Pedro II', numero: '1500', bairro: 'Jardim', cidade: 'Santo André', complexo: null, tipo: 'predios', completar_endereco: false },
    { id: 'c2', nome: 'Villa Casas', cep: '09020000', rua: 'Rua B', numero: '10', bairro: 'Vila Assunção', cidade: 'Santo André', complexo: null, tipo: 'casas', completar_endereco: false },
  ])
  m.salvarCliente.mockResolvedValue('novo-id')
  m.clientesParecidos.mockResolvedValue([])
  m.emAbertoCliente.mockResolvedValue(null)
  m.buscarNfCliente.mockResolvedValue(null)
  m.salvarNfCliente.mockResolvedValue(undefined)
  m.listarBairrosAtendidos.mockResolvedValue([])
  m.listarEnderecosClientes.mockResolvedValue([{ id: 'outro', bairro: 'Jardim', cidade: 'Santo André', cep: '09010000' }])
  m.buscarCliente.mockReturnValue(new Promise(() => {})) // após salvar, a tela abre o cliente novo
})

describe('ClienteEditar', () => {
  it('U72: aberta pela Agenda, volta para o mesmo dia; endereço de volta estranho é ignorado', async () => {
    const { unmount } = abrir('/admin/clientes/novo?voltar=%2Fadmin%3Fdia%3D2026-12-03')
    expect((await screen.findAllByRole('link', { name: 'Voltar para a Agenda' }))[0]).toHaveAttribute('href', '/admin?dia=2026-12-03')
    unmount()
    abrir('/admin/clientes/novo?voltar=https%3A%2F%2Fmal.example')
    expect(await screen.findByRole('link', { name: 'Voltar para clientes' })).toHaveAttribute('href', '/admin/clientes')
  })

  it('U125: serviço finalizado sem preço aparece como "Falta pôr preço", não "Em dia"', async () => {
    m.buscarCliente.mockResolvedValue({
      cliente: {
        id: 'x1', nome: 'Bruno', condominio_id: null, torre: null, apto: null, cep: '09010000', rua: 'Rua das Figueiras',
        numero: '88', bairro: 'Centro', cidade: 'Santo André', restricao_horario: null, recado_equipe: null,
        forma_cobranca: 'plano', cliente_desde: null, ativo: true,
      },
      contatos: [],
    })
    m.emAbertoCliente.mockResolvedValue({ faturaId: 'f1', mes: '2026-12-01', valor: 0, semPreco: 1 })
    const { unmount } = abrir('/admin/clientes/x1')
    expect(await screen.findByText('Falta pôr preço')).toBeInTheDocument()
    expect(screen.queryByText('Em dia')).not.toBeInTheDocument()
    unmount()
    m.emAbertoCliente.mockResolvedValue({ faturaId: 'f1', mes: '2026-12-01', valor: 0, semPreco: 0 })
    abrir('/admin/clientes/x1')
    expect(await screen.findByText('Em dia')).toBeInTheDocument()
  })

  it('cadastra cliente de condomínio com um contato em todos os papéis', async () => {
    const u = userEvent.setup()
    abrir()
    await u.type(screen.getAllByLabelText('Nome')[0], 'Priscila')
    await u.type(screen.getByRole('combobox', { name: 'Condomínio' }), 'swiss')
    await u.click(await screen.findByRole('option', { name: /Swiss Park/ }))
    expect(screen.getByText(/Av\. Dom Pedro II, 1500/)).toBeInTheDocument()
    expect(screen.queryByRole('status', { name: 'Bairro novo' })).not.toBeInTheDocument()
    await u.type(screen.getByLabelText('Torre'), 'L')
    await u.type(screen.getByLabelText('Apto'), '622')
    // o nome do cliente já vai para o Contato 1, com os 3 papéis marcados (Thábata 16/12)
    expect(screen.getAllByLabelText('Nome')[1]).toHaveValue('Priscila')
    expect(screen.getByRole('checkbox', { name: /Paga/ })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: /Leva e busca/ })).toBeChecked()
    await u.type(screen.getByLabelText('WhatsApp'), '11988881234')
    await u.click(screen.getByRole('button', { name: 'Salvar cliente' }))

    await waitFor(() => expect(m.salvarCliente).toHaveBeenCalled())
    const [cliente, contatos] = m.salvarCliente.mock.calls[0]
    expect(cliente).toMatchObject({ nome: 'Priscila', condominio_id: 'c1', torre: 'L', apto: '622', cep: null, forma_cobranca: 'plano' })
    expect(contatos).toHaveLength(1)
    expect(contatos[0]).toMatchObject({
      nome: 'Priscila', whatsapp: '+5511988881234', paga: true, agenda: true, leva_busca: true,
      principal_paga: true, principal_agenda: true, principal_leva_busca: true,
    })
  })

  it('cliente que parece já cadastrado: avisa antes e salva no segundo toque (Thábata 16/12)', async () => {
    const u = userEvent.setup()
    m.clientesParecidos.mockResolvedValue([{ id: 'c9', nome: 'Thais', motivo: 'mesmo nome e mesmo endereço' }])
    abrir()
    await u.type(screen.getAllByLabelText('Nome')[0], 'Thais')
    await u.type(screen.getByRole('combobox', { name: 'Condomínio' }), 'swiss')
    await u.click(await screen.findByRole('option', { name: /Swiss Park/ }))
    await u.type(screen.getByLabelText('Torre'), 'T4')
    await u.type(screen.getByLabelText('Apto'), '101')
    await u.type(screen.getByLabelText('WhatsApp'), '11988881234')
    await u.click(screen.getByRole('button', { name: 'Salvar cliente' }))
    expect(await screen.findByText('Este cliente já parece cadastrado:')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Thais' })).toHaveAttribute('href', '/admin/clientes/c9')
    expect(m.salvarCliente).not.toHaveBeenCalled()
    await u.click(screen.getByRole('button', { name: 'Salvar cliente' }))
    await waitFor(() => expect(m.salvarCliente).toHaveBeenCalled())
  })

  it('U54: condomínio de casas mostra Quadra e Casa, com teclado normal', async () => {
    const u = userEvent.setup()
    abrir()
    await u.click(screen.getByRole('radio', { name: 'Casa' }))
    await u.type(screen.getByRole('combobox', { name: 'Condomínio' }), 'villa')
    await u.click(await screen.findByRole('option', { name: /Villa Casas/ }))
    expect(screen.queryByLabelText('Torre')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Quadra')).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Casa' })).not.toHaveAttribute('inputmode', 'numeric')
  })

  it('Casa ou Prédio filtra os condomínios pelo tipo; trocar limpa o condomínio do outro tipo (Thábata 19/12)', async () => {
    const u = userEvent.setup()
    abrir()
    await u.type(screen.getByRole('combobox', { name: 'Condomínio' }), 'a')
    expect(await screen.findByRole('option', { name: /Swiss Park/ })).toBeInTheDocument()
    expect(screen.queryByRole('option', { name: /Villa Casas/ })).not.toBeInTheDocument()
    await u.click(screen.getByRole('option', { name: /Swiss Park/ }))
    await u.click(screen.getByRole('radio', { name: 'Casa' }))
    expect(screen.getByRole('combobox', { name: 'Condomínio' })).toHaveValue('')
    await u.type(screen.getByRole('combobox', { name: 'Condomínio' }), 'a')
    expect(await screen.findByRole('option', { name: /Villa Casas/ })).toBeInTheDocument()
    expect(screen.queryByRole('option', { name: /Swiss Park/ })).not.toBeInTheDocument()
  })

  it('cliente salvo em condomínio de casas abre como Casa, não volta para Prédio (Thábata 19/12)', async () => {
    m.buscarCliente.mockResolvedValue({
      cliente: {
        id: 'x2', nome: 'Renata', condominio_id: 'c2', torre: 'L', apto: '668', cep: null, rua: null, numero: null,
        bairro: null, cidade: null, restricao_horario: null, recado_equipe: null, forma_cobranca: 'plano',
        cliente_desde: null, ativo: true,
      },
      contatos: [{
        id: 'k2', chave: 'k2', nome: 'Renata', whatsapp: '+5511955550199', quem_e: 'dono', paga: true, agenda: true,
        leva_busca: true, principal_paga: true, principal_agenda: true, principal_leva_busca: true,
      }],
    })
    const u = userEvent.setup()
    abrir('/admin/clientes/x2')
    expect(await screen.findByRole('heading', { name: 'Renata' })).toBeInTheDocument()
    // U101: a ficha abre no resumo (com Quadra/Casa); "Editar" abre o formulário
    expect(screen.getByRole('region', { name: 'Resumo do cliente' })).toHaveTextContent('Quadra L, casa 668 · Villa Casas')
    await u.click(screen.getByRole('button', { name: 'Editar' }))
    await waitFor(() => expect(screen.getByRole('radio', { name: 'Casa' })).toBeChecked())
    expect(screen.getByRole('radio', { name: 'Sim' })).toBeChecked()
    expect(screen.getByRole('combobox', { name: 'Condomínio' })).toHaveValue('Villa Casas')
    expect(screen.getByLabelText('Quadra')).toHaveValue('L')
  })

  it('bairro sem nenhum cliente: só avisa, sem travar (U19)', async () => {
    const u = userEvent.setup()
    m.listarEnderecosClientes.mockResolvedValue([])
    abrir()
    await u.type(screen.getByRole('combobox', { name: 'Condomínio' }), 'swiss')
    await u.click(await screen.findByRole('option', { name: /Swiss Park/ }))
    expect(await screen.findByRole('status', { name: 'Bairro novo' })).toHaveTextContent('ainda não há cliente em Jardim (Santo André)')
  })

  it('não salva e mostra o que falta', async () => {
    const u = userEvent.setup()
    abrir()
    await u.click(screen.getByRole('radio', { name: 'Casa' }))
    await u.click(screen.getByRole('radio', { name: 'Não' }))
    await u.click(screen.getByRole('button', { name: 'Salvar cliente' }))
    const alerta = await screen.findByRole('alert')
    expect(alerta).toHaveTextContent('Informe o nome do cliente.')
    expect(alerta).toHaveTextContent('Informe o CEP (8 números).')
    expect(m.salvarCliente).not.toHaveBeenCalled()
  })

  it('prédio sem condomínio: rua, número e apto, sem criar condomínio (Thábata 16/12)', async () => {
    const u = userEvent.setup()
    abrir()
    expect(screen.getByRole('radio', { name: 'Prédio' })).toBeChecked()
    expect(screen.getByRole('combobox', { name: 'Condomínio' })).toBeInTheDocument()
    await u.click(screen.getByRole('radio', { name: 'Não' }))
    expect(screen.queryByRole('combobox', { name: 'Condomínio' })).not.toBeInTheDocument()
    expect(screen.getByLabelText('Apto e bloco')).toBeInTheDocument()
    await u.click(screen.getByRole('radio', { name: 'Casa' }))
    expect(screen.getByLabelText('Complemento (opcional)')).toBeInTheDocument()
  })

  it('endereço comercial pede o nome da empresa', async () => {
    const u = userEvent.setup()
    abrir()
    await u.click(screen.getByRole('radio', { name: 'Comercial' }))
    expect(screen.getByLabelText('Nome da empresa')).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'Salvar cliente' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Informe o nome da empresa.')
    expect(m.salvarCliente).not.toHaveBeenCalled()
  })

  it('carrega cliente existente com os contatos', async () => {
    m.buscarCliente.mockResolvedValue({
      cliente: {
        id: 'x1', nome: 'Bruno', condominio_id: null, torre: null, apto: null, cep: '09010000', rua: 'Rua das Figueiras',
        numero: '88', bairro: 'Centro', cidade: 'Santo André', restricao_horario: null, recado_equipe: 'interfone 88',
        forma_cobranca: 'na_hora', cliente_desde: null, ativo: true,
      },
      contatos: [{
        id: 'k1', chave: 'k1', nome: 'Bruno', whatsapp: '+5511955550188', quem_e: 'dono', paga: true, agenda: true,
        leva_busca: true, principal_paga: true, principal_agenda: true, principal_leva_busca: true,
      }],
    })
    const u = userEvent.setup()
    abrir('/admin/clientes/x1')
    expect(await screen.findByRole('heading', { name: 'Bruno' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Resumo do cliente' })).toHaveTextContent('(11) 95555-0188 · Bruno')
    await u.click(screen.getByRole('button', { name: 'Editar' }))
    expect(screen.getByLabelText('CEP')).toHaveValue('09010-000')
    expect(screen.getByLabelText('WhatsApp')).toHaveValue('(11) 95555-0188')
    expect(screen.queryByRole('combobox', { name: 'Forma de cobrança' })).not.toBeInTheDocument() // sem forma de cobrança desde 19/12
  })

  it('salva cliente migrado sem CEP e sem contatos, mostrando o aviso do que falta', async () => {
    const u = userEvent.setup()
    m.buscarCliente.mockResolvedValueOnce({
      cliente: {
        id: 'm1', nome: 'Carla', condominio_id: null, torre: null, apto: null, cep: null, rua: null,
        numero: null, bairro: null, cidade: null, restricao_horario: null, recado_equipe: null,
        forma_cobranca: 'plano', cliente_desde: null, ativo: true, completar_endereco: true,
      },
      contatos: [],
    })
    abrir('/admin/clientes/m1')
    expect(await screen.findByRole('heading', { name: 'Carla' })).toBeInTheDocument()
    expect(screen.getByText(/Falta completar: CEP do endereço; contato/)).toBeInTheDocument()
    await u.type(screen.getByLabelText('Observação do cliente'), 'portão azul')
    await u.click(screen.getByRole('button', { name: 'Salvar cliente' }))

    await waitFor(() => expect(m.salvarCliente).toHaveBeenCalled())
    const [cliente, contatos] = m.salvarCliente.mock.calls[0]
    expect(cliente).toMatchObject({ id: 'm1', cep: null, recado_equipe: 'portão azul' })
    expect(contatos).toEqual([])
  })

  it('cliente salvo sem contatos: Contato 1 já vem com o nome e os 3 papéis, só falta o WhatsApp (Thábata 18/12)', async () => {
    const u = userEvent.setup()
    m.buscarCliente.mockResolvedValueOnce({
      cliente: {
        id: 'm1', nome: 'Carla', condominio_id: null, torre: null, apto: null, cep: '09010000', rua: 'Rua A',
        numero: '1', bairro: 'Centro', cidade: 'Santo André', restricao_horario: null, recado_equipe: null,
        forma_cobranca: 'plano', cliente_desde: null, ativo: true,
      },
      contatos: [],
    })
    abrir('/admin/clientes/m1')
    await screen.findByRole('heading', { name: 'Carla' })
    expect(screen.getAllByLabelText('Nome')[1]).toHaveValue('Carla')
    for (const p of ['Paga', 'Agenda', 'Leva e busca']) expect(screen.getByRole('checkbox', { name: new RegExp(p) })).toBeChecked()
    await u.type(screen.getByLabelText('WhatsApp'), '11988881234')
    await u.click(screen.getByRole('button', { name: 'Salvar cliente' }))

    await waitFor(() => expect(m.salvarCliente).toHaveBeenCalled())
    expect(m.salvarCliente.mock.calls[0][1]).toEqual([expect.objectContaining({
      nome: 'Carla', whatsapp: '+5511988881234', paga: true, agenda: true, leva_busca: true,
      principal_paga: true, principal_agenda: true, principal_leva_busca: true,
    })])
  })

  it('migrado com CEP digitado pela metade continua bloqueado', async () => {
    const u = userEvent.setup()
    m.buscarCliente.mockResolvedValueOnce({
      cliente: {
        id: 'm1', nome: 'Carla', condominio_id: null, torre: null, apto: null, cep: null, rua: null,
        numero: null, bairro: null, cidade: null, restricao_horario: null, recado_equipe: null,
        forma_cobranca: 'plano', cliente_desde: null, ativo: true, completar_endereco: true,
      },
      contatos: [],
    })
    abrir('/admin/clientes/m1')
    await screen.findByRole('heading', { name: 'Carla' })
    await u.type(screen.getByLabelText('CEP'), '0901')
    await u.click(screen.getByRole('button', { name: 'Salvar cliente' }))
    expect(await screen.findByText('CEP incompleto (8 números).')).toBeInTheDocument()
    expect(m.salvarCliente).not.toHaveBeenCalled()
  })
  it('U60: emitir NF com CNPJ válido; CPF errado não salva; sem CPF mostra o aviso', async () => {
    const u = userEvent.setup()
    m.buscarCliente.mockResolvedValue({
      cliente: {
        id: 'x1', nome: 'Bruno', condominio_id: null, torre: null, apto: null, cep: '09010000', rua: 'Rua das Figueiras',
        numero: '88', bairro: 'Centro', cidade: 'Santo André', restricao_horario: null, recado_equipe: null,
        forma_cobranca: 'plano', cliente_desde: null, ativo: true,
      },
      contatos: [{
        id: 'k1', chave: 'k1', nome: 'Bruno', whatsapp: '+5511955550188', quem_e: 'dono', paga: true, agenda: true,
        leva_busca: true, principal_paga: true, principal_agenda: true, principal_leva_busca: true,
      }],
    })
    abrir('/admin/clientes/x1')
    await screen.findByRole('heading', { name: 'Bruno' })
    await u.click(screen.getByRole('button', { name: 'Editar' }))
    expect(screen.queryByLabelText(/CPF ou CNPJ/)).not.toBeInTheDocument()
    await u.click(screen.getByRole('combobox', { name: 'Emitir NF' }))
    await u.click(await screen.findByRole('option', { name: 'Sim' }))
    expect(screen.getByLabelText('Nome para a nota')).toHaveValue('Bruno')
    expect(screen.getByText(/sem CPF/)).toBeInTheDocument()

    const doc = screen.getByLabelText(/CPF ou CNPJ/)
    await u.type(doc, '12345678900')
    expect(doc).toHaveValue('123.456.789-00')
    await u.click(screen.getByRole('button', { name: 'Salvar cliente' }))
    expect(await screen.findByText(/CPF da nota inválido/)).toBeInTheDocument()
    expect(m.salvarNfCliente).not.toHaveBeenCalled()

    await u.clear(doc)
    await u.type(doc, '11222333000181')
    expect(doc).toHaveValue('11.222.333/0001-81')
    await u.clear(screen.getByLabelText('Nome para a nota'))
    await u.type(screen.getByLabelText('Nome para a nota'), 'Bruno Pet Ltda')
    await u.click(screen.getByRole('button', { name: 'Salvar cliente' }))
    await waitFor(() => expect(m.salvarNfCliente).toHaveBeenCalled())
    expect(m.salvarNfCliente.mock.calls[0]).toEqual([
      'novo-id', { emite_nf: true, nf_documento: '11.222.333/0001-81', nf_nome: 'Bruno Pet Ltda' }, false,
    ])
  })

  it('U60: carrega o cadastro de NF já gravado', async () => {
    m.buscarCliente.mockResolvedValue({
      cliente: {
        id: 'x1', nome: 'Bruno', condominio_id: null, torre: null, apto: null, cep: '09010000', rua: 'Rua A',
        numero: '1', bairro: 'Centro', cidade: 'Santo André', restricao_horario: null, recado_equipe: null,
        forma_cobranca: 'plano', cliente_desde: null, ativo: true,
      },
      contatos: [],
    })
    m.buscarNfCliente.mockResolvedValue({ emite_nf: true, nf_documento: '12345678909', nf_nome: 'Bruno' })
    abrir('/admin/clientes/x1')
    await screen.findByRole('heading', { name: 'Bruno' })
    expect(screen.getByRole('combobox', { name: 'Emitir NF' })).toHaveValue('Sim')
    expect(screen.getByLabelText(/CPF ou CNPJ/)).toHaveValue('123.456.789-09')
  })

  it('U101: ficha com "Agendar ▾" (3 jeitos), seções em lista e faixa de cliente salvo', async () => {
    const u = userEvent.setup()
    m.buscarCliente.mockResolvedValue({
      cliente: {
        id: 'x1', nome: 'Bruno', condominio_id: null, torre: null, apto: null, cep: '09010000', rua: 'Rua A',
        numero: '1', bairro: 'Centro', cidade: 'Santo André', restricao_horario: null, recado_equipe: null,
        forma_cobranca: 'plano', cliente_desde: null, ativo: true,
      },
      contatos: [{
        id: 'k1', chave: 'k1', nome: 'Bruno', whatsapp: '+5511955550188', quem_e: 'dono', paga: true, agenda: true,
        leva_busca: true, principal_paga: true, principal_agenda: true, principal_leva_busca: true,
      }],
    })
    abrir('/admin/clientes/x1?salvo=1')
    await screen.findByRole('heading', { name: 'Bruno' })
    expect(screen.getByRole('status')).toHaveTextContent('Cliente salvo.')
    await u.click(screen.getByRole('button', { name: /Agendar/ }))
    expect(screen.getByRole('menuitem', { name: /Um dia/ })).toHaveAttribute('href', '/admin?avulso=x1')
    expect(screen.getByRole('menuitem', { name: /Pôr em Pendências/ })).toHaveAttribute('href', '/admin/encaixar?cliente=x1')
    expect(screen.getByRole('menuitem', { name: /Agenda fixa/ })).toBeInTheDocument()
    for (const t of ['Pets', 'Agenda fixa', 'Contatos', 'Endereços', 'Preços', 'Atendimentos', 'Viagens',
      'Nota fiscal', 'Saldo de antes do sistema', 'Histórico de alterações', 'Cadastro repetido?'])
      expect(screen.getByRole('button', { name: new RegExp(`^${t.replace('?', '\\?')}`) })).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: /^Contatos/ }))
    expect(screen.getByRole('button', { name: 'Editar contatos' })).toBeInTheDocument()
  })
})
