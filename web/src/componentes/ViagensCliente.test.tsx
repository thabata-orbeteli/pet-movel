import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as agenda from '../dados/agendaFixa'
import { somarDias } from '../lib/planejamento'
import { formatarData } from '../lib/precos'
import { hojeISO } from '../lib/prestadores'
import ViagensCliente from './ViagensCliente'

vi.mock('../dados/agendaFixa')
const a = vi.mocked(agenda)
const hoje = hojeISO()

beforeEach(() => {
  vi.resetAllMocks()
  a.listarViagens.mockResolvedValue([
    { id: 'v1', ida: somarDias(hoje, 10), volta: somarDias(hoje, 20), observacao: 'praia' },
    { id: 'v0', ida: somarDias(hoje, -40), volta: somarDias(hoje, -30), observacao: null },
  ])
  a.registrarViagem.mockResolvedValue(2)
  a.agendadosNaViagem.mockResolvedValue([])
  a.removerViagem.mockResolvedValue(2)
})

describe('ViagensCliente', () => {
  it('lista só as viagens que não terminaram', async () => {
    render(<ViagensCliente clienteId="c1" />)
    expect(await screen.findByRole('listitem', { name: `Viagem de ${formatarData(somarDias(hoje, 10))} a ${formatarData(somarDias(hoje, 20))}` }))
      .toHaveTextContent('praia')
    expect(screen.getAllByRole('listitem')).toHaveLength(1)
  })

  it('anota a viagem com ida e volta e diz quantos foram cancelados', async () => {
    const u = userEvent.setup()
    render(<ViagensCliente clienteId="c1" />)
    await u.click(await screen.findByRole('button', { name: '+ Anotar viagem' }))
    const f = screen.getByRole('form', { name: 'Anotar viagem' })
    fireEvent.change(within(f).getByLabelText('Volta'), { target: { value: somarDias(hoje, 30) } })
    fireEvent.change(within(f).getByLabelText('Ida'), { target: { value: somarDias(hoje, 35) } })
    await u.click(within(f).getByRole('button', { name: 'Anotar viagem' }))
    expect(screen.getByRole('alert')).toHaveTextContent('A volta tem que ser depois da ida.')
    expect(a.registrarViagem).not.toHaveBeenCalled()

    fireEvent.change(within(f).getByLabelText('Ida'), { target: { value: somarDias(hoje, 25) } })
    await u.type(within(f).getByLabelText('Observação (opcional)'), 'sítio')
    await u.click(within(f).getByRole('button', { name: 'Anotar viagem' }))
    await waitFor(() => expect(a.registrarViagem).toHaveBeenCalledWith('c1', somarDias(hoje, 25), somarDias(hoje, 30), 'sítio'))
    expect(await screen.findByRole('status')).toHaveTextContent('2 atendimentos cancelados no período')
  })

  it('remove com confirmação na própria tela', async () => {
    const u = userEvent.setup()
    render(<ViagensCliente clienteId="c1" />)
    await u.click(await screen.findByRole('button', { name: 'Remover viagem' }))
    expect(screen.getByText(/Os dias voltam para a agenda/)).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'Remover' }))
    await waitFor(() => expect(a.removerViagem).toHaveBeenCalledWith('v1'))
    expect(await screen.findByRole('status')).toHaveTextContent('2 dias voltaram para a agenda')
  })

  it('antes de anotar, mostra quais agendados a viagem vai cancelar (QA 16/12)', async () => {
    a.agendadosNaViagem.mockResolvedValue(['2026-12-02', '2026-12-09'])
    const u = userEvent.setup()
    render(<ViagensCliente clienteId="c1" />)
    await u.click(await screen.findByRole('button', { name: '+ Anotar viagem' }))
    const f = screen.getByRole('form', { name: 'Anotar viagem' })
    fireEvent.change(within(f).getByLabelText('Ida'), { target: { value: somarDias(hoje, 25) } })
    fireEvent.change(within(f).getByLabelText('Volta'), { target: { value: somarDias(hoje, 30) } })
    expect(await within(f).findByRole('note')).toHaveTextContent('Vai cancelar 2 atendimentos: 02/12, 09/12.')
    expect(a.agendadosNaViagem).toHaveBeenCalledWith('c1', somarDias(hoje, 25), somarDias(hoje, 30))
  })
})
