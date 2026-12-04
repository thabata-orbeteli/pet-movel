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
  m.previaExclusao.mockResolvedValue([
    { tabela: 'cliente', rotulo: 'Cliente', quantidade: 1 },
    { tabela: 'atendimento', rotulo: 'Atendimento', quantidade: 3 },
  ])
  m.excluirRegistro.mockResolvedValue([
    { tabela: 'cliente', rotulo: 'Cliente', quantidade: 1 },
    { tabela: 'atendimento', rotulo: 'Atendimento', quantidade: 3 },
  ])
  m.apagarLancamentos.mockResolvedValue(42)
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
    await waitFor(() => expect(m.apagarLancamentos).toHaveBeenCalledWith('apagar'))
    expect(await screen.findByText('42 lançamento(s) apagado(s).')).toBeInTheDocument()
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
    expect(textoPrevia([{ tabela: 'pet', rotulo: 'Pet', quantidade: 2 }])).toBe('2 × Pet')
  })
})
