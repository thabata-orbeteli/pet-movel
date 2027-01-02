import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import * as dados from '../dados/relatorios'
import * as semana from '../dados/semana'
import * as planilha from '../lib/planilha'
import NotaDoMesPrestadores from './NotaDoMesPrestadores'

vi.mock('../dados/relatorios')
vi.mock('../dados/semana')
vi.mock('../lib/planilha', async (orig) => ({ ...(await orig<typeof planilha>()), baixarPlanilha: vi.fn() }))

beforeEach(() => {
  vi.resetAllMocks()
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-03T15:00:00Z') })
  vi.mocked(semana.carregarWhatsApps).mockResolvedValue({ j: '+55 19 90000-0000', a: null })
  vi.mocked(dados.carregarNfDoMes).mockResolvedValue({
    mes: '2026-12-01', semanas: [{ semana: '2026-11-23', pagas: 0 }, { semana: '2026-11-30', pagas: 2 }],
      pessoas: [
        { prestador_id: 'j', nome: 'José Bispo', funcao: 'tosador', forma_pagamento: 'hora', semana: 3687.05, comissoes: 2550,
          extra: 0, correcoes: 0, ajuste: -15, total: 6222.05, semanas_pagas: ['2026-11-02', '2026-11-09', '2026-11-16', '2026-11-23'] },
        { prestador_id: 'a', nome: 'Angela Souza', funcao: 'banhista', forma_pagamento: 'diaria', semana: 450, comissoes: 40,
          extra: 20, correcoes: 10, ajuste: 0, vale_adiantado: 350, vale_anterior: 100, contas: 80, total: 850, semanas_pagas: ['2026-11-30'] },
        { prestador_id: 'f', nome: 'Só Férias', funcao: 'tosador', forma_pagamento: 'diaria', semana: 0, comissoes: 0,
          extra: 0, correcoes: 0, ajuste: 0, ferias: 800, total: 800, semanas_pagas: [] },
      ],
  })
})
afterEach(() => { vi.useRealTimers() })

it('nota do mês de cada prestador: WhatsApp com o texto, copiar sem telefone e planilha (R87, U86)', async () => {
  const u = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
  let copiado = ''
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (t: string) => { copiado = t } } })
  render(<NotaDoMesPrestadores />)
  const l = within(await screen.findByRole('list', { name: 'Nota Fiscal por prestador' }))
  const bispo = l.getByText('José Bispo').closest('li')!
  expect(bispo).toHaveTextContent('R$ 6.222,05')
  expect(bispo).toHaveTextContent('4 semanas pagas · semana R$ 3.687,05 · comissões R$ 2.550,00 · ajuste − R$ 15,00')
  const href = within(bispo).getByRole('link', { name: 'Enviar para José Bispo pelo WhatsApp' }).getAttribute('href')!
  expect(href).toMatch(/^https:\/\/wa\.me\/5519900000000\?text=/)
  expect(decodeURIComponent(href.split('text=')[1]).replace(/\u00a0/g, ' ')).toBe('Olá, José! Valor da nota de dezembro: R$ 6.222,05')
  await u.click(l.getByRole('button', { name: 'Copiar texto de Angela Souza' }))
  expect(copiado.replace(/\u00a0/g, ' ')).toBe('Olá, Angela! Valor da nota de dezembro: R$ 850,00')
  expect(l.getByText('Angela Souza').closest('li')!).toHaveTextContent('vale adiantado + R$ 350,00 · vale já recebido em outro mês − R$ 100,00 · conta da empresa que pagou + R$ 80,00')
  const ferias = l.getByText('Só Férias').closest('li')!
  expect(ferias).toHaveTextContent('Só Fériasférias R$ 800,00R$ 800,00')
  // semana já terminada sem ninguém pago
  expect(screen.getByText(/Ainda sem ninguém pago: semana de 23\/11 a 28\/11\./)).toBeInTheDocument()
  await u.click(screen.getByRole('button', { name: 'Baixar planilha: Nota Fiscal' }))
  const [arquivo, abas] = vi.mocked(planilha.baixarPlanilha).mock.calls[0]
  expect(arquivo).toBe('Nota Fiscal dos prestadores dezembro de 2026.xlsx')
  expect(abas[0].linhas[0]).toEqual(['José Bispo', { reais: 3687.05 }, { reais: 2550 }, { reais: 0 }, { reais: 0 }, { reais: -15 }, { reais: 0 }, { reais: 0 }, { reais: 0 }, { reais: 0 }, { reais: 6222.05 }, 4])
  expect(abas[0].linhas[2].slice(6)).toEqual([{ reais: 800 }, { reais: 0 }, { reais: 0 }, { reais: 0 }, { reais: 800 }, 0])
})
