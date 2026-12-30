import { formatarReais } from '../lib/formatos'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as dados from '../dados/semana'
import { motivoNaoPagar, segundaDe, somarLinha, totalSemana, type LinhaSemana, type ResumoSemana } from '../lib/semana'
import PagamentoSemanal from './PagamentoSemanal'

vi.mock('../dados/semana')
vi.mock('../dados/pontoAdmin')
vi.mock('../lib/extratoImagem', async (orig) => ({ ...(await orig<object>()), gerarPngExtrato: vi.fn(() => new Promise(() => {})) }))
const d = vi.mocked(dados)

function linha(p: Partial<LinhaSemana>): LinhaSemana {
  return {
    prestador_id: 'x', nome: 'X', funcao: 'banhista', forma_pagamento: 'diaria', diarias: 0, valor_diarias: 0,
    minutos: 0, valor_horas: 0, comissoes: 0, vales: 0, base: 0, extra: 0, motivo_extra: null, ajuste: 0,
    motivo_ajuste: null, ajuste_auto: 0, ajuste_semanas: [], total: 0, pago_em: null, congelado: false, sem_valor: false,
    ponto_pendente: false, van_avisou_diferenca: false, trabalhando_hoje: false, dias: [], ...p,
  }
}

const angelica = linha({
  prestador_id: 'a', nome: 'Angélica', diarias: 3, valor_diarias: 450, comissoes: 40, vales: 50, base: 440,
  extra: 20, motivo_extra: 'ficou até mais tarde', ajuste_auto: 10, ajuste_semanas: [{ semana: '2026-11-23', valor: 10 }],
  total: 470, van_avisou_diferenca: true,
  dias: [
    { data: '2026-11-30', diaria: 150, minutos: 0, valor_horas: 0, ponto_pendente: false, comissoes: 40, vales: 0, sem_valor: false, van_avisou_diferenca: true },
    { data: '2026-12-01', diaria: 150, minutos: 0, valor_horas: 0, ponto_pendente: false, comissoes: 0, vales: 50, sem_valor: false, van_avisou_diferenca: false },
    { data: '2026-12-02', diaria: 150, minutos: 0, valor_horas: 0, ponto_pendente: false, comissoes: 0, vales: 0, sem_valor: false, van_avisou_diferenca: false },
  ],
})
const jose = linha({
  prestador_id: 'j', nome: 'José Bispo', funcao: 'tosador', forma_pagamento: 'hora', minutos: 480, valor_horas: 155.04,
  base: 155.04, total: 155.04, ponto_pendente: true,
  dias: [
    { data: '2026-11-30', diaria: 0, minutos: 480, valor_horas: 155.04, ponto_pendente: false, comissoes: 0, vales: 0, sem_valor: false, van_avisou_diferenca: false },
    { data: '2026-12-01', diaria: 0, minutos: 0, valor_horas: 0, ponto_pendente: true, comissoes: 0, vales: 0, sem_valor: false, van_avisou_diferenca: false },
  ],
})
const leonardo = linha({
  prestador_id: 'l', nome: 'Leonardo', funcao: 'motorista', diarias: 1, valor_diarias: 140, base: 140, total: 140,
  congelado: true, pago_em: '2026-12-03T13:20:00Z',
  dias: [{ data: '2026-11-30', diaria: 140, minutos: 0, valor_horas: 0, ponto_pendente: false, comissoes: 0, vales: 0, sem_valor: false, van_avisou_diferenca: false }],
})

const resumo = (pessoas: LinhaSemana[]): ResumoSemana => ({
  semana: '2026-11-30', de: '2026-11-29', ate: '2026-12-05', comissoes_pendentes: 2, pessoas,
})

const pendente: dados.ComissaoSemana = {
  id: 'c1', valor: 25, pendente: true, definida_pelo_carlos: false, prestador_id: null, data: '2026-12-02',
  cliente: 'Ana Souza', van: 'Van 2', pet: 'Thor', tipo: 'Tosa da raça', g: false,
}
const daAngelica: dados.ComissaoSemana = {
  id: 'c2', valor: 40, pendente: false, definida_pelo_carlos: false, prestador_id: 'a', data: '2026-11-30',
  cliente: 'Bia Lima', van: 'Van 1', pet: 'Mel', tipo: 'Hidratação', g: false,
}
const banhoTosa: dados.PessoaBanhoTosa[] = [
  { id: 'a', nome: 'Angélica', funcao: 'banhista', ativo: true },
  { id: 'j', nome: 'José Bispo', funcao: 'tosador', ativo: true },
  { id: 'z', nome: 'Zélia', funcao: 'banhista', ativo: false },
]
function dadosSemana(pessoas: LinhaSemana[], comissoes = [pendente, daAngelica]): dados.DadosSemana {
  return {
    resumo: resumo(pessoas), pagoPor: { l: 'Carlos' }, comissoes, banhoTosa,
    ativos: [{ id: 'a', nome: 'Angélica' }, { id: 'j', nome: 'José Bispo' }, { id: 'l', nome: 'Leonardo' }, { id: 'm', nome: 'Márcia' }],
    vales: [{ id: 'v1', prestador_id: 'a', data: '2026-12-01', valor: 50, origem: 'caixa', obs: null }],
  }
}

function abrir() {
  return render(<MemoryRouter><PagamentoSemanal /></MemoryRouter>)
}

// quinta, 03/12/2026, meio-dia em Brasília: semana de domingo 29/11 a sábado 05/12 (segunda 30/11)
beforeEach(() => {
  vi.resetAllMocks()
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'], now: new Date('2026-12-03T15:00:00Z') })
  d.carregarSemana.mockResolvedValue(dadosSemana([angelica, jose, leonardo]))
  d.marcarPago.mockResolvedValue()
  d.adicionarExtra.mockResolvedValue()
  d.removerExtra.mockResolvedValue()
  d.desmarcarPago.mockResolvedValue()
  d.definirComissao.mockResolvedValue()
  d.lancarVale.mockResolvedValue()
  d.listarVansAtivas.mockResolvedValue([{ id: 'v1', nome: 'Van 1' }, { id: 'v2', nome: 'Van 2' }])
  d.apagarVale.mockResolvedValue()
  d.adiarVale.mockResolvedValue()
  d.marcarTodosPagos.mockResolvedValue({ pagos: 1, pulados: [{ nome: 'José Bispo', motivo: 'tem dia de ponto pendente: corrija o ponto antes de pagar' }] })
})
afterEach(() => { vi.useRealTimers() })

describe('contas do pagamento semanal (T59)', () => {
  it('segunda da semana: domingo conta na seguinte', () => {
    expect(segundaDe('2026-12-03')).toBe('2026-11-30')
    expect(segundaDe('2026-11-30')).toBe('2026-11-30')
    expect(segundaDe('2026-12-05')).toBe('2026-11-30')
    expect(segundaDe('2026-11-29')).toBe('2026-11-30')
    expect(segundaDe('2026-12-06')).toBe('2026-12-07')
  })

  it('a soma das partes bate com o total do banco', () => {
    for (const l of [angelica, jose, leonardo]) expect(somarLinha(l)).toBe(l.total)
    expect(totalSemana([angelica, jose, leonardo])).toBe(765.04)
  })

  it('mesmos motivos de não pagar do banco', () => {
    expect(motivoNaoPagar(angelica)).toBeNull()
    expect(motivoNaoPagar(jose)).toMatch(/ponto pendente/)
    expect(motivoNaoPagar(linha({ total: -10, dias: angelica.dias }))).toBeNull() // R58: paga R$ 0 e leva o negativo
    expect(motivoNaoPagar(linha({ total: -10, ajuste_semanas: [{ semana: '2026-11-23', valor: -10, saldo: -10 }] })))
      .toBe('sem dias nesta semana: o saldo negativo continua para a próxima')
    expect(motivoNaoPagar(linha({ sem_valor: true }))).toMatch(/valor/)
    expect(motivoNaoPagar(linha({ trabalhando_hoje: true }))).toMatch(/trabalhando/)
    expect(motivoNaoPagar(linha({}))).toBe('nada a pagar nesta semana')
    expect(motivoNaoPagar(leonardo)).toBeNull()
  })
})

describe('tela Pagamento semanal (T59)', () => {
  it('pede a semana em andamento e mostra os totais do resumo_semana', async () => {
    abrir()
    expect(await screen.findByLabelText('Total da semana')).toHaveTextContent('R$ 765,04')
    expect(d.carregarSemana).toHaveBeenCalledWith('2026-11-30')
    expect(screen.getByText(/dom 29\/11 a sáb 05\/12/)).toBeInTheDocument()
    const a = within(screen.getByRole('listitem', { name: 'Angélica' }))
    expect(a.getByLabelText('Total de Angélica')).toHaveTextContent('R$ 470,00')
    expect(a.getByText('3 diárias R$ 450,00 · comissões R$ 40,00 · extra R$ 20,00 · vales − R$ 50,00')).toBeInTheDocument()
    expect(a.getByText('Extra R$ 20,00 · ficou até mais tarde')).toBeInTheDocument()
    expect(a.getByText('Correção da semana paga de 22/11: + R$ 10,00')).toBeInTheDocument()
    expect(a.getByText('Van avisou diferença na escala')).toBeInTheDocument()
  })

  it('reserva de férias usada: soma no que a pessoa recebe, fora do total da semana', async () => {
    d.carregarSemana.mockResolvedValue(dadosSemana([
      { ...angelica, reservas: [{ data: '2026-12-02', valor: 500 }] },
      linha({ prestador_id: 'm', nome: 'Márcia', so_reserva: true, reservas: [{ data: '2026-12-01', valor: 100 }] }),
    ]))
    abrir()
    expect(await screen.findByLabelText('Reserva de férias de Angélica')).toHaveTextContent('+ Reserva de férias R$ 500,00 (02/12) = R$ 970,00 a receber')
    expect(screen.getByLabelText('Total da semana')).toHaveTextContent('R$ 470,00')
    expect(screen.getByText('Fora deste total: R$ 600,00 de reserva de férias')).toBeInTheDocument()
    // de férias a semana toda: aparece, sem "Pago" e sem contar como "a pagar"
    expect(screen.getByText('1 a pagar · 0 pagos')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Marcar Márcia como pago' })).toBeNull()
  })

  it('G numa linha própria na semana em que foi feito', async () => {
    d.carregarSemana.mockResolvedValue(dadosSemana([linha({
      prestador_id: 'a', nome: 'Angélica', comissoes: 5, comissoes_g: 20, g: { mes: '2026-12-01', quantidade: 2, valor: 20 },
      total: 25, base: 25,
    })], [{ ...daAngelica, tipo: 'G', g: true }]))
    abrir()
    const a = within(await screen.findByRole('listitem', { name: 'Angélica' }))
    expect(a.getByText('comissões R$ 5,00 · G: 2 × R$ 10,00 = R$ 20,00')).toBeInTheDocument()
  })

  it('detalhe dia a dia', async () => {
    const u = userEvent.setup()
    abrir()
    const a = within(await screen.findByRole('listitem', { name: 'Angélica' }))
    await u.click(a.getByRole('button', { name: 'Dia a dia' }))
    const dias = within(a.getByRole('list', { name: 'Dias de Angélica' }))
    expect(dias.getByText(/diária R\$ 150,00 · comissões R\$ 40,00 · van avisou diferença/)).toBeInTheDocument()
    expect(dias.getByText(/vale − R\$ 50,00/)).toBeInTheDocument()
  })

  it('diária de dia escalado que ainda não chegou aparece como prevista', async () => {
    const u = userEvent.setup()
    const sabado = { data: '2026-12-05', diaria: 150, minutos: 0, valor_horas: 0, ponto_pendente: false, comissoes: 0, vales: 0, sem_valor: false, van_avisou_diferenca: false }
    d.carregarSemana.mockResolvedValue(dadosSemana([{ ...angelica, diarias: 4, valor_diarias: 600, total: 620, dias: [...angelica.dias, sabado] }]))
    abrir()
    const a = within(await screen.findByRole('listitem', { name: 'Angélica' }))
    expect(a.getByText('1 diária prevista (05/12): ainda não trabalhou')).toBeInTheDocument()
    await u.click(a.getByRole('button', { name: 'Dia a dia' }))
    const dias = within(a.getByRole('list', { name: 'Dias de Angélica' }))
    expect(dias.getByText(/diária R\$ 150,00 \(prevista\)/)).toBeInTheDocument()
    expect(dias.getAllByText(/\(prevista\)/)).toHaveLength(1)
  })

  it('ponto pendente: não paga e leva para a tela do ponto da semana', async () => {
    abrir()
    const j = within(await screen.findByRole('listitem', { name: 'José Bispo' }))
    expect(j.getByRole('button', { name: 'Marcar José Bispo como pago' })).toBeDisabled()
    expect(j.getByText(/Ainda não dá para pagar: tem dia de ponto pendente/)).toBeInTheDocument()
    expect(j.getByRole('link', { name: 'Ponto pendente: corrigir' })).toHaveAttribute('href', '/admin/prestadores/ponto?dia=2026-11-29')
  })

  it('tique Pago manda o total mostrado; pago trava a linha', async () => {
    const u = userEvent.setup()
    abrir()
    const a = within(await screen.findByRole('listitem', { name: 'Angélica' }))
    await u.click(a.getByRole('button', { name: 'Marcar Angélica como pago' }))
    expect(d.marcarPago).toHaveBeenCalledWith('a', '2026-11-30', 470)
    await waitFor(() => expect(d.carregarSemana).toHaveBeenCalledTimes(2))

    const l = within(screen.getByRole('listitem', { name: 'Leonardo' }))
    expect(l.getByText(/✓ Pago em 03\/12 às 10:20 por Carlos/)).toBeInTheDocument()
    expect(l.queryByRole('button', { name: /como pago/ })).not.toBeInTheDocument()
    expect(l.queryByRole('button', { name: '+ Extra' })).not.toBeInTheDocument()
  })

  it('valor mudou: mostra o recado do banco', async () => {
    d.marcarPago.mockRejectedValueOnce(new Error('O valor mudou (agora R$ 480,00): confira antes de marcar como pago'))
    const u = userEvent.setup()
    abrir()
    const a = within(await screen.findByRole('listitem', { name: 'Angélica' }))
    await u.click(a.getByRole('button', { name: 'Marcar Angélica como pago' }))
    expect(await a.findByRole('alert')).toHaveTextContent('O valor mudou')
  })

  it('extra com motivo opcional', async () => {
    const u = userEvent.setup()
    abrir()
    const j = within(await screen.findByRole('listitem', { name: 'José Bispo' }))
    await u.click(j.getByRole('button', { name: '+ Extra' }))
    const f = within(j.getByRole('group', { name: 'Extra de José Bispo' }))
    await u.type(f.getByLabelText('Valor do extra'), '30')
    await u.type(f.getByLabelText('Motivo (opcional)'), 'feriado')
    await u.click(f.getByRole('button', { name: 'Salvar extra' }))
    expect(f.getByRole('alert')).toHaveTextContent('Escolha a van do extra.')
    await u.click(f.getByRole('combobox', { name: 'Van' }))
    await u.click(await f.findByRole('option', { name: 'Van 2' }))
    await u.click(f.getByRole('button', { name: 'Salvar extra' }))
    expect(d.adicionarExtra).toHaveBeenCalledWith('j', '2026-11-30', 30, 'feriado', 'v2')
  })

  it('vários extras na mesma pessoa: cada um numa linha, com Tirar; + Extra soma mais um na van da semana', async () => {
    const u = userEvent.setup()
    d.carregarSemana.mockResolvedValue(dadosSemana([linha({
      ...angelica, extra: 170, motivo_extra: 'Diária de 30/11; Frete', total: 620, van_extra: 'v1',
      extras: [{ id: 'e1', valor: 150, motivo: 'Diária de 30/11' }, { id: 'e2', valor: 20, motivo: 'Frete' }],
    }), jose, leonardo]))
    abrir()
    const a = within(await screen.findByRole('listitem', { name: 'Angélica' }))
    const lista = within(a.getByRole('list', { name: 'Extras de Angélica' }))
    expect(lista.getByText('Extra R$ 150,00 · Diária de 30/11')).toBeInTheDocument()
    expect(lista.getByText('Extra R$ 20,00 · Frete')).toBeInTheDocument()
    await u.click(lista.getByRole('button', { name: 'Tirar extra Frete de Angélica' }))
    expect(d.removerExtra).toHaveBeenCalledWith('e2')
    await u.click(a.getByRole('button', { name: '+ Extra' }))
    const f = within(a.getByRole('group', { name: 'Extra de Angélica' }))
    await u.type(f.getByLabelText('Valor do extra'), '15')
    await u.type(f.getByLabelText('Motivo (opcional)'), 'Lanche')
    await u.click(f.getByRole('button', { name: 'Salvar extra' }))
    expect(d.adicionarExtra).toHaveBeenCalledWith('a', '2026-11-30', 15, 'Lanche', 'v1')
  })

  it('desmarcar pago sem motivo usa texto padrão', async () => {
    const u = userEvent.setup()
    abrir()
    const l = within(await screen.findByRole('listitem', { name: 'Leonardo' }))
    await u.click(l.getByRole('button', { name: 'Desmarcar' }))
    const f = within(l.getByRole('group', { name: 'Desmarcar pago de Leonardo' }))
    await u.click(f.getByRole('button', { name: 'Desmarcar pago' }))
    expect(d.desmarcarPago).toHaveBeenCalledWith('l', '2026-11-30', 'Desmarcado pelo administrador')
  })

  it('marcar todos: confirma e mostra quem ficou de fora e por quê', async () => {
    const u = userEvent.setup()
    abrir()
    await u.click(await screen.findByRole('button', { name: 'Marcar todos como pagos' }))
    const c = within(screen.getByRole('group', { name: 'Confirmar pagar todos' }))
    expect(screen.getByRole('group', { name: 'Confirmar pagar todos' })).toHaveTextContent(/Marcar 1 pessoa como paga \(R\$ 470,00\)/)
    await u.click(c.getByRole('button', { name: 'Confirmar' }))
    expect(d.marcarTodosPagos).toHaveBeenCalledWith('2026-11-30')
    const s = await screen.findByRole('status')
    expect(s).toHaveTextContent('1 pessoa marcada como paga.')
    expect(s).toHaveTextContent('José Bispo ficou de fora: tem dia de ponto pendente')
  })

  it('semana anterior; não vai para semana futura', async () => {
    const u = userEvent.setup()
    abrir()
    await screen.findByLabelText('Total da semana')
    expect(screen.getByRole('button', { name: 'Próxima semana' })).toBeDisabled()
    await u.click(screen.getByRole('button', { name: 'Semana anterior' }))
    expect(d.carregarSemana).toHaveBeenLastCalledWith('2026-11-23')
  })

  it('semana em andamento se atualiza sozinha', async () => {
    abrir()
    await screen.findByLabelText('Total da semana')
    expect(d.carregarSemana).toHaveBeenCalledTimes(1)
    await act(async () => { vi.advanceTimersByTime(60_000) })
    expect(d.carregarSemana).toHaveBeenCalledTimes(2)
  })
})

describe('comissões e vales na tela da semana (T60)', () => {
  it('pendente: escolher quem recebe e valor; sai da lista e soma na pessoa', async () => {
    const u = userEvent.setup()
    abrir()
    const sec = within(await screen.findByRole('region', { name: 'Comissões pendentes' }))
    expect(sec.getByText('qua 02/12 · Van 2 · Ana Souza · Thor · Tosa da raça · R$ 25,00')).toBeInTheDocument()
    const f = within(sec.getByRole('group', { name: 'Comissão Tosa da raça de Thor' }))
    await u.click(f.getByRole('button', { name: 'Salvar comissão' }))
    expect(f.getByRole('alert')).toHaveTextContent('Escolha quem recebe.')
    // inativa não aparece na lista
    await u.click(f.getByLabelText('Quem recebe'))
    expect(screen.queryByRole('option', { name: /Zélia/ })).not.toBeInTheDocument()

    const depois = linha({ ...jose, comissoes: 25, base: 180.04, total: 180.04 })
    d.carregarSemana.mockResolvedValue(dadosSemana([angelica, depois, leonardo],
      [{ ...pendente, pendente: false, prestador_id: 'j', definida_pelo_carlos: true }, daAngelica]))
    await u.click(screen.getByRole('option', { name: /José Bispo/ }))
    await u.click(f.getByRole('button', { name: 'Salvar comissão' }))
    expect(d.definirComissao).toHaveBeenCalledWith('c1', 'j', 25)
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Comissões pendentes' })).not.toBeInTheDocument())
    const j = within(screen.getByRole('listitem', { name: 'José Bispo' }))
    expect(j.getByLabelText('Total de José Bispo')).toHaveTextContent('R$ 180,04')
    await u.click(j.getByRole('button', { name: 'Dia a dia' }))
    expect(j.getByRole('list', { name: 'Comissões de José Bispo' })).toHaveTextContent('Tosa da raça · R$ 25,00 (definida pelo Carlos)')
  })

  it('mudar a comissão de um atendimento: valor 0 = sem comissão', async () => {
    const u = userEvent.setup()
    abrir()
    const a = within(await screen.findByRole('listitem', { name: 'Angélica' }))
    await u.click(a.getByRole('button', { name: 'Dia a dia' }))
    await u.click(a.getByRole('button', { name: 'Mudar comissão Hidratação de Mel' }))
    const f = within(a.getByRole('group', { name: 'Comissão Hidratação de Mel' }))
    const campo = f.getByLabelText('Valor (0 = sem comissão)')
    await u.clear(campo)
    await u.type(campo, '0')
    d.carregarSemana.mockResolvedValue(dadosSemana([angelica, jose, leonardo], [pendente, { ...daAngelica, valor: 0, definida_pelo_carlos: true }]))
    await u.click(f.getByRole('button', { name: 'Salvar comissão' }))
    expect(d.definirComissao).toHaveBeenCalledWith('c2', 'a', 0)
    expect(await a.findByText(/Hidratação · sem comissão/)).toBeInTheDocument()
  })

  it('+ Vale do Carlos: dia da semana até hoje, valor e observação', async () => {
    const u = userEvent.setup()
    abrir()
    const j = within(await screen.findByRole('listitem', { name: 'José Bispo' }))
    await u.click(j.getByRole('button', { name: '+ Vale' }))
    const f = within(j.getByRole('group', { name: 'Vale de José Bispo' }))
    expect(f.getByLabelText('Dia')).toHaveValue('2026-12-03')
    await u.click(f.getByRole('button', { name: 'Lançar vale' }))
    expect(f.getByRole('alert')).toHaveTextContent('Diga o valor do vale.')
    await u.type(f.getByLabelText('Valor do vale'), '50')
    await u.type(f.getByLabelText('Observação'), 'adiantamento')
    await u.click(f.getByRole('button', { name: 'Lançar vale' }))
    expect(f.getByRole('alert')).toHaveTextContent('Escolha a van do vale.')
    await u.click(f.getByRole('combobox', { name: 'Van' }))
    await u.click(await f.findByRole('option', { name: 'Van 1' }))
    await u.click(f.getByRole('button', { name: 'Lançar vale' }))
    expect(d.lancarVale).toHaveBeenCalledWith('j', '2026-12-03', 50, 'adiantamento', 'v1', false)
  })

  it('+ Vale já para a próxima semana (Thábata 29/12)', async () => {
    const u = userEvent.setup()
    abrir()
    const j = within(await screen.findByRole('listitem', { name: 'José Bispo' }))
    await u.click(j.getByRole('button', { name: '+ Vale' }))
    const f = within(j.getByRole('group', { name: 'Vale de José Bispo' }))
    await u.type(f.getByLabelText('Valor do vale'), '150')
    await u.click(f.getByRole('combobox', { name: 'Van' }))
    await u.click(await f.findByRole('option', { name: 'Van 1' }))
    await u.click(f.getByRole('checkbox', { name: 'Descontar na próxima semana' }))
    await u.click(f.getByRole('button', { name: 'Lançar vale' }))
    expect(d.lancarVale).toHaveBeenCalledWith('j', '2026-12-03', 150, '', 'v1', true)
  })

  it('passa um vale para a próxima semana e volta', async () => {
    const u = userEvent.setup()
    abrir()
    const a = within(await screen.findByRole('listitem', { name: 'Angélica' }))
    await u.click(a.getByRole('button', { name: 'Dia a dia' }))
    const adiado = dadosSemana([angelica])
    adiado.vales[0].descontar_em = '2026-12-07'
    d.carregarSemana.mockResolvedValue(adiado)
    await u.click(a.getByRole('button', { name: 'Descontar na próxima semana: vale de ter 01/12' }))
    expect(d.adiarVale).toHaveBeenCalledWith('v1', true)
    expect(await a.findByText(/desconta na semana de 07\/12/)).toBeInTheDocument()
    // soma no total da semana, sem mudar o que a pessoa tem a receber no "Pago"
    const pagar = formatarReais(angelica.total), semana = formatarReais(angelica.total + 50)
    expect(screen.getByLabelText('Total da semana')).toHaveTextContent(semana)
    expect(screen.getByText(`Pagamentos ${pagar} + vales R$ 50,00 que descontam na próxima semana`)).toBeInTheDocument()
    expect(a.getByLabelText('Total de Angélica')).toHaveTextContent(pagar)
    expect(a.getByLabelText('Vale da próxima semana de Angélica')).toHaveTextContent(`+ Vale R$ 50,00 (desconta na próxima semana) = ${semana} na semana`)
    await u.click(a.getByRole('button', { name: 'Descontar nesta semana: vale de ter 01/12' }))
    expect(d.adiarVale).toHaveBeenLastCalledWith('v1', false)
  })

  it('vale que veio da semana anterior não soma no total desta', async () => {
    const x = dadosSemana([angelica])
    x.vales[0] = { ...x.vales[0], data: '2026-11-27', descontar_em: '2026-11-30' }
    d.carregarSemana.mockResolvedValue(x)
    abrir()
    expect(await screen.findByLabelText('Total da semana')).toHaveTextContent(formatarReais(angelica.total))
    expect(screen.queryByText(/que descontam na próxima semana/)).toBeNull()
  })

  it('semana paga: não dá para mudar a semana do vale', async () => {
    const u = userEvent.setup()
    d.carregarSemana.mockResolvedValue(dadosSemana([{ ...angelica, congelado: true, pago_em: '2026-12-03T12:00:00Z' }]))
    abrir()
    const a = within(await screen.findByRole('listitem', { name: 'Angélica' }))
    await u.click(a.getByRole('button', { name: 'Dia a dia' }))
    expect(a.getByRole('button', { name: 'Apagar vale de ter 01/12' })).toBeInTheDocument()
    expect(a.queryByRole('button', { name: /Descontar na próxima semana/ })).toBeNull()
  })

  it('vale para quem ainda não está na semana: escolhe na lista, lança e a pessoa aparece (R53)', async () => {
    const u = userEvent.setup()
    abrir()
    await u.click(await screen.findByRole('button', { name: '+ Vale ou extra para outra pessoa' }))
    const s = within(screen.getByRole('region', { name: 'Vale ou extra para outra pessoa' }))
    const busca = s.getByRole('combobox', { name: 'Pessoa' })
    await u.click(busca)
    // só quem não está na semana
    expect(s.getAllByRole('option').map((o) => o.textContent)).toEqual(['Márcia'])
    await u.type(busca, 'marc')
    await u.click(s.getByRole('option', { name: 'Márcia' }))
    await u.click(s.getByRole('button', { name: '+ Vale' }))
    const f = within(s.getByRole('group', { name: 'Vale de Márcia' }))
    await u.type(f.getByLabelText('Valor do vale'), '40')
    await u.click(f.getByRole('combobox', { name: 'Van' }))
    await u.click(await f.findByRole('option', { name: 'Van 1' }))
    const marcia = linha({ prestador_id: 'm', nome: 'Márcia', vales: 40, base: -40, total: -40 })
    d.carregarSemana.mockResolvedValue(dadosSemana([angelica, jose, leonardo, marcia]))
    await u.click(f.getByRole('button', { name: 'Lançar vale' }))
    expect(d.lancarVale).toHaveBeenCalledWith('m', '2026-12-03', 40, '', 'v1', false)
    expect(await screen.findByRole('listitem', { name: 'Márcia' })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Vale ou extra para outra pessoa' })).not.toBeInTheDocument()
  })

  it('extra para quem ainda não está na semana chama adicionar_extra (R53)', async () => {
    const u = userEvent.setup()
    abrir()
    await u.click(await screen.findByRole('button', { name: '+ Vale ou extra para outra pessoa' }))
    const s = within(screen.getByRole('region', { name: 'Vale ou extra para outra pessoa' }))
    await u.click(s.getByRole('combobox', { name: 'Pessoa' }))
    await u.click(s.getByRole('option', { name: 'Márcia' }))
    await u.click(s.getByRole('button', { name: '+ Extra' }))
    const f = within(s.getByRole('group', { name: 'Extra de Márcia' }))
    await u.type(f.getByLabelText('Valor do extra'), '30')
    await u.type(f.getByLabelText('Motivo (opcional)'), 'cobriu folga')
    await u.click(f.getByRole('combobox', { name: 'Van' }))
    await u.click(await f.findByRole('option', { name: 'Van 2' }))
    await u.click(f.getByRole('button', { name: /Salvar/ }))
    expect(d.adicionarExtra).toHaveBeenCalledWith('m', '2026-11-30', 30, 'cobriu folga', 'v2')
  })

  it('apagar vale com motivo opcional', async () => {
    const u = userEvent.setup()
    abrir()
    const a = within(await screen.findByRole('listitem', { name: 'Angélica' }))
    await u.click(a.getByRole('button', { name: 'Dia a dia' }))
    expect(a.getByRole('list', { name: 'Vales de Angélica' })).toHaveTextContent('ter 01/12 · R$ 50,00 · caixa da van')
    await u.click(a.getByRole('button', { name: 'Apagar vale de ter 01/12' }))
    const f = within(a.getByRole('group', { name: 'Apagar vale de ter 01/12' }))
    expect(f.getByText(/Sai também do caixa da van de 01\/12, e o saldo sobe R\$ 50,00/)).toBeInTheDocument()
    await u.type(f.getByLabelText('Motivo para apagar (opcional)'), 'pessoa errada')
    await u.click(f.getByRole('button', { name: 'Apagar vale' }))
    expect(d.apagarVale).toHaveBeenCalledWith('v1', 'pessoa errada')
  })

  it('Extrato de um prestador só, também de quem já foi pago, sem fila (Tata 30/12)', async () => {
    d.carregarWhatsApps.mockResolvedValue({ a: '5511911112222', l: null })
    d.carregarEmailsPrestadores.mockResolvedValue({})
    const u = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    abrir()
    const a = within(await screen.findByRole('listitem', { name: 'Angélica' }))
    await u.click(a.getByRole('button', { name: 'Extrato de Angélica' }))
    const s = within(a.getByRole('region', { name: 'Extrato de Angélica' }))
    await u.click(await s.findByRole('button', { name: 'Só texto' }))
    expect(s.getByRole('link', { name: 'Abrir no WhatsApp' }).getAttribute('href')).toMatch(/^https:\/\/wa\.me\/5511911112222\?/)
    expect(s.queryByRole('button', { name: /próximo/ })).toBeNull()

    // abre um por vez; o Leonardo já foi pago e não tem WhatsApp
    const l = within(screen.getByRole('listitem', { name: 'Leonardo' }))
    await u.click(l.getByRole('button', { name: 'Extrato de Leonardo' }))
    expect(screen.queryByRole('region', { name: 'Extrato de Angélica' })).toBeNull()
    const sl = within(l.getByRole('region', { name: 'Extrato de Leonardo' }))
    expect(await sl.findByRole('link', { name: 'Leonardo' })).toHaveAttribute('href', '/admin/prestadores/l')
    await u.click(sl.getByRole('button', { name: 'Fechar' }))
    expect(l.getByRole('button', { name: 'Extrato de Leonardo' })).toBeInTheDocument()
  })
})
