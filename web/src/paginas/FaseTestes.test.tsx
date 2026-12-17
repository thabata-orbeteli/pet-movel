import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as dados from '../dados/faseTestes'
import FaseTestes, { textoPrevia } from './FaseTestes'

vi.mock('../dados/faseTestes')
const m = vi.mocked(dados)

function abrir() {
  return render(<MemoryRouter><FaseTestes /></MemoryRouter>)
}

beforeEach(() => {
  vi.resetAllMocks()
  m.lerModoTeste.mockResolvedValue(true)
  m.listarTipos.mockResolvedValue([
    { tabela: 'cliente', rotulo: 'Cliente', lancamento: false },
    { tabela: 'atendimento', rotulo: 'Atendimento', lancamento: true },
  ])
  m.listarRegistros.mockResolvedValue([{ id: 'c1', descricao: 'Maria Teste' }, { id: 'c2', descricao: 'João Teste' }])
  m.enderecosClientes.mockResolvedValue({})
  m.previaExclusao.mockResolvedValue([
    { tabela: 'cliente', rotulo: 'Cliente', quantidade: 1, bucket: null, fotos: [] },
    { tabela: 'atendimento', rotulo: 'Atendimento', quantidade: 3, bucket: null, fotos: [] },
  ])
  m.excluirRegistro.mockResolvedValue([
    { tabela: 'cliente', rotulo: 'Cliente', quantidade: 1, bucket: null, fotos: [] },
    { tabela: 'atendimento', rotulo: 'Atendimento', quantidade: 3, bucket: null, fotos: [] },
  ])
  m.apagarLancamentos.mockResolvedValue([
    { tabela: 'atendimento', rotulo: 'Atendimento', quantidade: 40, bucket: null, fotos: [] },
    { tabela: 'multa_van', rotulo: 'Multa de van', quantidade: 2, bucket: 'multas', fotos: [] },
  ])
  m.removerFotos.mockResolvedValue({ removidas: 0, falharam: 0 })
  m.encerrarFaseTestes.mockResolvedValue(undefined)
})

describe('Fase de testes', () => {
  it('escolhe tipo e registro, mostra a prévia e exclui só depois de confirmar', async () => {
    const u = userEvent.setup()
    abrir()
    await u.click(await screen.findByLabelText('Tipo'))
    await u.click(await screen.findByRole('option', { name: /Cliente/ }))
    await waitFor(() => expect(m.listarRegistros).toHaveBeenCalledWith('cliente'))
    await u.click(screen.getByLabelText('Cliente'))
    await u.click(await screen.findByRole('option', { name: 'Maria Teste' }))
    await u.click(screen.getByRole('button', { name: 'Excluir' }))

    const conf = await screen.findByRole('group', { name: 'Confirmar exclusão' })
    expect(m.previaExclusao).toHaveBeenCalledWith('cliente', 'c1')
    expect(within(conf).getByText('3 × Atendimento')).toBeInTheDocument()
    expect(m.excluirRegistro).not.toHaveBeenCalled()

    await u.click(within(conf).getByRole('button', { name: 'Sim, excluir' }))
    await waitFor(() => expect(m.excluirRegistro).toHaveBeenCalledWith('cliente', 'c1'))
    expect(await screen.findByText('Excluído: 1 × Cliente, 3 × Atendimento.')).toBeInTheDocument()
    expect(m.removerFotos).not.toHaveBeenCalled()
  })

  it('cliente: mostra o endereço embaixo do nome e acha pelo número da casa', async () => {
    const u = userEvent.setup()
    m.enderecosClientes.mockResolvedValue({ c1: 'Swiss Park · Casa 441', c2: 'Rua das Flores, 12' })
    abrir()
    await u.click(await screen.findByLabelText('Tipo'))
    await u.click(await screen.findByRole('option', { name: /Cliente/ }))
    await waitFor(() => expect(m.enderecosClientes).toHaveBeenCalled())
    await u.type(screen.getByLabelText('Cliente'), '441')
    const opcoes = await screen.findAllByRole('option')
    expect(opcoes).toHaveLength(1)
    expect(opcoes[0]).toHaveTextContent('Maria Teste')
    expect(opcoes[0]).toHaveTextContent('Swiss Park · Casa 441')
    await u.click(opcoes[0])
    await u.click(screen.getByRole('button', { name: 'Excluir' }))
    expect(await screen.findByText('Excluir “Maria Teste” (Swiss Park · Casa 441)?')).toBeInTheDocument()
  })

  it('com fotos: a prévia mostra "e N fotos", exclui, tira as fotos e avisa as que não saíram', async () => {
    const u = userEvent.setup()
    const itens = [
      { tabela: 'caixa_van', rotulo: 'Caixa da van', quantidade: 1, bucket: null, fotos: [] },
      { tabela: 'movimento_caixa', rotulo: 'Movimento de caixa', quantidade: 4, bucket: 'cupons', fotos: ['e/v/1.jpg', 'e/v/2.jpg', 'e/v/3.jpg'] },
    ]
    m.previaExclusao.mockResolvedValue(itens)
    m.excluirRegistro.mockResolvedValue(itens)
    m.removerFotos.mockResolvedValue({ removidas: 2, falharam: 1 })
    abrir()
    await u.click(await screen.findByLabelText('Tipo'))
    await u.click(await screen.findByRole('option', { name: /Cliente/ }))
    await u.click(screen.getByLabelText('Cliente'))
    await u.click(await screen.findByRole('option', { name: 'Maria Teste' }))
    await u.click(screen.getByRole('button', { name: 'Excluir' }))
    const conf = await screen.findByRole('group', { name: 'Confirmar exclusão' })
    expect(within(conf).getByText('e 3 fotos')).toBeInTheDocument()
    await u.click(within(conf).getByRole('button', { name: 'Sim, excluir' }))
    await waitFor(() => expect(m.removerFotos).toHaveBeenCalledWith(itens))
    expect(await screen.findByText('Excluído: 1 × Caixa da van, 4 × Movimento de caixa e 2 fotos.')).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('1 foto não saiu do armazenamento')
  })

  it('erro ao tirar as fotos não desfaz a exclusão', async () => {
    const u = userEvent.setup()
    m.apagarLancamentos.mockResolvedValue([
      { tabela: 'multa_van', rotulo: 'Multa de van', quantidade: 2, bucket: 'multas', fotos: ['e/a.jpg', 'e/b.jpg'] },
    ])
    m.removerFotos.mockResolvedValue({ removidas: 0, falharam: 2 })
    abrir()
    await u.click(await screen.findByRole('button', { name: 'Apagar todos os lançamentos' }))
    const sec = screen.getByRole('region', { name: 'Apagar todos os lançamentos' })
    await u.type(within(sec).getByLabelText('Digite APAGAR para confirmar'), 'APAGAR')
    await u.click(within(sec).getByRole('button', { name: 'Apagar todos os lançamentos' }))
    expect(await screen.findByText('2 lançamento(s) apagado(s).')).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('2 fotos não saíram do armazenamento')
  })

  it('mostra o erro do banco (ex.: van com acesso de login)', async () => {
    const u = userEvent.setup()
    m.previaExclusao.mockRejectedValue(new Error('Não dá para excluir: 1 acesso(s) de login usa(m) este registro.'))
    abrir()
    await u.click(await screen.findByLabelText('Tipo'))
    await u.click(await screen.findByRole('option', { name: /Cliente/ }))
    await u.click(screen.getByLabelText('Cliente'))
    await u.click(await screen.findByRole('option', { name: 'João Teste' }))
    await u.click(screen.getByRole('button', { name: 'Excluir' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('acesso(s) de login')
  })

  it('apagar todos os lançamentos só com APAGAR digitado', async () => {
    const u = userEvent.setup()
    abrir()
    await u.click(await screen.findByRole('button', { name: 'Apagar todos os lançamentos' }))
    const sec = screen.getByRole('region', { name: 'Apagar todos os lançamentos' })
    const botao = within(sec).getByRole('button', { name: 'Apagar todos os lançamentos' })
    expect(botao).toBeDisabled()
    await u.type(within(sec).getByLabelText('Digite APAGAR para confirmar'), 'apagar')
    expect(botao).toBeEnabled()
    await u.click(botao)
    await waitFor(() => expect(m.apagarLancamentos).toHaveBeenCalledWith('apagar', []))
    expect(await screen.findByText('42 lançamento(s) apagado(s).')).toBeInTheDocument()
  })

  it('apagar todos mantém os tipos marcados', async () => {
    const u = userEvent.setup()
    m.listarTipos.mockResolvedValue([
      { tabela: 'cliente', rotulo: 'Cliente', lancamento: false },
      { tabela: 'atendimento', rotulo: 'Atendimento', lancamento: true },
      { tabela: 'lancamento_financeiro', rotulo: 'Despesa ou receita', lancamento: true },
    ])
    abrir()
    const sec = await screen.findByRole('region', { name: 'Apagar todos os lançamentos' })
    expect(within(sec).queryByRole('checkbox', { name: 'Cliente' })).not.toBeInTheDocument()
    await u.click(await within(sec).findByRole('checkbox', { name: 'Despesa ou receita' }))
    await u.click(within(sec).getByRole('button', { name: 'Apagar todos os lançamentos' }))
    expect(within(sec).getByText(/menos: Despesa ou receita/)).toBeInTheDocument()
    await u.type(within(sec).getByLabelText('Digite APAGAR para confirmar'), 'APAGAR')
    await u.click(within(sec).getByRole('button', { name: 'Apagar todos os lançamentos' }))
    await waitFor(() => expect(m.apagarLancamentos).toHaveBeenCalledWith('APAGAR', ['lancamento_financeiro']))
  })

  it('encerrar pede ENCERRAR e depois a tela some', async () => {
    const u = userEvent.setup()
    abrir()
    await u.click(await screen.findByRole('button', { name: 'Encerrar a fase de testes' }))
    const sec = screen.getByRole('region', { name: 'Encerrar a fase de testes' })
    await u.type(within(sec).getByLabelText('Digite ENCERRAR para confirmar'), 'ENCERRAR')
    m.lerModoTeste.mockResolvedValue(false)
    await u.click(within(sec).getByRole('button', { name: 'Encerrar a fase de testes' }))
    await waitFor(() => expect(m.encerrarFaseTestes).toHaveBeenCalledWith('ENCERRAR'))
    expect(await screen.findByText('A fase de testes foi encerrada. Nada mais se exclui.')).toBeInTheDocument()
    expect(screen.queryByText('Excluir um registro')).not.toBeInTheDocument()
  })

  it('texto da prévia', () => {
    expect(textoPrevia([{ tabela: 'pet', rotulo: 'Pet', quantidade: 2, bucket: null, fotos: [] }])).toBe('2 × Pet')
  })
})
