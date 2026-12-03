import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as dados from '../dados/cadastros'
import Cadastros from './Cadastros'

vi.mock('../dados/cadastros')
const m = vi.mocked(dados)

beforeEach(() => {
  vi.resetAllMocks()
  m.listarVans.mockResolvedValue([{ id: 'v1', nome: 'Van 1', placa: 'ABC1D23', ativa: true }])
  m.listarFeriados.mockResolvedValue([
    { id: 'f1', data: '2026-12-25', nome: 'Natal', abrangencia: 'nacional', cidade: null },
    { id: 'f0', data: '2026-01-26', nome: 'Aniversário de Santo André', abrangencia: 'municipal', cidade: 'Santo André' },
  ])
  m.listarCategoriasGasto.mockResolvedValue([])
  m.criarFeriado.mockResolvedValue(undefined)
  m.lerMinutosAlerta.mockResolvedValue(10)
  m.salvarMinutosAlerta.mockResolvedValue(undefined)
})

describe('Cadastros', () => {
  it('lista feriados por data com dia da semana e abrangência', async () => {
    render(<Cadastros />)
    expect(await screen.findByText('25/12/2026 · Natal')).toBeInTheDocument()
    expect(screen.getByText('sexta-feira · Nacional')).toBeInTheDocument()
    expect(screen.getByText(/Municipal · Santo André/)).toBeInTheDocument()
  })

  it('feriado municipal exige cidade', async () => {
    const u = userEvent.setup()
    render(<Cadastros />)
    await screen.findByText('25/12/2026 · Natal')
    await u.click(screen.getByRole('button', { name: '+ Feriado' }))
    const form = screen.getByRole('form', { name: 'Feriado' })
    await u.type(within(form).getByLabelText('Nome do feriado'), 'Aniversário de São Caetano')
    await u.click(within(form).getByRole('button', { name: 'Municipal' }))
    await u.click(within(form).getByRole('button', { name: 'Salvar feriado' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Escolha a cidade')
    expect(m.criarFeriado).not.toHaveBeenCalled()

    await u.click(within(form).getByLabelText('Cidade'))
    await u.click(screen.getByRole('option', { name: 'São Caetano do Sul' }))
    await u.click(within(form).getByRole('button', { name: 'Salvar feriado' }))
    await waitFor(() =>
      expect(m.criarFeriado).toHaveBeenCalledWith({
        data: `${new Date().getFullYear()}-01-01`, nome: 'Aniversário de São Caetano',
        abrangencia: 'municipal', cidade: 'São Caetano do Sul',
      }),
    )
  })
})

describe('Cadastros · alerta de espera (T32)', () => {
  it('mostra os minutos atuais e salva um valor de 1 a 120', async () => {
    const u = userEvent.setup()
    render(<Cadastros />)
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
