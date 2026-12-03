import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as dados from '../dados/faturaPublica'
import { pixCopiaECola } from '../lib/pix'
import FaturaPublica, { telefoneBonito } from './FaturaPublica'

vi.mock('../dados/faturaPublica')
const d = vi.mocked(dados)

const base = (x: Partial<dados.FaturaPublica> = {}): dados.FaturaPublica => ({
  encontrada: true, nome: 'Priscila', mes: '2026-11-01',
  atendimentos: [
    { data: '2026-11-03', servicos: [{ pet: 'Thor', servico: 'Banho', valor: 75 }, { pet: 'Lulu', servico: 'Banho', valor: 75 }] },
    { data: '2026-11-17', servicos: [{ pet: 'Thor', servico: 'Banho', valor: 75 }, { pet: 'Lulu', servico: 'Banho', valor: 75 }] },
  ],
  saldo_anterior: 20, total: 300, pago: 0, em_aberto: 320, substituida: null, em_conferencia: false, a_conferir: false,
  empresa: { nome: 'Studio Pet Móvel', razao_social: 'Studio Pet Móvel LTDA', cnpj: '19.780.608/0001-04', chave_pix: '19780608000104',
    pix_nome: 'STUDIO PET MOVEL', pix_cidade: 'SAO PAULO', whatsapp: '+5511965112022', email: 'falecom@studiopetmovel.com', site: 'studiopetmovel.com.br' },
  ...x,
})
const abrir = (token = 'a'.repeat(64)) => render(
  <MemoryRouter initialEntries={[`/f/${token}`]}><Routes><Route path="/f/:token" element={<FaturaPublica />} /></Routes></MemoryRouter>,
)
let copiado = ''
beforeEach(() => {
  vi.resetAllMocks()
  copiado = ''
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (t: string) => { copiado = t } } })
})

describe('Página da fatura (sem login)', () => {
  it('resumo, atendimentos por data, saldo anterior e total', async () => {
    d.carregarFaturaPublica.mockResolvedValue(base())
    abrir()
    expect(await screen.findByRole('heading', { name: 'Resumo de novembro · Priscila' })).toBeInTheDocument()
    expect(d.carregarFaturaPublica).toHaveBeenCalledWith('a'.repeat(64))
    expect(screen.getByText('Terça, 3/11')).toBeInTheDocument()
    expect(screen.getAllByText('Thor · banho')).toHaveLength(2)
    expect(screen.getByText('Saldo anterior').nextSibling).toHaveTextContent('R$ 20,00')
    expect(document.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('noindex, nofollow')
  })

  it('"Copiar Pix copia e cola" copia o código com o valor em aberto', async () => {
    d.carregarFaturaPublica.mockResolvedValue(base())
    abrir()
    await userEvent.click(await screen.findByRole('button', { name: 'Copiar Pix copia e cola' }))
    await waitFor(() => expect(copiado).toBe(pixCopiaECola({
      chave: '19780608000104', nome: 'STUDIO PET MOVEL', cidade: 'SAO PAULO', valor: 320, identificador: 'Fatura202611',
    })))
    expect(copiado).toContain('5406320.00')
    expect(screen.getByRole('link', { name: 'Enviar comprovante' }).getAttribute('href')).toMatch(/^https:\/\/wa\.me\/5511965112022\?text=/)
  })

  it('token inválido mostra "Fatura não encontrada"', async () => {
    d.carregarFaturaPublica.mockResolvedValue(null)
    abrir('xyz')
    expect(await screen.findByRole('heading', { name: 'Fatura não encontrada' })).toBeInTheDocument()
  })

  it('fatura paga mostra "Paga" sem Pix', async () => {
    d.carregarFaturaPublica.mockResolvedValue(base({ em_aberto: 0, pago: 320 }))
    abrir()
    expect(await screen.findByText('Paga')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Copiar Pix copia e cola' })).not.toBeInTheDocument()
  })

  it('em conferência: sem Pix e com aviso', async () => {
    d.carregarFaturaPublica.mockResolvedValue(base({ em_conferencia: true }))
    abrir()
    expect(await screen.findByText(/ainda está em conferência/)).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Pagar com Pix' })).not.toBeInTheDocument()
  })

  it('nenhum telefone ou endereço do cliente na tela (só o WhatsApp da empresa)', async () => {
    d.carregarFaturaPublica.mockResolvedValue(base())
    const { container } = abrir()
    await screen.findByRole('heading', { name: /Resumo/ })
    const texto = container.textContent ?? ''
    expect(texto.match(/\(\d{2}\) \d{4,5}-\d{4}/g)).toEqual(['(11) 96511-2022'])
    expect(texto).not.toMatch(/Rua|Avenida|CEP|Torre|Apto/i)
  })

  it('telefone da empresa formatado', () => {
    expect(telefoneBonito('+5511965112022')).toBe('(11) 96511-2022')
  })
})
