import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as dados from '../dados/semana'
import * as email from '../dados/email'
import { linhaExtrato } from '../test/semana'
import EnvioExtratos from './EnvioExtratos'

vi.mock('../dados/semana')
vi.mock('../dados/email')
vi.mock('../dados/pontoAdmin')
vi.mock('../lib/extratoImagem', async (orig) => ({ ...(await orig<object>()), gerarPngExtrato: vi.fn(() => new Promise(() => {})) }))
const d = vi.mocked(dados)
const em = vi.mocked(email)

const pessoas = [
  linhaExtrato({ prestador_id: 'a', nome: 'Angélica', diarias: 1, valor_diarias: 150, total: 150 }),
  linhaExtrato({ prestador_id: 'b', nome: 'Bernardo', diarias: 1, valor_diarias: 150, total: 150 }),
  linhaExtrato({ prestador_id: 'j', nome: 'José Bispo', minutos: 60, valor_horas: 19.38, total: 19.38 }),
]

beforeEach(() => {
  vi.resetAllMocks()
  d.carregarWhatsApps.mockResolvedValue({ a: '5511911112222', b: null, j: '5511933334444' })
  d.carregarEmailsPrestadores.mockResolvedValue({})
})

describe('Enviar extrato da semana a cada um (T61)', () => {
  it('um por vez, abre o WhatsApp da pessoa com o texto; sem WhatsApp vai para pendências', async () => {
    const u = userEvent.setup()
    render(<MemoryRouter><EnvioExtratos pessoas={pessoas} de="2026-11-29" ate="2026-12-05" aoFechar={() => {}} /></MemoryRouter>)
    const s = within(screen.getByRole('region', { name: 'Enviar extratos' }))
    expect(await s.findByText('1 de 2')).toBeInTheDocument()
    expect(s.getByText('Angélica')).toBeInTheDocument()
    await u.click(s.getByRole('button', { name: 'Só texto' }))
    const texto = s.getByLabelText(/Texto/) as HTMLTextAreaElement
    expect(texto.value).toContain('Olá, Angélica!\n*Pagamento da prestação de serviço* · semana de 29/11 a 05/12')
    expect(s.getByRole('link', { name: 'Abrir no WhatsApp' }).getAttribute('href')).toMatch(/^https:\/\/wa\.me\/5511911112222\?text=Ol%C3%A1%2C%20Ang%C3%A9lica/)

    // o texto editado vai no link
    await u.type(texto, ' Obrigado!')
    expect(decodeURIComponent(s.getByRole('link', { name: 'Abrir no WhatsApp' }).getAttribute('href')!)).toMatch(/Obrigado!$/)

    const p = within(s.getByRole('group', { name: 'Pendências do extrato' }))
    expect(p.getByRole('link', { name: 'Bernardo' })).toHaveAttribute('href', '/admin/prestadores/b')
    expect(p.getByText(/sem WhatsApp no cadastro/)).toBeInTheDocument()

    await u.click(s.getByRole('button', { name: 'Enviei · próximo' }))
    expect(s.getByText('2 de 2')).toBeInTheDocument()
    expect(s.getByText('José Bispo')).toBeInTheDocument()
    expect(s.getByRole('link', { name: 'Abrir no WhatsApp' }).getAttribute('href')).toMatch(/^https:\/\/wa\.me\/5511933334444\?/)
    expect((s.getByLabelText(/Texto/) as HTMLTextAreaElement).value).toContain('Olá, José!')

    await u.click(s.getByRole('button', { name: 'Pular' }))
    expect(s.getByRole('status')).toHaveTextContent('Pronto: todos os extratos desta lista foram vistos.')
  })

  it('com e-mail no cadastro, envia o mesmo texto pelo e-mail da empresa e passa para o próximo', async () => {
    d.carregarEmailsPrestadores.mockResolvedValue({ a: 'angelica@exemplo.com' })
    em.enviarEmail.mockResolvedValue({ ok: true, copia_enviados: true })
    const u = userEvent.setup()
    render(<MemoryRouter><EnvioExtratos pessoas={pessoas} de="2026-11-29" ate="2026-12-05" aoFechar={() => {}} /></MemoryRouter>)
    const s = within(screen.getByRole('region', { name: 'Enviar extratos' }))
    await u.click(await s.findByRole('button', { name: 'Só texto' }))
    await u.click(await s.findByRole('button', { name: 'Enviar por e-mail (angelica@exemplo.com)' }))
    expect(em.enviarEmail).toHaveBeenCalledWith(expect.objectContaining({
      para: 'angelica@exemplo.com', assunto: expect.stringContaining('Extrato da semana 29/11 a 05/12'),
      texto: expect.stringContaining('Olá, Angélica!'),
    }))
    expect(await s.findByText('2 de 2')).toBeInTheDocument()
    // José não tem e-mail: só o WhatsApp
    expect(s.queryByRole('button', { name: /Enviar por e-mail/ })).toBeNull()
  })
})
