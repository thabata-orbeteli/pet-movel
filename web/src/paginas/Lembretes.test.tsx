import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as dados from '../dados/lembretes'
import Lembretes from './Lembretes'

vi.mock('../dados/lembretes')
const d = vi.mocked(dados)

const lembrete = (n: number) => ({
  clienteId: `c${n}`, clienteNome: `Cliente ${n}`, vanId: 'v1', vanNome: 'Van 1',
  contatoNome: `Contato ${n}`, whatsapp: `+551199999000${n}`, texto: `Texto do cliente ${n}`,
})

beforeEach(() => {
  vi.resetAllMocks()
  try { localStorage.clear() } catch { /* sem armazenamento */ }
  d.carregarLembretes.mockResolvedValue({
    dia: '2026-12-08',
    lembretes: [lembrete(1), lembrete(2), lembrete(3)],
    pendencias: [{ clienteId: 'c9', clienteNome: 'Cliente 9', motivo: 'sem contato de agenda' }],
  })
})

const abrir = () =>
  render(<MemoryRouter initialEntries={['/admin/lembretes?dia=2026-12-08']}><Lembretes /></MemoryRouter>)

describe('Lembretes de amanhã', () => {
  it('mostra título, contador, textos e pendências no fim', async () => {
    abrir()
    expect(await screen.findByRole('heading', { name: 'Lembretes de 08/12 (terça-feira)' })).toBeInTheDocument()
    expect(d.carregarLembretes).toHaveBeenCalledWith('2026-12-08')
    expect(screen.getByText('0 de 3 abertos')).toBeInTheDocument()
    expect(screen.getByLabelText('Mensagem para Cliente 2')).toHaveValue('Texto do cliente 2')
    const pend = screen.getByRole('region', { name: 'Pendências' })
    expect(within(pend).getByText(/Cliente 9/)).toBeInTheDocument()
    expect(within(pend).getByText(/sem contato de agenda/)).toBeInTheDocument()
    expect(within(pend).queryByText('Abrir WhatsApp')).not.toBeInTheDocument()
  })

  it('o link usa o texto editado, abre em nova aba, marca como aberto e passa o foco', async () => {
    const u = userEvent.setup()
    abrir()
    const primeiro = within(await screen.findByRole('article', { name: 'Lembrete de Cliente 1' }))
    const caixa = primeiro.getByLabelText('Mensagem para Cliente 1')
    await u.clear(caixa)
    await u.type(caixa, 'Oi!')
    const link = primeiro.getByRole('link', { name: 'Abrir WhatsApp' })
    expect(link).toHaveAttribute('href', 'https://wa.me/5511999990001?text=Oi!')
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', 'noopener')

    link.addEventListener('click', (e) => e.preventDefault())
    await u.click(link)
    expect(screen.getByText('1 de 3 abertos')).toBeInTheDocument()
    expect(primeiro.getByText('✓ aberto')).toBeInTheDocument()
    const segundo = within(screen.getByRole('article', { name: 'Lembrete de Cliente 2' }))
    expect(segundo.getByRole('link', { name: 'Abrir WhatsApp' })).toHaveFocus()
    expect(localStorage.getItem('lembretes-abertos-2026-12-08')).toBe('["c1"]')
  })

  it('lembra o que já foi aberto', async () => {
    localStorage.setItem('lembretes-abertos-2026-12-08', '["c2","c3"]')
    abrir()
    expect(await screen.findByText('2 de 3 abertos')).toBeInTheDocument()
  })

  it('avisa quando não há atendimentos', async () => {
    d.carregarLembretes.mockResolvedValue({ dia: '2026-12-08', lembretes: [], pendencias: [] })
    abrir()
    expect(await screen.findByText('Nenhum atendimento para esse dia.')).toBeInTheDocument()
  })

  it('mostra o erro de carga', async () => {
    d.carregarLembretes.mockRejectedValue(new Error('Sem conexão.'))
    abrir()
    expect(await screen.findByRole('alert')).toHaveTextContent('Sem conexão.')
  })

  it('sem dia escolhido, abre o próximo dia com atendimento depois do planejamento', async () => {
    d.proximoDiaDosLembretes.mockResolvedValue('2026-12-07')
    d.carregarLembretes.mockResolvedValue({ dia: '2026-12-07', lembretes: [lembrete(1)], pendencias: [] })
    render(<MemoryRouter initialEntries={['/admin/lembretes?depois=2026-12-05']}><Lembretes /></MemoryRouter>)
    expect(await screen.findByRole('heading', { name: 'Lembretes de 07/12 (segunda-feira)' })).toBeInTheDocument()
    expect(d.proximoDiaDosLembretes).toHaveBeenCalledWith('2026-12-05')
    expect(d.carregarLembretes).toHaveBeenCalledWith('2026-12-07')
  })
})
