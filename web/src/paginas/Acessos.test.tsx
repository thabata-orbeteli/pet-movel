import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as dados from '../dados/cadastros'
import Acessos from './Acessos'

vi.mock('../dados/cadastros')
vi.mock('../auth/sessao', () => ({ useSessao: () => ({ usuario: { id: 'a1', nome: 'Carlos' } }) }))
const m = vi.mocked(dados)

beforeEach(() => {
  vi.resetAllMocks()
  m.listarUsuarios.mockResolvedValue([
    { id: 'a1', login: 'admin', nome: 'Carlos', perfil: 'admin', van_id: null, ativo: true },
    { id: 'a2', login: 'dev', nome: 'Thábata', perfil: 'admin', van_id: null, ativo: true },
    { id: 'u1', login: 'VAN 01', nome: 'Van 1', perfil: 'van', van_id: 'v1', ativo: true },
  ])
  m.listarVans.mockResolvedValue([{ id: 'v1', nome: 'Van 1', placa: null, ativa: true, vencimento_licenciamento: null }])
  m.listarTrabalhoAdmin.mockResolvedValue([{ usuario_id: 'a1', funcoes: ['motorista'], ativo: true }])
  m.definirTrabalhoAdmin.mockResolvedValue()
})

describe('Acessos', () => {
  it('administrador marca o que pode fazer na van (Thábata 16/12)', async () => {
    const u = userEvent.setup()
    render(<Acessos />)
    const motorista = await screen.findByRole('checkbox', { name: 'Carlos pode trabalhar como motorista' })
    expect(motorista).toBeChecked()
    expect(screen.queryByRole('checkbox', { name: /Van 1 pode/ })).not.toBeInTheDocument()
    await u.click(screen.getByRole('checkbox', { name: 'Carlos pode trabalhar como banhista' }))
    await waitFor(() => expect(m.definirTrabalhoAdmin).toHaveBeenCalledWith('a1', ['motorista', 'banhista']))
  })

  it('não oferece desativar o próprio usuário', async () => {
    render(<Acessos />)
    await screen.findByText('Thábata')
    expect(screen.queryByRole('button', { name: 'Desativar Carlos' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Desativar Thábata' })).toBeInTheDocument()
    expect(screen.getByText(/acesso: VAN 01 · Van 1/)).toBeInTheDocument()
  })

  it('troca a senha chamando a função e mostra o aviso', async () => {
    const u = userEvent.setup()
    m.trocarSenha.mockResolvedValue({ ok: true })
    render(<Acessos />)
    await u.click(await screen.findByRole('button', { name: 'Trocar senha de Van 1' }))
    const form = screen.getByRole('form', { name: 'Trocar senha de Van 1' })
    expect(within(form).getByText(/sai do sistema e precisa entrar de novo/)).toBeInTheDocument()
    await u.type(within(form).getByLabelText('Senha nova'), 'segredo1')
    await u.type(within(form).getByLabelText('Repetir senha nova'), 'segredo1')
    await u.click(within(form).getByRole('button', { name: 'Salvar senha' }))
    await waitFor(() => expect(m.trocarSenha).toHaveBeenCalledWith('u1', 'segredo1'))
    expect(await screen.findByRole('status')).toHaveTextContent('precisa entrar de novo com a senha nova')
  })

  it('senhas diferentes não chamam a função', async () => {
    const u = userEvent.setup()
    render(<Acessos />)
    await u.click(await screen.findByRole('button', { name: 'Trocar senha de Van 1' }))
    await u.type(screen.getByLabelText('Senha nova'), 'segredo1')
    await u.type(screen.getByLabelText('Repetir senha nova'), 'outra123')
    await u.click(screen.getByRole('button', { name: 'Salvar senha' }))
    expect(screen.getByRole('alert')).toHaveTextContent('não são iguais')
    expect(m.trocarSenha).not.toHaveBeenCalled()
  })

  it('mostra o erro devolvido pela função', async () => {
    const u = userEvent.setup()
    m.trocarSenha.mockRejectedValue(new Error('Só administrador.'))
    render(<Acessos />)
    await u.click(await screen.findByRole('button', { name: 'Trocar senha de Van 1' }))
    await u.type(screen.getByLabelText('Senha nova'), 'segredo1')
    await u.type(screen.getByLabelText('Repetir senha nova'), 'segredo1')
    await u.click(screen.getByRole('button', { name: 'Salvar senha' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Só administrador.')
  })

  it('cria login de van escolhendo a van na lista', async () => {
    const u = userEvent.setup()
    m.criarAcesso.mockResolvedValue({ id: 'n1' })
    render(<Acessos />)
    await u.click(await screen.findByRole('button', { name: '+ Login de van' }))
    const form = screen.getByRole('form', { name: 'Novo login de van' })
    await u.type(within(form).getByLabelText('Nome'), 'Van 2')
    await u.type(within(form).getByLabelText(/Nome de acesso/), 'VAN 02')
    await u.click(within(form).getByLabelText('Van'))
    await u.click(screen.getByRole('option', { name: 'Van 1' }))
    await u.type(within(form).getByLabelText('Senha'), 'segredo1')
    await u.type(within(form).getByLabelText('Repetir senha'), 'segredo1')
    await u.click(within(form).getByRole('button', { name: 'Criar acesso' }))
    await waitFor(() =>
      expect(m.criarAcesso).toHaveBeenCalledWith({ login: 'VAN 02', nome: 'Van 2', perfil: 'van', van_id: 'v1', senha: 'segredo1' }),
    )
  })
})
