import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as escala from '../dados/escalaSemana'
import { salvarEscala } from '../dados/planejamento'
import * as precos from '../dados/precos'
import * as dados from '../dados/prestadores'
import { hojeISO } from '../lib/prestadores'
import PrestadorEditar from './PrestadorEditar'

vi.mock('../dados/prestadores')
vi.mock('../dados/precos')
vi.mock('../dados/escalaSemana')
vi.mock('../dados/planejamento')
const esc = vi.mocked(escala)
const m = vi.mocked(dados)
const p = vi.mocked(precos)

function abrir(caminho: string) {
  return render(
    <MemoryRouter initialEntries={[caminho]}>
      <Routes>
        <Route path="/admin/prestadores/novo" element={<PrestadorEditar />} />
        <Route path="/admin/prestadores/:id" element={<PrestadorEditar />} />
      </Routes>
    </MemoryRouter>,
  )
}

const existente: dados.Prestador = {
  nome: 'José Bispo', funcao: 'tosador', forma_pagamento: 'hora', whatsapp: null, chave_pix: null, cnpj: null, observacoes: null, ativo: true,
}

beforeEach(() => {
  vi.resetAllMocks()
  m.salvarPrestador.mockResolvedValue('novo-id')
  m.buscarPrestador.mockResolvedValue({ prestador: existente, valores: [], comissoes: [] })
  m.listarDisponibilidade.mockResolvedValue([])
  m.gravarDisponibilidade.mockResolvedValue()
  m.salvarComissoes.mockResolvedValue()
  esc.escalaDaPessoa.mockResolvedValue([])
  esc.marcarNaoVem.mockResolvedValue()
  p.listarTiposComissao.mockResolvedValue([
    { id: 'ct', nome: 'Tosa da raça', valor: 25, servico_id: null, marcada_pela_equipe: false, ativo: true },
    { id: 'ch', nome: 'Hidratação', valor: 5, servico_id: null, marcada_pela_equipe: false, ativo: true },
  ])
})

describe('PrestadorEditar', () => {
  it('dono sem custo: só aparece para quem já estava marcado, e dá para desmarcar (16/12)', async () => {
    const u = userEvent.setup()
    m.buscarPrestador.mockResolvedValue({ prestador: { ...existente, nome: 'Carlos', funcao: 'motorista', forma_pagamento: 'diaria', sem_custo: true }, valores: [], comissoes: [] })
    abrir('/admin/prestadores/p1')
    const caixa = await screen.findByRole('checkbox', { name: /Dono da empresa, sem custo/ })
    expect(screen.queryByRole('heading', { name: 'Valor' })).not.toBeInTheDocument()
    await u.click(caixa)
    expect(await screen.findByRole('heading', { name: 'Valor' })).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'Salvar prestador' }))
    await waitFor(() => expect(m.salvarPrestador).toHaveBeenCalledWith(expect.objectContaining({ nome: 'Carlos', sem_custo: false }), 'p1'))
  })

  it('prestador comum não tem a caixa de dono (agora fica em Acessos)', async () => {
    m.buscarPrestador.mockResolvedValue({ prestador: { ...existente }, valores: [], comissoes: [] })
    abrir('/admin/prestadores/p1')
    expect(await screen.findByRole('heading', { name: 'Valor' })).toBeInTheDocument()
    expect(screen.queryByRole('checkbox', { name: /Dono da empresa/ })).not.toBeInTheDocument()
  })

  it('salva um cadastro novo', async () => {
    const u = userEvent.setup()
    m.buscarPrestador.mockReturnValue(new Promise(() => {})) // após salvar, a tela abre o cadastro novo
    abrir('/admin/prestadores/novo')
    expect(screen.queryByText('Valor')).not.toBeInTheDocument()
    await u.type(screen.getByLabelText('Nome'), 'Angélica')
    await u.type(screen.getByLabelText('WhatsApp'), '11988881234')
    await u.click(screen.getByRole('button', { name: 'Salvar prestador' }))
    await waitFor(() => expect(m.salvarPrestador).toHaveBeenCalled())
    expect(m.salvarPrestador.mock.calls[0][0]).toMatchObject({
      nome: 'Angélica', funcao: 'banhista', forma_pagamento: 'diaria', whatsapp: '+5511988881234', ativo: true,
    })
    expect(m.salvarPrestador.mock.calls[0][1]).toBeUndefined()
  })

  it('não salva sem nome', async () => {
    const u = userEvent.setup()
    abrir('/admin/prestadores/novo')
    await u.click(screen.getByRole('button', { name: 'Salvar prestador' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Informe o nome do prestador.')
    expect(m.salvarPrestador).not.toHaveBeenCalled()
  })

  it('libera comissão com valor próprio', async () => {
    const u = userEvent.setup()
    abrir('/admin/prestadores/p1')
    await u.click(await screen.findByRole('checkbox', { name: 'Liberar Tosa da raça' }))
    await u.type(screen.getByLabelText('Valor próprio de Tosa da raça (opcional)'), '30')
    expect(screen.getByText('Vale R$ 30,00 (valor próprio)')).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'Salvar comissões' }))
    await waitFor(() =>
      expect(m.salvarComissoes).toHaveBeenCalledWith('p1', [{ tipo_comissao_id: 'ct', valor: 30 }]),
    )
  })

  it('esconde as comissões do motorista', async () => {
    m.buscarPrestador.mockResolvedValue({ prestador: { ...existente, funcao: 'motorista', forma_pagamento: 'diaria' }, valores: [], comissoes: [] })
    abrir('/admin/prestadores/p1')
    await screen.findByText('Disponibilidade')
    expect(screen.queryByText('Comissões liberadas')).not.toBeInTheDocument()
  })

  it('grava valor novo com data de início', async () => {
    const u = userEvent.setup()
    m.gravarValor.mockResolvedValue()
    abrir('/admin/prestadores/p1')
    await u.type(await screen.findByLabelText('Valor da hora'), '20')
    await u.click(screen.getByRole('button', { name: 'Gravar novo valor' }))
    await waitFor(() => expect(m.gravarValor).toHaveBeenCalledWith('p1', 20, hojeISO()))
  })

  it('marca um dia como "não vem" com comentário', async () => {
    const u = userEvent.setup()
    abrir('/admin/prestadores/p1')
    const hoje = Number(hojeISO().slice(8))
    const botao = await screen.findByRole('button', { name: `Dia ${hoje}: sem marcação` })
    await u.click(botao) // vem
    await waitFor(() => expect(m.gravarDisponibilidade).toHaveBeenLastCalledWith('p1', hojeISO(), true, null))
    await u.click(await screen.findByRole('button', { name: `Dia ${hoje}: vem` })) // não vem
    await waitFor(() => expect(esc.marcarNaoVem).toHaveBeenCalledWith('p1', hojeISO(), null)) // a mesma função da Escala
    expect(screen.queryByText(/Saiu da escala/)).not.toBeInTheDocument() // não estava em nenhuma van
    await u.type(await screen.findByLabelText('Comentário do dia'), 'consulta')
    await u.click(screen.getByRole('button', { name: 'Salvar comentário' }))
    await waitFor(() => expect(m.gravarDisponibilidade).toHaveBeenLastCalledWith('p1', hojeISO(), false, 'consulta'))
    await u.click(screen.getByRole('button', { name: `Dia ${hoje}: não vem` })) // apaga
    await waitFor(() => expect(m.gravarDisponibilidade).toHaveBeenLastCalledWith('p1', hojeISO(), null, null))
    expect(within(screen.getByRole('grid')).getByRole('button', { name: `Dia ${hoje}: sem marcação` })).toBeInTheDocument()
  })

  it('"não vem" tira da van, avisa o lugar vazio e dá para desfazer', async () => {
    const u = userEvent.setup()
    const hoje = Number(hojeISO().slice(8))
    m.listarDisponibilidade.mockResolvedValue([{ data: hojeISO(), vem: true, comentario: null }])
    esc.escalaDaPessoa.mockResolvedValue([{ data: hojeISO(), vanId: 'v1', van: 'Van 1', papel: 'banho' }])
    abrir('/admin/prestadores/p1')
    await u.click(await screen.findByRole('button', { name: `Dia ${hoje}: vem` }))
    expect(await screen.findByText(/Saiu da escala da Van 1 em/)).toHaveTextContent('Falta pôr alguém do banho no lugar')
    await u.click(screen.getByRole('button', { name: 'Desfazer' }))
    await waitFor(() => expect(salvarEscala).toHaveBeenCalledWith(hojeISO(), 'v1', 'banho', 'p1'))
    expect(m.gravarDisponibilidade).toHaveBeenLastCalledWith('p1', hojeISO(), null, null)
    expect(await screen.findByRole('button', { name: `Dia ${hoje}: sem marcação` })).toBeInTheDocument()
  })

  it('ao desativar, diz quais vans e dias ficaram sem a pessoa', async () => {
    const u = userEvent.setup()
    esc.escalaDaPessoa.mockResolvedValue([
      { data: '2027-01-04', vanId: 'v1', van: 'Van 1', papel: 'banho' }, { data: '2027-01-05', vanId: 'v2', van: 'Van 2', papel: 'banho' }, { data: '2027-01-06', vanId: 'v1', van: 'Van 1', papel: 'banho' },
    ])
    abrir('/admin/prestadores/p1')
    await u.click(await screen.findByRole('checkbox', { name: 'Prestador ativo' }))
    expect(screen.queryByText(/saiu da escala/)).not.toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'Salvar prestador' }))
    expect(await screen.findByText(/José Bispo saiu da escala de amanhã em diante/)).toBeInTheDocument()
    expect(screen.getByText('Van 1: 04/01, 06/01')).toBeInTheDocument()
    expect(screen.getByText('Van 2: 05/01')).toBeInTheDocument()
  })
})
