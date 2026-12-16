import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as dadosPlan from '../dados/planejamento'
import * as dadosPrecos from '../dados/precos'
import * as dados from '../dados/valores'
import type { ItemDia } from '../lib/planejamento'
import type { ValorItem } from '../lib/valores'
import ValoresAtendimento, { EtiquetasValor, type AtendimentoValores } from './ValoresAtendimento'

vi.mock('../dados/valores')
vi.mock('../dados/planejamento')
vi.mock('../dados/precos')
const pr = vi.mocked(dadosPrecos)
const d = vi.mocked(dados)
const p = vi.mocked(dadosPlan)

const item = (id: string, pet: string, servico: string, extra: Partial<ItemDia> = {}): ItemDia => ({
  id, origem: 'agendado', pet: { id: `p-${pet}`, nome: pet, porte: 'P' }, servico: { id: `s-${servico}`, nome: servico }, feito: true, ...extra,
})
const valor = (id: string, v: number | null, extra: Partial<ValorItem> = {}): ValorItem => ({
  atendimento_id: 'a', atendimento_item_id: id, valor: v, gravado: true, ajustado: false, motivo: null, valor_original: v, ...extra,
})
const at = (extra: Partial<AtendimentoValores> = {}): AtendimentoValores => ({
  id: 'a', situacao: 'finalizado', cliente: { id: 'c' },
  itens: [item('i1', 'Thor', 'Banho'), item('i2', 'Thor', 'Hidratação'), item('i3', 'Lulu', 'Banho')],
  ...extra,
})

beforeEach(() => {
  vi.resetAllMocks()
  d.ajustarValor.mockResolvedValue()
  d.corrigirServicos.mockResolvedValue()
})

describe('ValoresAtendimento', () => {
  it('antes de finalizar mostra o previsto, sem ajuste nem correção', () => {
    render(<ValoresAtendimento a={at({ situacao: 'agendado' })} onMudou={() => {}}
      valores={[valor('i1', 50, { gravado: false }), valor('i3', 40, { gravado: false })]} />)
    expect(screen.getByText('Previsto: R$ 90,00')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Ajustar valor' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Corrigir serviços' })).not.toBeInTheDocument()
  })

  it('ajustar valor pede motivo, chama ajustar_valor_item e recarrega', async () => {
    const u = userEvent.setup()
    const onMudou = vi.fn()
    render(<ValoresAtendimento a={at()} valores={[valor('i1', 50), valor('i3', 40)]} onMudou={onMudou} />)
    expect(screen.getByText('Total: R$ 90,00')).toBeInTheDocument()
    await u.click(screen.getAllByRole('button', { name: 'Ajustar valor' })[0])
    const campo = screen.getByLabelText('Novo valor')
    await u.clear(campo)
    await u.type(campo, '45')
    const salvar = screen.getByRole('button', { name: 'Salvar valor' })
    expect(salvar).toBeDisabled()
    expect(screen.getByText('Diga o motivo para salvar.')).toBeInTheDocument()
    await u.type(screen.getByLabelText('Motivo do ajuste'), 'desconto de fim de ano')
    await u.click(salvar)
    expect(d.ajustarValor).toHaveBeenCalledWith('i1', 45, 'desconto de fim de ano')
    expect(pr.salvarPrecoProprio).toHaveBeenCalledWith('c', 'p-Thor', 's-Banho', 45)
    expect(onMudou).toHaveBeenCalled()
  })

  it('mesmo valor com a caixa marcada: grava só para as próximas vezes, sem motivo (16/12)', async () => {
    const u = userEvent.setup()
    render(<ValoresAtendimento a={at()} valores={[valor('i1', 95)]} onMudou={() => {}} />)
    await u.click(screen.getByRole('button', { name: 'Ajustar valor' }))
    await u.click(screen.getByRole('button', { name: 'Salvar valor' }))
    expect(d.ajustarValor).not.toHaveBeenCalled()
    expect(pr.salvarPrecoProprio).toHaveBeenCalledWith('c', 'p-Thor', 's-Banho', 95)
  })

  it('"Para todos os pets deste cliente" grava o preço sem pet (16/12)', async () => {
    const u = userEvent.setup()
    render(<ValoresAtendimento a={at()} valores={[valor('i1', 95)]} onMudou={() => {}} />)
    await u.click(screen.getByRole('button', { name: 'Ajustar valor' }))
    await u.click(screen.getByRole('checkbox', { name: 'Para todos os pets deste cliente' }))
    await u.click(screen.getByRole('button', { name: 'Salvar valor' }))
    expect(pr.salvarPrecoProprio).toHaveBeenCalledWith('c', null, 's-Banho', 95)
  })

  it('ajuste só deste dia: desmarcar "Usar este valor nas próximas vezes" não grava o preço (16/12)', async () => {
    const u = userEvent.setup()
    render(<ValoresAtendimento a={at()} valores={[valor('i1', 50)]} onMudou={() => {}} />)
    await u.click(screen.getByRole('button', { name: 'Ajustar valor' }))
    await u.type(screen.getByLabelText('Motivo do ajuste'), 'cortesia')
    await u.click(screen.getByRole('checkbox', { name: 'Usar este valor nas próximas vezes' }))
    await u.click(screen.getByRole('button', { name: 'Salvar valor' }))
    expect(d.ajustarValor).toHaveBeenCalled()
    expect(pr.salvarPrecoProprio).not.toHaveBeenCalled()
  })

  it('valor ajustado aparece com a etiqueta "ajustado", o motivo e o valor de antes', () => {
    render(<ValoresAtendimento a={at()} onMudou={() => {}}
      valores={[valor('i1', 45, { ajustado: true, motivo: 'desconto', valor_original: 50 }), valor('i3', 40)]} />)
    expect(screen.getByText('ajustado')).toBeInTheDocument()
    expect(screen.getByText('Ajustado (era R$ 50,00): desconto')).toBeInTheDocument()
  })

  it('etiquetas do card: valor, "ajustado" e quantos sem preço', () => {
    render(<EtiquetasValor valores={[valor('i1', 45, { ajustado: true }), valor('i2', null)]} />)
    expect(screen.getByText('ajustado')).toBeInTheDocument()
    expect(screen.getByText('R$ 45,00')).toBeInTheDocument()
    expect(screen.getByText('1 sem preço')).toBeInTheDocument()
  })

  it('serviço sem preço: "Preencher valor" com motivo sugerido', async () => {
    const u = userEvent.setup()
    render(<ValoresAtendimento a={at()} valores={[valor('i1', 50), valor('i2', null)]} onMudou={() => {}} />)
    expect(screen.getByText('(+ 1 sem preço)')).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'Preencher valor' }))
    expect(screen.getByLabelText('Motivo do ajuste')).toHaveValue('Sem preço cadastrado')
    await u.type(screen.getByLabelText('Valor do serviço'), '30')
    await u.click(screen.getByRole('button', { name: 'Salvar valor' }))
    expect(d.ajustarValor).toHaveBeenCalledWith('i2', 30, 'Sem preço cadastrado')
  })

  it('erro do banco aparece em português e não fecha o ajuste', async () => {
    const u = userEvent.setup()
    d.ajustarValor.mockRejectedValue(new Error('Este serviço ainda não tem valor gravado (atendimento não finalizado)'))
    render(<ValoresAtendimento a={at()} valores={[valor('i1', 50)]} onMudou={() => {}} />)
    await u.click(screen.getByRole('button', { name: 'Ajustar valor' }))
    await u.type(screen.getByLabelText('Motivo do ajuste'), 'x')
    await u.click(screen.getByRole('button', { name: 'Salvar valor' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('ainda não tem valor gravado')
    expect(screen.getByRole('button', { name: 'Salvar valor' })).toBeInTheDocument()
  })

  it('corrigir serviços: desmarca, marca G, inclui a mais, exige motivo e chama a correção', async () => {
    const u = userEvent.setup()
    p.listarPetsCliente.mockResolvedValue([{ id: 'p-Thor', nome: 'Thor', porte: 'P' }, { id: 'p-Lulu', nome: 'Lulu', porte: 'P' }])
    p.listarServicosAtivos.mockResolvedValue([{ id: 's-Banho', nome: 'Banho' }, { id: 's-Trimming', nome: 'Trimming' }])
    const onMudou = vi.fn()
    render(<ValoresAtendimento a={at({ itens: [item('i1', 'Thor', 'Banho'), item('i2', 'Thor', 'Hidratação', { feito: false }), item('i3', 'Lulu', 'Banho')] })}
      valores={[valor('i1', 50), valor('i3', 40)]} onMudou={onMudou} />)
    await u.click(screen.getByRole('button', { name: 'Corrigir serviços' }))
    expect(screen.getByRole('checkbox', { name: 'Thor · Hidratação' })).not.toBeChecked()
    await u.click(screen.getByRole('checkbox', { name: 'Lulu · Banho' }))
    // Lulu não foi atendida: não aparece o G dela
    expect(screen.queryByRole('checkbox', { name: 'Lulu é G (muito grande)' })).not.toBeInTheDocument()
    await u.click(screen.getByRole('checkbox', { name: 'Thor é G (muito grande)' }))
    await u.click(screen.getByRole('button', { name: '+ Serviço feito a mais' }))
    await u.click(await screen.findByRole('combobox', { name: 'Pet' }))
    await u.click(await screen.findByRole('option', { name: /Thor/ }))
    await u.click(screen.getByRole('combobox', { name: 'Serviço feito a mais' }))
    await u.click(await screen.findByRole('option', { name: /Trimming/ }))
    await u.click(screen.getByRole('button', { name: 'Incluir serviço' }))
    expect(screen.getByText('+ Thor · Trimming')).toBeInTheDocument()
    const salvar = screen.getByRole('button', { name: 'Salvar correção' })
    expect(salvar).toBeDisabled()
    await u.type(screen.getByLabelText('Motivo da correção'), 'equipe esqueceu de marcar o trimming')
    await u.click(salvar)
    expect(d.corrigirServicos).toHaveBeenCalledWith('a', ['i1'], [{ pet_id: 'p-Thor', servico_id: 's-Trimming' }], ['p-Thor'],
      'equipe esqueceu de marcar o trimming')
    expect(onMudou).toHaveBeenCalled()
  })

  it('cancelado não mostra valores', () => {
    const { container } = render(<ValoresAtendimento a={at({ situacao: 'cancelado' })} valores={[valor('i1', 50)]} onMudou={() => {}} />)
    expect(container).toBeEmptyDOMElement()
  })
})
