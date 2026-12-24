import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as pontoAdmin from '../dados/pontoAdmin'
import * as semana from '../dados/semana'
import * as imagem from '../lib/extratoImagem'
import { linhaExtrato } from '../test/semana'
import EnvioExtratos from './EnvioExtratos'

vi.mock('../dados/semana')
vi.mock('../dados/pontoAdmin')
vi.mock('../lib/extratoImagem', async (orig) => ({ ...(await orig<typeof imagem>()), gerarPngExtrato: vi.fn() }))
const s = vi.mocked(semana)
const p = vi.mocked(pontoAdmin)
const im = vi.mocked(imagem)

const bispo = linhaExtrato({
  prestador_id: 'j', nome: 'José Bispo', funcao: 'tosador', forma_pagamento: 'hora', minutos: 465, valor_horas: 150.2,
  comissoes: 55, vales: 100, total: 105.2,
  dias: [{ data: '2026-11-02', diaria: 0, minutos: 465, valor_horas: 150.2, ponto_pendente: false, comissoes: 55, vales: 100,
    sem_valor: false, van_avisou_diferenca: false }],
})
const comissoes = [
  { id: 'c1', valor: 25, pendente: false, definida_pelo_carlos: false, prestador_id: 'j', data: '2026-11-02', cliente: 'Ana', van: 'Van 1', pet: 'Rex', tipo: 'Tosa', g: false },
  { id: 'c2', valor: 30, pendente: false, definida_pelo_carlos: false, prestador_id: 'j', data: '2026-11-02', cliente: 'Ana', van: 'Van 1', pet: 'Bob', tipo: 'Trimming/Stripping', g: false },
]

beforeEach(() => {
  vi.resetAllMocks()
  s.carregarWhatsApps.mockResolvedValue({ j: '5511933334444' })
  s.carregarEmailsPrestadores.mockResolvedValue({})
  p.carregarSemanaPonto.mockResolvedValue({
    pessoas: [{ id: 'j', nome: 'José Bispo' }], pendentes: [],
    dias: { j: [{ data: '2026-11-02', entrada: '2026-11-02T11:00:00Z', saida_almoco: null, volta_almoco: null, saida: '2026-11-02T19:45:00Z', corrigido_em: null, corrigido_por: null, motivo_correcao: null }] },
  })
  im.gerarPngExtrato.mockResolvedValue(new Blob(['png'], { type: 'image/png' }))
  URL.createObjectURL = vi.fn(() => 'blob:extrato')
  URL.revokeObjectURL = vi.fn()
})
afterEach(() => {
  for (const k of ['canShare', 'share', 'clipboard']) Reflect.deleteProperty(navigator, k)
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})
const abrir = (l = bispo) => render(<MemoryRouter><EnvioExtratos pessoas={[l]} comissoes={comissoes} de="2026-11-01" ate="2026-11-07" aoFechar={() => {}} /></MemoryRouter>)
const CONVERSA = 'https://wa.me/5511933334444?text=Olá, José! Segue o extrato da semana de 01/11 a 07/11.'

describe('extrato em imagem (R69)', () => {
  it('gera a imagem com horas, tosas e vales do banco; no computador copia a imagem e abre a conversa', async () => {
    render(<MemoryRouter><EnvioExtratos pessoas={[bispo]} comissoes={comissoes} de="2026-11-01" ate="2026-11-07" aoFechar={() => {}} /></MemoryRouter>)
    const r = within(screen.getByRole('region', { name: 'Enviar extratos' }))
    const img = await r.findByRole('img', { name: 'Extrato de José Bispo' })
    expect(img).toHaveAttribute('src', 'blob:extrato')
    expect(p.carregarSemanaPonto).toHaveBeenCalledWith('2026-11-01', '2026-11-07')

    // o modelo desenhado é o da semana, com o ponto carregado
    const modelo = im.gerarPngExtrato.mock.calls.at(-1)![0]
    expect(modelo.horas?.linhas).toEqual([{ dia: 'Seg 02/11', entrada: '08:00', saida: '16:45', horas: '7h45' }])
    expect(modelo.comissoes?.tipos).toEqual(['Tosa', 'Trimming'])
    expect(modelo.comissoes?.valor).toBe(55)
    expect(modelo.vales?.total).toBe(-100)
    expect(modelo.aReceber).toBe(105.2)

    // Chrome no Windows também sabe "compartilhar", mas no computador vale copiar e abrir a conversa certa
    Object.defineProperty(navigator, 'canShare', { value: () => true, configurable: true })
    const u = userEvent.setup()
    const write = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { write }, configurable: true })
    vi.stubGlobal('ClipboardItem', class { tipos: object; constructor(t: object) { this.tipos = t } })
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    await u.click(r.getByRole('button', { name: 'Abrir no WhatsApp' }))
    expect(await r.findByRole('status')).toHaveTextContent('Imagem copiada. Na conversa, aperte Ctrl+V e envie.')
    expect(Object.keys(write.mock.calls[0][0][0].tipos)).toEqual(['image/png'])
    expect(decodeURIComponent(open.mock.calls[0][0] as string)).toBe(CONVERSA)
    expect(decodeURIComponent(r.getByRole('link', { name: 'Abrir a conversa' }).getAttribute('href')!)).toBe(CONVERSA)
    expect(r.queryByRole('button', { name: 'Compartilhar imagem' })).not.toBeInTheDocument()
  })

  it('navegador que não copia imagem: baixa o arquivo e abre a conversa', async () => {
    const u = userEvent.setup()
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true })
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    const baixados: string[] = []
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { baixados.push(this.download) })
    abrir()
    await u.click(await screen.findByRole('button', { name: 'Abrir no WhatsApp' }))
    expect(await screen.findByRole('status')).toHaveTextContent('Imagem baixada')
    expect(baixados).toEqual(['extrato-jose-bispo-2026-11-07.png'])
    expect(open).toHaveBeenCalledOnce()
  })

  it('no celular compartilha o arquivo PNG', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    const share = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'canShare', { value: () => true, configurable: true })
    Object.defineProperty(navigator, 'share', { value: share, configurable: true })
    render(<MemoryRouter><EnvioExtratos pessoas={[bispo]} comissoes={comissoes} de="2026-11-01" ate="2026-11-07" aoFechar={() => {}} /></MemoryRouter>)
    const botao = await screen.findByRole('button', { name: 'Abrir no WhatsApp' })
    botao.click()
    await vi.waitFor(() => expect(share).toHaveBeenCalled())
    const arg = share.mock.calls[0][0] as { files: File[] }
    expect(arg.files[0].name).toBe('extrato-jose-bispo-2026-11-07.png')
    expect(arg.files[0].type).toBe('image/png')
  })

  it('diarista também tem a imagem, com as diárias dia a dia, e a versão só texto', async () => {
    const u = userEvent.setup()
    abrir(linhaExtrato({ prestador_id: 'j', nome: 'Angélica', diarias: 1, valor_diarias: 150, total: 150,
      dias: [{ ...bispo.dias[0], minutos: 0, valor_horas: 0, comissoes: 0, vales: 0, diaria: 150 }] }))
    expect(await screen.findByRole('img', { name: 'Extrato de Angélica' })).toBeInTheDocument()
    expect(p.carregarSemanaPonto).not.toHaveBeenCalled()
    const modelo = im.gerarPngExtrato.mock.calls.at(-1)![0]
    expect(modelo.diarias).toEqual({ linhas: [{ rotulo: 'Seg 02/11', valor: 150 }], total: 'Total · 1 diária', valor: 150 })
    expect(modelo.horas).toBeNull()

    await u.click(screen.getByRole('button', { name: 'Só texto' }))
    expect(screen.queryByRole('img')).not.toBeInTheDocument()
    expect((screen.getByLabelText(/Texto/) as HTMLTextAreaElement).value).toContain('Diárias: 02/11')
  })
})
