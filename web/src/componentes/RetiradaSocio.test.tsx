import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as retirada from '../dados/retirada'
import type { RetiradaResumo, RetiradaSaldo } from '../lib/retirada'
import RetiradaSocio from './RetiradaSocio'

vi.mock('../dados/retirada')
const MES = '2026-12-01'
const resumo: RetiradaResumo = {
  mes: MES, fechado: false, retirada_padrao: 750, pro_labore_padrao: 300, resultado: 2000, sugerida: 750,
  socios: [{ socio_id: 's1', nome: 'Ana', cpf: null, ativo: true, pro_labore_padrao: 300, retirada_padrao: 750, sugerida: 750,
    confirmada: { valor: 800, pro_labore: 270, distribuicao: 530, sugerida: 750, confirmado_em: '2026-12-10T12:00:00Z' } }],
  socios_pendentes: 0,
  confirmada: { valor: 800, pro_labore: 270, distribuicao: 530, sugerida: 750, confirmado_em: '2026-12-10T12:00:00Z' },
  capital_pet: 1200, capital_acumulado: 1200, meses_confirmados: 1, vans: [],
}
const saldo: RetiradaSaldo = {
  mes: MES, mes_terminou: false,
  socios: [{
    socio_id: 's1', nome: 'Ana', ativo: true, retirada_padrao: 750, sugerida: 750, saldo_anterior: -70, direito: 750,
    retirado: 800, pro_labore: 270, distribuicao: 530, pode_retirar: -120,
    lancamentos: [
      { id: 'l1', data: '2026-12-05', tipo: 'pro_labore', valor: 270, observacao: null },
      { id: 'l2', data: '2026-12-10', tipo: 'distribuicao', valor: 530, observacao: 'Pix' },
    ],
    no_extrato: [{ id: 'e1', data: '2026-12-12', valor: 100, nome: 'ANA', tipo: 'distribuicao' }],
  }],
}

describe('RetiradaSocio: várias retiradas no mês com saldo (Tata 20/12)', () => {
  beforeEach(() => {
    vi.mocked(retirada.carregarRetirada).mockResolvedValue(resumo)
    vi.mocked(retirada.carregarSaldoRetirada).mockResolvedValue(saldo)
    vi.mocked(retirada.lancarRetirada).mockResolvedValue()
    vi.mocked(retirada.apagarRetirada).mockResolvedValue()
    vi.mocked(retirada.lancarRetiradaExtrato).mockResolvedValue()
  })

  it('no extrato, falta lançar: um toque lança com o tipo escolhido', async () => {
    const u = userEvent.setup()
    render(<RetiradaSocio mes={MES} />)
    const lista = within(await screen.findByRole('list', { name: 'No extrato, falta lançar: Ana' }))
    await u.selectOptions(lista.getByLabelText('Tipo da retirada de 12/12'), 'pro_labore')
    await u.click(lista.getByRole('button', { name: 'Lançar' }))
    expect(retirada.lancarRetiradaExtrato).toHaveBeenCalledWith('e1', 's1', 'pro_labore')
  })

  it('mostra saldo anterior, direito, retirado, o que passou e as retiradas lançadas', async () => {
    render(<RetiradaSocio mes={MES} />)
    const ana = await screen.findByRole('listitem', { name: 'Ana' })
    expect(within(ana).getByText('Direito do mês (retirada padrão)')).toBeInTheDocument()
    expect(within(ana).getByText('Passou (desconta do mês seguinte)').nextSibling).toHaveTextContent('R$ 120,00')
    const t = within(within(ana).getByRole('table', { name: 'Retiradas de Ana' }))
    expect(t.getAllByRole('row')[0]).toHaveTextContent(/05\/12.*Pró-labore.*R\$\s270,00/)
    expect(t.getAllByRole('row')[1]).toHaveTextContent(/Distribuição de lucros · Pix/)
  })

  it('+ Retirada lança com data, tipo, valor e observação', async () => {
    const u = userEvent.setup()
    render(<RetiradaSocio mes={MES} />)
    const ana = await screen.findByRole('listitem', { name: 'Ana' })
    await u.click(within(ana).getByRole('button', { name: '+ Retirada' }))
    const f = within(screen.getByRole('form', { name: 'Nova retirada de Ana' }))
    await u.clear(f.getByLabelText('Data'))
    await u.type(f.getByLabelText('Data'), '2026-12-15')
    await u.selectOptions(f.getByLabelText('Tipo'), 'pro_labore')
    await u.type(f.getByLabelText('Valor'), '270')
    await u.click(f.getByRole('button', { name: 'Salvar' }))
    expect(retirada.lancarRetirada).toHaveBeenCalledWith('s1', '2026-12-15', 'pro_labore', 270, '')
  })

  it('apagar pede confirmação', async () => {
    const u = userEvent.setup()
    render(<RetiradaSocio mes={MES} />)
    const ana = await screen.findByRole('listitem', { name: 'Ana' })
    const linha = within(ana).getAllByRole('row')[0]
    await u.click(within(linha).getByRole('button', { name: 'Apagar' }))
    expect(retirada.apagarRetirada).not.toHaveBeenCalled()
    await u.click(within(linha).getAllByRole('button', { name: 'Apagar' })[0])
    expect(retirada.apagarRetirada).toHaveBeenCalledWith('l1')
  })
})
