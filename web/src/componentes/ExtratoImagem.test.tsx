import { render, screen, within } from '@testing-library/react'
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
afterEach(() => { Reflect.deleteProperty(navigator, 'canShare'); Reflect.deleteProperty(navigator, 'share') })

describe('extrato em imagem de quem recebe por hora (R69)', () => {
  it('gera a imagem com horas, tosas e vales do banco; baixar e abrir a conversa; sem o texto da R66', async () => {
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

    expect(r.getByRole('link', { name: 'Baixar imagem' })).toHaveAttribute('download', 'extrato-jose-bispo-2026-11-07.png')
    expect(decodeURIComponent(r.getByRole('link', { name: 'Abrir conversa no WhatsApp' }).getAttribute('href')!))
      .toBe('https://wa.me/5511933334444?text=Olá, José! Segue o extrato da semana de 01/11 a 07/11.')
    expect(r.queryByLabelText(/Texto/)).not.toBeInTheDocument()
    // no computador (sem compartilhar arquivos) não aparece o botão de compartilhar
    expect(r.queryByRole('button', { name: 'Compartilhar imagem' })).not.toBeInTheDocument()
  })

  it('no celular compartilha o arquivo PNG', async () => {
    const share = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'canShare', { value: () => true, configurable: true })
    Object.defineProperty(navigator, 'share', { value: share, configurable: true })
    render(<MemoryRouter><EnvioExtratos pessoas={[bispo]} comissoes={comissoes} de="2026-11-01" ate="2026-11-07" aoFechar={() => {}} /></MemoryRouter>)
    const botao = await screen.findByRole('button', { name: 'Compartilhar imagem' })
    botao.click()
    await vi.waitFor(() => expect(share).toHaveBeenCalled())
    const arg = share.mock.calls[0][0] as { files: File[] }
    expect(arg.files[0].name).toBe('extrato-jose-bispo-2026-11-07.png')
    expect(arg.files[0].type).toBe('image/png')
  })

  it('diarista continua com o texto e não carrega o ponto', async () => {
    const angelica = linhaExtrato({ prestador_id: 'a', nome: 'Angélica', diarias: 1, valor_diarias: 150, total: 150 })
    s.carregarWhatsApps.mockResolvedValue({ a: '5511911112222' })
    render(<MemoryRouter><EnvioExtratos pessoas={[angelica]} de="2026-11-29" ate="2026-12-05" aoFechar={() => {}} /></MemoryRouter>)
    expect(await screen.findByLabelText(/Texto/)).toBeInTheDocument()
    expect(screen.queryByRole('img')).not.toBeInTheDocument()
    expect(p.carregarSemanaPonto).not.toHaveBeenCalled()
  })
})
