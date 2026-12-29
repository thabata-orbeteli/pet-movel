import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as dados from '../dados/planejamento'
import * as dadosValores from '../dados/valores'
import { somarDias, type AtendimentoDia, type ClienteDia } from '../lib/planejamento'
import { hojeISO } from '../lib/prestadores'
import * as dadosPrecos from '../dados/precos'
import * as dadosTestes from '../dados/faseTestes'
import Planejamento from './Planejamento'
import { adicionarSuporte, limparSuporte } from '../lib/suporte'

const sugestoes = vi.hoisted(() => ({ opcoes: [] as unknown[] }))
vi.mock('../dados/planejamento')
vi.mock('../dados/clientes', async (o) => ({ ...(await o<object>()), lerObservacaoCliente: async () => null, salvarObservacaoCliente: async () => {} }))
vi.mock('../dados/capacidade', async (o) => ({ ...(await o<object>()), carregarSugestoesEncaixe: async () => ({ opcoes: sugestoes.opcoes, local: { condominioId: null, complexo: null, bairro: null, cep: null }, limite: 10, pesos: new Map() }) }))
vi.mock('../dados/valores')
vi.mock('../dados/precos')
vi.mock('../dados/faseTestes')
// U64: cliente sem outros endereços (a lista de endereço do dia só mostra o do cadastro)
vi.mock('../dados/enderecos', () => ({ listarEnderecosExtras: async () => [], enderecoDoCadastro: async () => null }))
const m = vi.mocked(dados)
const mv = vi.mocked(dadosValores)

const DATA = '2026-12-01'
const swiss = { id: 'swiss', nome: 'Swiss Park', bairro: 'Centro', cidade: 'São Bernardo do Campo' }
const cli = (nome: string, apto: string, c: Partial<ClienteDia> = {}): ClienteDia => ({
  id: `c-${nome}`, nome, torre: 'L', apto, rua: null, numero: null, bairro: null, cidade: null, restricao_horario: null,
  condominio: swiss, ...c,
})
const at = (id: string, van: string, ordem: number, cliente: ClienteDia, extra: Partial<AtendimentoDia> = {}): AtendimentoDia => ({
  id, data: DATA, van_id: van, ordem, situacao: 'agendado', janela_inicio: null, janela_fim: null, origem: 'projetado',
  alterado_manualmente: false, hora_no_local: null, hora_iniciado: null, hora_finalizado: null, hora_entregue: null,
  alerta_motivo: null, alerta_em: null, recado_equipe: null, conflito_conferir: false, frequencia: 'semanal', cliente,
  itens: [{ id: `${id}-i`, origem: 'agendado', pet: { id: `${id}-p`, nome: 'Thor', porte: 'P' }, servico: { id: 's', nome: 'Banho' } }],
  ...extra,
})

function dia(extra: Partial<dados.Dia> = {}): dados.Dia {
  return {
    data: DATA,
    vans: [{ id: 'v1', nome: 'Van 1' }, { id: 'v2', nome: 'Van 2' }, { id: 'v3', nome: 'Van 3' }],
    atendimentos: [
      at('a2', 'v1', 2, cli('Renata', '131')),
      at('a1', 'v1', 1, cli('Priscila', '622'), { janela_inicio: '09:00:00', janela_fim: '10:00:00', alterado_manualmente: true }),
      at('a3', 'v1', 3, cli('Carla', '582')),
      at('b1', 'v2', 1, cli('Márcia', '', { condominio: null, bairro: 'Vila Assunção', cidade: 'Santo André' }), {
        alerta_em: '2026-12-01T12:00:00Z', alerta_motivo: 'Cliente não trouxe o pet', hora_no_local: '2026-12-01T11:50:00Z',
      }),
    ],
    escala: [
      { id: 'e1', van_id: 'v1', prestador_id: 'p1', funcao: 'motorista', confirmado_em: '2026-12-01T10:00:00Z' },
      { id: 'e2', van_id: 'v1', prestador_id: 'p2', funcao: 'tosador', confirmado_em: null },
      { id: 'e3', van_id: 'v2', prestador_id: 'p3', funcao: 'motorista', confirmado_em: null },
      { id: 'e4', van_id: 'v2', prestador_id: 'p4', funcao: 'banhista', confirmado_em: null },
    ],
    prestadores: [
      { id: 'p1', nome: 'Rubens', funcao: 'motorista' }, { id: 'p2', nome: 'Leonardo', funcao: 'tosador' },
      { id: 'p3', nome: 'Edemir', funcao: 'motorista' }, { id: 'p4', nome: 'Angélica', funcao: 'banhista' },
    ],
    disponibilidade: [{ prestador_id: 'p2', vem: false, comentario: 'médico' }],
    feriados: [{ id: 'f', nome: 'Aniversário da cidade', abrangencia: 'municipal', cidade: 'SANTO ANDRE' }],
    pendencias: { pedidos: 3, mensais: 1 },
    minutosAlerta: 10,
    ...extra,
  }
}

beforeEach(() => {
  vi.resetAllMocks()
  sugestoes.opcoes = []
  m.regraDoAtendimento.mockResolvedValue(null)
  m.carregarDia.mockResolvedValue(dia())
  m.projetarAgenda.mockResolvedValue(0)
  m.puxarEscala.mockResolvedValue(0)
  m.assinarDia.mockReturnValue(() => {})
  m.moverAtendimento.mockResolvedValue()
  m.mudarSituacao.mockResolvedValue()
  m.salvarEscala.mockResolvedValue()
  m.listarAvisos.mockResolvedValue([])
  m.gerarAvisosVans.mockResolvedValue(0)
  m.gerarAvisosPareceErro.mockResolvedValue(0)
  m.atualizarContasAPagar.mockResolvedValue(0)
  mv.carregarValores.mockResolvedValue(new Map())
})

/** O alerta só acende no dia de hoje (R39): o relógio (só a data) vai para o meio-dia de DATA em Brasília. */
const noDia = () => vi.useFakeTimers({ toFake: ['Date'], now: new Date(`${DATA}T15:00:00Z`) })
afterEach(() => { vi.useRealTimers() })
const abrir = () => render(<MemoryRouter initialEntries={[`/admin?dia=${DATA}`]}><Planejamento /></MemoryRouter>)

describe('Planejamento', () => {
  it('mostra as 3 vans com os cards em ordem, a escala e o cabeçalho', async () => {
    abrir()
    const van1 = await screen.findByRole('region', { name: 'Van 1' })
    expect(screen.getByRole('region', { name: 'Van 2' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Van 3' })).toHaveTextContent('Nenhum atendimento')
    expect(within(van1).getAllByRole('listitem').map((li) => li.getAttribute('aria-label'))).toEqual([
      'Swiss Park L 622 · Priscila', 'Swiss Park L 131 · Renata', 'Swiss Park L 582 · Carla',
    ])
    expect(van1).toHaveTextContent('3 atendimentos · 1 parada · 3 pets')
    expect(van1).toHaveTextContent('9h–10h')
    expect(van1).toHaveTextContent('alterado')
    expect(van1).not.toHaveTextContent('confirmada pela van')
    expect(within(van1).getByRole('combobox', { name: 'Motorista' })).toHaveValue('Rubens')
    expect(within(van1).getByRole('combobox', { name: 'Profissional' })).toHaveValue('Leonardo')
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Terça, 1 de dezembro')
    expect(screen.queryByText(/do ciclo/)).not.toBeInTheDocument()   // U102: sem letras
    expect(screen.getByRole('link', { name: /Pendências/ })).toHaveAttribute('href', '/admin/encaixar')
    expect(screen.getByRole('link', { name: 'Pendências 3' })).toHaveAttribute('href', '/admin/encaixar')
    expect(m.carregarDia).toHaveBeenCalledWith(DATA)
    expect(m.projetarAgenda).toHaveBeenCalledTimes(1)
    expect(m.assinarDia).toHaveBeenCalledWith(DATA, expect.any(Function))
  })

  it('card em alerta mostra o motivo', async () => {
    noDia()
    abrir()
    const van2 = await screen.findByRole('region', { name: 'Van 2' })
    expect(within(van2).getByRole('alert')).toHaveTextContent('Cliente não trouxe o pet')
  })

  it('suporte sem "Visto" pisca no card; "Visto" para de piscar e o alerta continua (Thábata 19/12, item 9)', async () => {
    limparSuporte()
    noDia()
    abrir()
    const van2 = await screen.findByRole('region', { name: 'Van 2' })
    const card = within(van2).getByRole('alert').closest('li') as HTMLElement
    const id = (card.getAttribute('data-id') ?? '')
    expect(card.className).not.toContain('animate-pulse')
    expect(within(card).queryByRole('button', { name: 'Visto' })).toBeNull()
    act(() => { adicionarSuporte([{ chave: 'alerta-x', texto: 'x', tipo: 'avisar_carlos', atendimentoId: id }]) })
    expect(card.className).toContain('animate-pulse')
    fireEvent.click(within(card).getByRole('button', { name: 'Visto' }))
    expect(card.className).not.toContain('animate-pulse')
    expect(within(card).getByRole('alert')).toHaveTextContent('Cliente não trouxe o pet')
  })

  it('sem setas nem Subir/Descer (19/12): a ordem muda só arrastando', async () => {
    const u = userEvent.setup()
    abrir()
    const card = await screen.findByRole('listitem', { name: 'Swiss Park L 622 · Priscila' })
    await u.click(within(card).getByRole('button', { name: 'Mais' }))
    expect(within(card).queryByRole('button', { name: /Subir|Descer|↑|↓/ })).toBeNull()
    expect(within(card).getByRole('button', { name: 'Arrastar Swiss Park L 622 · Priscila' })).toBeInTheDocument()
  })

  it('busca rápida (17/12): destaca o card achado, apaga os outros e lista os próximos dias do cliente', async () => {
    const u = userEvent.setup()
    m.buscarAgendados.mockResolvedValue([
      { id: 'a2', data: DATA, van: 'Van 1', cliente: 'Renata' },
      { id: 'x', data: '2026-12-08', van: 'Van 3', cliente: 'Renata' },
    ])
    abrir()
    const renata = await screen.findByRole('listitem', { name: 'Swiss Park L 131 · Renata' })
    await u.type(screen.getByRole('searchbox', { name: 'Buscar cliente ou pet na Agenda' }), 'renata')
    expect(renata).toHaveAttribute('data-achado', 'true')
    expect(screen.getByRole('listitem', { name: 'Swiss Park L 622 · Priscila' })).toHaveAttribute('data-achado', 'false')
    const res = screen.getByRole('region', { name: 'Resultado da busca' })
    expect(res).toHaveTextContent('1 achado neste dia')
    await waitFor(() => expect(m.buscarAgendados).toHaveBeenCalledWith('renata', hojeISO()))
    await u.click(await within(res).findByRole('button', { name: /08\/12 · Van 3 · Renata/ }))
    await waitFor(() => expect(m.carregarDia).toHaveBeenCalledWith('2026-12-08'))
  })

  it('busca pelo nome do pet também acha; "Limpar busca" volta ao normal', async () => {
    const u = userEvent.setup()
    m.buscarAgendados.mockResolvedValue([])
    abrir()
    await screen.findByRole('region', { name: 'Van 1' })
    await u.type(screen.getByRole('searchbox', { name: 'Buscar cliente ou pet na Agenda' }), 'thor')
    expect(screen.getByRole('region', { name: 'Resultado da busca' })).toHaveTextContent('4 achados neste dia')
    await u.click(screen.getByRole('button', { name: 'Limpar busca' }))
    expect(screen.queryByRole('region', { name: 'Resultado da busca' })).toBeNull()
    expect(screen.getByRole('listitem', { name: 'Swiss Park L 622 · Priscila' })).not.toHaveAttribute('data-achado')
  })

  it('mostra aviso de feriado municipal e de "não vem"', async () => {
    abrir()
    expect(await screen.findByText('Feriado em SANTO ANDRE: Aniversário da cidade. Tem parada lá (Van 2).')).toBeInTheDocument()
    expect(screen.getByText('Leonardo está na escala da Van 1, mas marcou que não vem (médico).')).toBeInTheDocument()
  })

  it('dia sem trabalho da empresa: só o aviso, sem as colunas das vans; com atendimento marcado, as colunas ficam (Tata 20/12)', async () => {
    const folga = { id: 'fe', nome: 'Recesso', abrangencia: 'empresa' as const, cidade: null }
    m.carregarDia.mockResolvedValue(dia({ feriados: [folga], atendimentos: [] }))
    const { unmount } = abrir()
    expect(await screen.findByText(/Dia sem trabalho \(Recesso\)/)).toBeInTheDocument()
    expect(screen.queryByText(/Sem expediente: Recesso/)).not.toBeInTheDocument() // um recado só (Thábata 23/12)
    expect(screen.queryByRole('region', { name: 'Van 1' })).not.toBeInTheDocument()
    unmount()
    m.carregarDia.mockResolvedValue(dia({ feriados: [folga], escala: [] }))
    abrir()
    expect(await screen.findByText(/4 atendimentos marcados precisam mudar de dia/)).toBeInTheDocument()
    expect(screen.queryByText(/está sem motorista/)).not.toBeInTheDocument() // fechado não precisa de equipe (Thábata 23/12)
    expect(screen.getByRole('region', { name: 'Van 1' })).toBeInTheDocument()
  })

  it('cor do card pela origem, no fundo inteiro: semanal verde, quinzenal azul, mensal sem dia fixo roxo, pendência e avulso amarelo (Tata 20/12)', async () => {
    m.carregarDia.mockResolvedValue(dia({
      atendimentos: [
        at('x1', 'v1', 1, cli('Sem', '1')),
        at('x2', 'v1', 2, cli('Quin', '2'), { frequencia: 'quinzenal' }),
        at('x3', 'v1', 3, cli('Mens', '3'), { frequencia: null, origem: 'encaixe', mensalSemDia: true }),
        at('x4', 'v1', 4, cli('Ped', '4'), { frequencia: null, origem: 'encaixe', doPedido: true }),
        at('x5', 'v1', 5, cli('Avu', '5'), { frequencia: null, origem: 'manual' }),
      ],
    }))
    abrir()
    const c1 = await screen.findByRole('listitem', { name: /Sem$/ })
    expect(c1.className).toContain('bg-card-semanal')
    expect(within(c1).getByText('semanal')).toBeInTheDocument()
    expect(screen.getByRole('listitem', { name: /Quin$/ }).className).toContain('bg-card-quinzenal')
    const c3 = screen.getByRole('listitem', { name: /Mens$/ })
    expect(c3.className).toContain('bg-card-mensal-sem-dia')
    expect(within(c3).getByText('mensal sem dia fixo')).toBeInTheDocument()
    const c4 = screen.getByRole('listitem', { name: /Ped$/ })
    expect(c4.className).toContain('bg-card-pendencia')
    expect(within(c4).getByText('pendência')).toBeInTheDocument()
    const c5 = screen.getByRole('listitem', { name: /Avu$/ })
    expect(c5.className).toContain('bg-card-pendencia')
    expect(within(c5).getByText('avulso')).toBeInTheDocument()
  })

  it('agenda fixa puxada para outro dia fica laranja, com a frequência e de que dia veio (Tata 20/12)', async () => {
    const [y, mo, d] = DATA.split('-').map(Number)
    const depois = new Date(Date.UTC(y, mo - 1, d + 1)).toISOString().slice(0, 10)
    m.carregarDia.mockResolvedValue(dia({
      atendimentos: [
        at('x1', 'v1', 1, cli('Mov', '1'), { frequencia: 'quinzenal', alterado_manualmente: true, data_projetada: depois }),
        at('x2', 'v1', 2, cli('Fix', '2'), { frequencia: 'quinzenal', data_projetada: DATA }),
      ],
    }))
    abrir()
    const c1 = await screen.findByRole('listitem', { name: /Mov$/ })
    expect(c1.className).toContain('bg-card-adiantado')
    expect(within(c1).getByText('quinzenal')).toBeInTheDocument()
    expect(within(c1).getByText(/^veio de /)).toBeInTheDocument()
    expect(within(c1).queryByText('alterado')).not.toBeInTheDocument()
    expect(screen.getByRole('listitem', { name: /Fix$/ }).className).toContain('bg-card-quinzenal')
  })

  it('semanal adiantado: card laranja com etiqueta adiantado; dia fixo cancelado mostra o motivo (Tata 20/12)', async () => {
    m.carregarDia.mockResolvedValue(dia({
      atendimentos: [
        at('x1', 'v1', 1, cli('Adi', '1'), { frequencia: null, origem: 'manual', adiantou_semanal: true }),
        at('x2', 'v1', 2, cli('Fix', '2'), { situacao: 'cancelado', motivo_cancelamento: 'Adiantado para 22/12' }),
      ],
    }))
    abrir()
    const c1 = await screen.findByRole('listitem', { name: /Adi$/ })
    expect(c1.className).toContain('bg-card-adiantado')
    expect(within(c1).getByText('adiantado')).toBeInTheDocument()
    expect(screen.getByText('Adiantado para 22/12')).toBeInTheDocument()
  })

  it('cancelar o dia chama a função (sem apagar) e o cancelado fica no fim', async () => {
    const u = userEvent.setup()
    abrir()
    const card = await screen.findByRole('listitem', { name: 'Swiss Park L 131 · Renata' })
    await u.click(within(card).getByRole('button', { name: 'Mais' }))
    await u.click(within(card).getByRole('button', { name: /^Cancelar/ }))
    await u.click(within(card).getByRole('radio', { name: /^Cancelar/ }))
    expect(m.mudarSituacao).not.toHaveBeenCalled()
    await u.click(within(card).getByRole('button', { name: 'Confirmar cancelamento' }))
    await waitFor(() => expect(m.mudarSituacao).toHaveBeenCalledWith('a2', 'cancelado'))
  })

  it('tirado antes do dia não aparece como cancelado; dá para desfazer na hora (Thábata 23/12)', async () => {
    const u = userEvent.setup()
    m.carregarDia.mockResolvedValue(dia({ atendimentos: dia().atendimentos.map((a) => (a.id === 'a1' ? { ...a, situacao: 'cancelado', cancelado_no_dia: false } : { ...a, data: '2099-01-05' })) }))
    abrir()
    const card = await screen.findByRole('listitem', { name: 'Swiss Park L 131 · Renata' })
    expect(screen.queryByText(/Cancelados \(/)).not.toBeInTheDocument()
    expect(screen.queryByRole('listitem', { name: 'Swiss Park L 622 · Priscila' })).not.toBeInTheDocument()
    await u.click(within(card).getByRole('button', { name: 'Mais' }))
    await u.click(within(card).getByRole('button', { name: /^Cancelar/ }))
    await u.click(within(card).getByRole('radio', { name: /^Cancelar/ }))
    await u.click(within(card).getByRole('button', { name: 'Confirmar cancelamento' }))
    expect(await screen.findByText(/saiu da agenda de/)).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'Desfazer' }))
    await waitFor(() => expect(m.mudarSituacao).toHaveBeenLastCalledWith('a2', 'agendado'))
    expect(screen.queryByText(/saiu da agenda de/)).not.toBeInTheDocument()
  })

  it('cancelado aparece riscado no fim e pode ser reativado', async () => {
    const u = userEvent.setup()
    m.carregarDia.mockResolvedValue(dia({ atendimentos: dia().atendimentos.map((a) => (a.id === 'a1' ? { ...a, situacao: 'cancelado' } : a)) }))
    abrir()
    const van1 = await screen.findByRole('region', { name: 'Van 1' })
    await waitFor(() => expect(within(van1).getAllByRole('listitem').at(-1)).toHaveAccessibleName('Swiss Park L 622 · Priscila'))
    const card = within(van1).getAllByRole('listitem').at(-1)!
    expect(within(card).queryByRole('button', { name: /Descer/ })).toBeNull()
    await u.click(within(card).getByRole('button', { name: 'Mais' }))
    await u.click(within(card).getByRole('button', { name: 'Reativar' }))
    await waitFor(() => expect(m.mudarSituacao).toHaveBeenCalledWith('a1', 'agendado'))
  })

  it('inclui um atendimento avulso com os pets do cliente e a janela', async () => {
    const u = userEvent.setup()
    m.listarClientesAtivos.mockResolvedValue([
      { id: 'c9', nome: 'Teresa', torre: null, apto: '51', bairro: null, condominio: { nome: 'Ed. Monet', bairro: 'Jardim' } },
    ])
    m.listarServicosAtivos.mockResolvedValue([{ id: 'banho', nome: 'Banho' }, { id: 'hid', nome: 'Hidratação' }])
    m.listarPetsCliente.mockResolvedValue([{ id: 'toby', nome: 'Toby', porte: 'P' }])
    m.criarAvulso.mockResolvedValue('novo')
    abrir()
    await u.click(await screen.findByRole('button', { name: '+ Atendimento avulso' }))
    const form = screen.getByRole('form', { name: 'Atendimento avulso' })
    await u.type(within(form).getByRole('combobox', { name: 'Cliente' }), 'monet')
    await u.click(await within(form).findByRole('option', { name: /Teresa/ }))
    await waitFor(() => expect(within(form).getByRole('combobox', { name: 'Pet 1' })).toHaveValue('Toby (P)'))
    expect(within(form).getByRole('combobox', { name: 'Serviço 1' })).toHaveValue('Banho')
    await u.click(within(form).getByRole('combobox', { name: 'Janela: das (opcional)' }))
    await u.click(within(form).getByRole('option', { name: '9h' }))
    await u.type(screen.getByRole('textbox', { name: 'Observação somente desta data (opcional)' }), 'Entregar para a vizinha')
    await u.click(within(form).getByRole('button', { name: 'Incluir no dia' }))
    expect(within(form).getByRole('alert')).toHaveTextContent('início e o fim')
    await u.click(within(form).getByRole('combobox', { name: 'até' }))
    await u.click(within(form).getByRole('option', { name: '10h' }))
    await u.click(within(form).getByRole('button', { name: 'Incluir no dia' }))
    await waitFor(() =>
      expect(m.criarAvulso).toHaveBeenCalledWith({
        data: DATA, van_id: 'v1', cliente_id: 'c9', janela_inicio: '09:00', janela_fim: '10:00',
        itens: [{ pet_id: 'toby', servico_id: 'banho' }], endereco_id: null, endereco_avulso: null, observacao_dia: 'Entregar para a vizinha',
      }),
    )
  })

  it('avulso: o valor vem da tabela e, mudado ao agendar, vira o preço do pet a partir do dia (17/12)', async () => {
    const u = userEvent.setup()
    m.listarClientesAtivos.mockResolvedValue([
      { id: 'c9', nome: 'Teresa', torre: null, apto: '51', bairro: null, condominio: { nome: 'Ed. Monet', bairro: 'Jardim' } },
    ])
    m.listarServicosAtivos.mockResolvedValue([{ id: 'banho', nome: 'Banho' }])
    m.listarPetsCliente.mockResolvedValue([{ id: 'toby', nome: 'Toby', porte: 'P' }])
    m.criarAvulso.mockResolvedValue('novo')
    m.precoDoDia.mockResolvedValue(50)
    vi.mocked(dadosPrecos).guardarValoresDigitados.mockResolvedValue()
    abrir()
    await u.click(await screen.findByRole('button', { name: '+ Atendimento avulso' }))
    const form = screen.getByRole('form', { name: 'Atendimento avulso' })
    await u.type(within(form).getByRole('combobox', { name: 'Cliente' }), 'monet')
    await u.click(await within(form).findByRole('option', { name: /Teresa/ }))
    const campo = within(form).getByLabelText('Valor 1')
    await waitFor(() => expect(campo).toHaveValue('R$ 50,00'))
    expect(m.precoDoDia).toHaveBeenCalledWith('toby', 'banho', DATA)
    await u.clear(campo)
    await u.type(campo, '65')
    await u.click(within(form).getByRole('button', { name: 'Incluir no dia' }))
    await waitFor(() => expect(vi.mocked(dadosPrecos).guardarValoresDigitados).toHaveBeenCalledWith(DATA, [expect.objectContaining({ pet: 'toby', servico: 'banho', valor: 65 })]))
    expect(m.criarAvulso).toHaveBeenCalled()
  })

  it('avulso para cliente que já está no dia pergunta antes (16/12)', async () => {
    const u = userEvent.setup()
    m.listarClientesAtivos.mockResolvedValue([
      { id: 'c-Renata', nome: 'Renata', torre: 'L', apto: '131', bairro: null, condominio: { nome: 'Swiss Park', bairro: 'Centro' } },
    ])
    m.listarServicosAtivos.mockResolvedValue([{ id: 'banho', nome: 'Banho' }])
    m.listarServicosAtivos.mockResolvedValue([{ id: 's', nome: 'Banho' }])
    m.listarPetsCliente.mockResolvedValue([{ id: 'a2-p', nome: 'Thor', porte: 'P' }])
    m.criarAvulso.mockResolvedValue('novo')
    const confirmar = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true)
    abrir()
    await u.click(await screen.findByRole('button', { name: '+ Atendimento avulso' }))
    const form = screen.getByRole('form', { name: 'Atendimento avulso' })
    await u.type(within(form).getByRole('combobox', { name: 'Cliente' }), 'renata')
    await u.click(await within(form).findByRole('option', { name: /Renata/ }))
    await waitFor(() => expect(within(form).getByRole('combobox', { name: 'Pet 1' })).toHaveValue('Thor (P)'))
    await u.click(within(form).getByRole('button', { name: 'Incluir no dia' }))
    expect(within(form).getByRole('status')).toHaveTextContent('Este cliente já está neste dia (Thor: Banho)')
    expect(confirmar).toHaveBeenCalledWith('Thor: Banho já está agendado neste dia. Tem certeza que quer agendar de novo?')
    expect(m.criarAvulso).not.toHaveBeenCalled()
    await u.click(within(form).getByRole('button', { name: 'Incluir no dia' }))
    await waitFor(() => expect(m.criarAvulso).toHaveBeenCalled())
    confirmar.mockRestore()
  })

  it('avulso lançado por engano: "Excluir" pede confirmação e exclui de vez (16/12)', async () => {
    const u = userEvent.setup()
    m.carregarDia.mockResolvedValue(dia({
      atendimentos: [at('a9', 'v1', 1, cli('Danielle', '493'), { frequencia: null, origem: 'manual' })],
    }))
    vi.mocked(dadosTestes).excluirRegistro.mockResolvedValue([])
    const confirmar = vi.spyOn(window, 'confirm').mockReturnValue(true)
    abrir()
    const card = await screen.findByRole('listitem', { name: 'Swiss Park L 493 · Danielle' })
    await u.click(within(card).getByRole('button', { name: 'Mais' }))
    // um caminho só (Tata 23/12): o excluir fica dentro do Cancelar
    expect(within(card).queryByRole('button', { name: /excluir/i })).not.toBeInTheDocument()
    await u.click(within(card).getByRole('button', { name: /^Cancelar/ }))
    await u.click(within(card).getByRole('radio', { name: /^Cancelar/ }))
    await u.click(within(card).getByRole('button', { name: /lançado por engano: excluir/i }))
    await waitFor(() => expect(vi.mocked(dadosTestes).excluirRegistro).toHaveBeenCalledWith('atendimento', 'a9'))
    confirmar.mockRestore()
  })

  it('o que parece erro: abre a tela certa e "Está certo" marca como visto (Thábata 16/12)', async () => {
    const u = userEvent.setup()
    m.listarAvisos.mockResolvedValue([
      { id: 'pe1', tipo: 'parece_agendamento_duplo', texto: 'Ana está 2 vezes na agenda de 01/12.', data: null, created_at: '',
        link: '/admin/clientes/c1' },
      // Tata 19/12: o que não é da agenda não aparece no sino da Agenda (vai para a tela do assunto)
      { id: 'pe2', tipo: 'parece_cliente_repetido', texto: 'Cliente repetido? Ana e Ana Souza (mesmo endereço).', data: null, created_at: '' },
      { id: 'pe3', tipo: 'conta_vence', texto: 'Luz vence hoje', data: null, created_at: '' },
    ])
    m.marcarAvisoVisto.mockResolvedValue()
    abrir()
    await u.click(await screen.findByRole('button', { name: 'Avisos da agenda: 1' }))
    expect(screen.queryByText(/Cliente repetido|Luz vence/)).not.toBeInTheDocument()
    const quandoDer = within(screen.getByRole('region', { name: 'Avisos para conferir' }))
    expect(quandoDer.getByRole('link', { name: 'Abrir' })).toHaveAttribute('href', '/admin/clientes/c1')
    await u.click(quandoDer.getByRole('button', { name: 'Está certo' }))
    expect(m.marcarAvisoVisto).toHaveBeenCalledWith('pe1')
    expect(m.gerarAvisosPareceErro).toHaveBeenCalled()
  })

  it('trocar o profissional grava a escala da van', async () => {
    const u = userEvent.setup()
    abrir()
    const van1 = await screen.findByRole('region', { name: 'Van 1' })
    await u.click(within(van1).getByRole('combobox', { name: 'Profissional' }))
    await u.click(within(van1).getByRole('option', { name: /Angélica/ }))
    await waitFor(() => expect(m.salvarEscala).toHaveBeenCalledWith(DATA, 'v1', 'banho', 'p4'))
  })

  it('quem marcou "não vem" no dia não aparece nas opções das outras vans (Thábata 16/12)', async () => {
    const u = userEvent.setup()
    abrir()
    // Leonardo marcou que não vem; está escalado na Van 1, então lá continua aparecendo
    const van2 = await screen.findByRole('region', { name: 'Van 2' })
    await u.click(within(van2).getByRole('combobox', { name: 'Profissional' }))
    expect(within(van2).queryByRole('option', { name: /Leonardo/ })).not.toBeInTheDocument()
    expect(within(van2).getByRole('option', { name: /Angélica/ })).toBeInTheDocument()
  })
})

describe('Editar e Cancelar ou reagendar', () => {
  // não há atendimento no domingo: os dias do teste pulam o domingo (senão o teste falha em certos dias da semana)
  const semDomingo = (d: string) => (new Date(`${d}T12:00:00Z`).getUTCDay() === 0 ? somarDias(d, 1) : d)
  const FUTURO = semDomingo(somarDias(hojeISO(), 7))
  const daqui = (extra: Partial<AtendimentoDia> = {}) => at('a1', 'v1', 1, cli('Priscila', '622'), { data: FUTURO, ...extra })

  beforeEach(() => {
    m.regraDoAtendimento.mockResolvedValue(null)
    m.carregarDia.mockResolvedValue(dia({ data: FUTURO, atendimentos: [daqui()] }))
    m.listarPetsCliente.mockResolvedValue([{ id: 'a1-p', nome: 'Thor', porte: 'P' }, { id: 'mel', nome: 'Mel', porte: 'M' }])
    m.listarServicosAtivos.mockResolvedValue([{ id: 's', nome: 'Banho' }, { id: 't', nome: 'Tosa' }])
    m.editarAtendimento.mockResolvedValue()
  })

  const abrirFuturo = () => render(<MemoryRouter initialEntries={[`/admin?dia=${FUTURO}`]}><Planejamento /></MemoryRouter>)

  async function abrirForm() {
    const u = userEvent.setup()
    abrirFuturo()
    const card = await screen.findByRole('listitem', { name: 'Swiss Park L 622 · Priscila' })
    await u.click(within(card).getByRole('button', { name: 'Mais' }))
    await u.click(within(card).getByRole('button', { name: 'Editar' }))
    const form = await screen.findByRole('form', { name: 'Editar atendimento' })
    expect(within(form).getByRole('link', { name: 'abra a agenda fixa' })).toHaveAttribute('href', expect.stringContaining('secao=agenda-fixa'))
    await waitFor(() => expect(within(form).getByRole('combobox', { name: 'Pet 1' })).toHaveValue('Thor (P)'))
    return { u, form }
  }

  it('cancelar só confirma; Voltar não cancela e o Reagendar volta a aparecer (Tata 23/12)', async () => {
    const u = userEvent.setup()
    abrirFuturo()
    const card = await screen.findByRole('listitem', { name: 'Swiss Park L 622 · Priscila' })
    await u.click(within(card).getByRole('button', { name: 'Mais' }))
    await u.click(within(card).getByRole('button', { name: 'Cancelar ou reagendar' }))
    expect(within(card).queryByRole('combobox', { name: 'Mover para' })).not.toBeInTheDocument()
    expect(within(card).queryByRole('button', { name: 'Editar' })).not.toBeInTheDocument()
    await u.click(within(card).getByRole('button', { name: 'Voltar' }))
    expect(within(card).getByRole('button', { name: 'Editar' })).toBeInTheDocument()
    expect(m.mudarSituacao).not.toHaveBeenCalled()
  })

  async function abrirReagendar() {
    const u = userEvent.setup()
    abrirFuturo()
    const card = await screen.findByRole('listitem', { name: 'Swiss Park L 622 · Priscila' })
    await u.click(within(card).getByRole('button', { name: 'Mais' }))
    await u.click(within(card).getByRole('button', { name: 'Cancelar ou reagendar' }))
    await u.click(within(card).getByRole('radio', { name: /^Reagendar/ }))
    return { u, card }
  }

  it('reagenda somente esta data, chama a função e recarrega (Tata 29/12)', async () => {
    const { u, card } = await abrirReagendar()
    const outro = semDomingo(somarDias(FUTURO, 1))
    fireEvent.change(within(card).getByLabelText('Nova data'), { target: { value: outro } })
    await u.click(within(card).getByRole('button', { name: 'Reagendar' }))
    await waitFor(() => expect(m.editarAtendimento).toHaveBeenCalledWith('a1', { data: outro }, null))
    expect(await screen.findByText(/Priscila foi para/)).toHaveAttribute('role', 'status')
  })

  it('reagendar recusa data que já passou e mostra o erro do banco', async () => {
    m.editarAtendimento.mockRejectedValue(new Error('O cliente já tem atendimento nesse dia'))
    const { u, card } = await abrirReagendar()
    fireEvent.change(within(card).getByLabelText('Nova data'), { target: { value: somarDias(hojeISO(), -1) } })
    await u.click(within(card).getByRole('button', { name: 'Reagendar' }))
    expect(await within(card).findByText(/que já passou/)).toBeInTheDocument()
    expect(m.editarAtendimento).not.toHaveBeenCalled()
    fireEvent.change(within(card).getByLabelText('Nova data'), { target: { value: semDomingo(somarDias(FUTURO, 1)) } })
    await u.click(within(card).getByRole('button', { name: 'Reagendar' }))
    expect(await within(card).findByText('O cliente já tem atendimento nesse dia')).toBeInTheDocument()
  })

  it('cancelar e alterar a quinzena: abre na data e na van sugeridas, mostra as próximas e a posição na rota (Tata 29/12)', async () => {
    const nova = semDomingo(somarDias(FUTURO, 7))
    const local = { condominioId: null, complexo: null, bairro: null, cep: null }
    sugestoes.opcoes = [0, 14, 28].map((n) => ({ data: somarDias(nova, n), vanId: 'v3', vanNome: 'Van 3', carga: 1, limite: null, locais: [local] }))
    m.carregarDia.mockImplementation(async (d) => dia({ data: d, atendimentos: d === FUTURO
      ? [daqui({ frequencia: 'quinzenal' })] : [at('b1', 'v3', 1, cli('Renata', '131'), { data: d })] }))
    const u = userEvent.setup()
    abrirFuturo()
    const card = await screen.findByRole('listitem', { name: 'Swiss Park L 622 · Priscila' })
    await u.click(within(card).getByRole('button', { name: 'Mais' }))
    await u.click(within(card).getByRole('button', { name: 'Cancelar ou reagendar' }))
    await u.click(within(card).getByRole('radio', { name: 'Cancelar e alterar a quinzena' }))
    await waitFor(() => expect(within(card).getByLabelText('Nova quinzena a partir de')).toHaveValue(nova))
    const br = (iso: string) => iso.slice(8) + '/' + iso.slice(5, 7)
    expect(within(card).getByText(`${br(FUTURO)} sai da agenda. Próximas: ${[0, 14, 28].map((n) => br(somarDias(nova, n))).join(' · ')}`)).toBeInTheDocument()
    await u.click(within(card).getByRole('button', { name: 'Ver rota' }))
    await waitFor(() => expect(within(within(card).getByRole('list', { name: 'Rota da nova data' })).getAllByRole('listitem').map((x) => x.textContent))
      .toEqual(['1. Swiss Park L 131 · Renata', '2. Swiss Park L 622 · Priscila']))
    await u.click(within(card).getByRole('button', { name: 'Cancelar e alterar' }))
    await waitFor(() => expect(m.mudarQuinzena).toHaveBeenCalledWith('a1', nova, 'v3', 2))
    expect(m.editarAtendimento).not.toHaveBeenCalled()
    expect(m.mudarSituacao).not.toHaveBeenCalled()
    expect(await screen.findByText(/Priscila: quinzena alterada, próximo atendimento/)).toHaveAttribute('role', 'status')
  })

  it('alterar a quinzena só aparece para quem é quinzenal', async () => {
    m.carregarDia.mockResolvedValue(dia({ data: FUTURO, atendimentos: [daqui({ frequencia: 'semanal' })] }))
    const { card } = await abrirReagendar()
    expect(within(card).queryByRole('radio', { name: /quinzena/ })).not.toBeInTheDocument()
  })

  it('muda van, janela e pets mandando só o que mudou', async () => {
    const { u, form } = await abrirForm()
    await u.click(within(form).getByRole('combobox', { name: 'Van' }))
    await u.click(await screen.findByRole('option', { name: /Van 3/ }))
    await u.click(within(form).getByRole('combobox', { name: 'Pet 1' }))
    await u.click(await screen.findByRole('option', { name: /Mel/ }))
    await u.click(within(form).getByRole('button', { name: 'Salvar' }))
    await waitFor(() =>
      expect(m.editarAtendimento).toHaveBeenCalledWith('a1', { van_id: 'v3' }, [{ pet_id: 'mel', servico_id: 's' }]),
    )
  })

  it('"nada mudou" não chama o banco', async () => {
    const { u, form } = await abrirForm()
    await u.click(within(form).getByRole('button', { name: 'Salvar' }))
    expect(await within(form).findByRole('alert')).toHaveTextContent('Nada mudou.')
    expect(m.editarAtendimento).not.toHaveBeenCalled()
  })

  it('não oferece editar dia que já começou ou que já passou', async () => {
    const u = userEvent.setup()
    m.carregarDia.mockResolvedValue(dia({ data: FUTURO, atendimentos: [daqui({ situacao: 'em_andamento', hora_no_local: '2026-12-01T11:00:00Z' })] }))
    abrirFuturo()
    const card = await screen.findByRole('listitem', { name: 'Swiss Park L 622 · Priscila' })
    await u.click(within(card).getByRole('button', { name: 'Mais' }))
    expect(within(card).queryByRole('button', { name: 'Editar atendimento' })).not.toBeInTheDocument()
  })
})

describe('Planejamento ao vivo (T32)', () => {
  it('sino com avisos para conferir e "Marcar como visto"', async () => {
    const u = userEvent.setup()
    m.listarAvisos.mockResolvedValue([
      { id: 'av1', tipo: 'conflito', texto: 'Van 1 registrou "No local" às 09:12 em Bruno (01/12), mas o atendimento foi cancelado.', data: DATA, created_at: '' },
      { id: 'av2', tipo: 'escala_diferente', texto: 'Van 2 em 01/12: na van estão Angélica e Edemir; na escala, Edemir e Larissa.', data: DATA, created_at: '' },
    ])
    m.marcarAvisoVisto.mockResolvedValue()
    abrir()
    await u.click(await screen.findByRole('button', { name: 'Avisos da agenda: 2' }))
    const caixa = within(screen.getByRole('region', { name: 'Avisos para conferir' }))
    expect(caixa.getByText(/foi cancelado/)).toBeInTheDocument()
    await u.click(caixa.getAllByRole('button', { name: 'Marcar como visto' })[0])
    expect(m.marcarAvisoVisto).toHaveBeenCalledWith('av1')
    await waitFor(() => expect(caixa.queryByText(/foi cancelado/)).not.toBeInTheDocument())
    expect(screen.getByRole('button', { name: 'Avisos da agenda: 1' })).toBeInTheDocument()
  })

  it('lista única: anotação do pet com "Feito"; licenciamento sai da Agenda (Tata 19/12)', async () => {
    const u = userEvent.setup()
    m.listarAvisos.mockResolvedValue([
      { id: 'a1', tipo: 'zona_azul', texto: 'Van 1 pede zona azul', data: DATA, created_at: '' },
      { id: 'a2', tipo: 'licenciamento_mes', texto: 'Licenciamento da Van 2 vence este mês', data: DATA, created_at: '' },
      { id: 'a3', tipo: 'nota_pet', texto: 'Anotação nova do Thor', data: DATA, created_at: '' },
      { id: 'a4', tipo: 'parece_nao_finalizado', texto: '1 atendimento de 30/11 ainda não foi finalizado nem cancelado.', data: DATA, created_at: '' },
    ])
    m.marcarAvisoVisto.mockResolvedValue()
    abrir()
    await u.click(await screen.findByRole('button', { name: 'Avisos da agenda: 3' }))
    const depois = within(screen.getByRole('region', { name: 'Avisos para conferir' }))
    expect(depois.queryByText(/Licenciamento/)).not.toBeInTheDocument()
    expect(depois.getByText(/Thor/)).toBeInTheDocument()
    await u.click(depois.getByRole('button', { name: 'Feito' }))
    expect(m.marcarAvisoVisto).toHaveBeenCalledWith('a3')
    await u.click(depois.getByRole('button', { name: 'Marcar todos como vistos' }))
    await waitFor(() => expect(m.marcarAvisoVisto).toHaveBeenCalledTimes(3))
    expect(await screen.findByRole('button', { name: 'Avisos da agenda: nenhum' })).toBeInTheDocument()
  })

  it('"Cliente demorando" passou do tempo do Carlos: card mostra há quanto tempo', async () => {
    noDia()
    const recente = new Date(Date.now() - 25 * 60_000).toISOString()
    m.carregarDia.mockResolvedValue(dia({
      minutosAlerta: 20,
      atendimentos: [at('a1', 'v1', 1, cli('Priscila', '622'), { situacao: 'em_andamento', alerta_em: recente, alerta_motivo: 'Cliente demorando' })],
    }))
    abrir()
    const card = await screen.findByRole('listitem', { name: 'Swiss Park L 622 · Priscila' })
    expect(within(card).getByRole('alert')).toHaveTextContent('Alerta: Cliente demorando há 25 min')
  })

  it('sininho: a observação da van pode ser guardada na ficha, e o aviso sai (Tata 23/12)', async () => {
    m.listarAvisos.mockResolvedValue([{ id: 'v9', tipo: 'observacao_van', texto: 'Observação · Van 1 · Ana em 23/12: portão novo',
      data: DATA, created_at: '2026-12-23T12:00:00Z', atendimento: { cliente_id: 'c9' } }])
    m.marcarAvisoVisto.mockResolvedValue()
    const u = userEvent.setup()
    abrir()
    await u.click(await screen.findByRole('button', { name: 'Avisos da agenda: 1' }))
    await u.click(screen.getByRole('button', { name: 'Guardar na ficha' }))
    expect(await screen.findByRole('textbox', { name: 'Observação do cliente' })).toHaveValue('portão novo')
    await u.click(screen.getByRole('button', { name: 'Salvar observação' }))
    await waitFor(() => expect(m.marcarAvisoVisto).toHaveBeenCalledWith('v9'))
    expect(await screen.findByRole('button', { name: 'Avisos da agenda: nenhum' })).toBeInTheDocument()
  })

  it('a caminho e as observações da equipe (hora, texto e foto) aparecem no card', async () => {
    m.carregarDia.mockResolvedValue(dia({
      atendimentos: [at('a1', 'v1', 1, cli('Priscila', '622'), {
        hora_a_caminho: '2026-12-01T12:30:00Z', recado_equipe: 'Estava com pulga',
        observacoes: [
          { id: 'o2', origem: 'recado', texto: 'Dona pediu outro dia', hora: '2026-12-01T13:05:00Z' },
          { id: 'o1', origem: 'recado', texto: 'Estava com pulga', hora: '2026-12-01T12:32:00Z' },
        ],
        fotos: [{ foto: 'e/v/1.jpg', observacao_id: 'o2' }],
      })],
    }))
    abrir()
    const card = within(await screen.findByRole('listitem', { name: 'Swiss Park L 622 · Priscila' }))
    expect(card.getByText(/^a caminho \d{2}:30$/)).toBeInTheDocument()
    const obs = within(card.getByRole('list', { name: 'Observações da equipe' }))
    expect(obs.getAllByRole('listitem').map((l) => l.textContent)).toEqual(['09:32 Estava com pulga', '10:05 Dona pediu outro diaVer 1 foto da equipe'])
  })

  it('recado marcado como problema aparece destacado no card', async () => {
    m.carregarDia.mockResolvedValue(dia({
      atendimentos: [
        at('a1', 'v1', 1, cli('Priscila', '622'), { recado_equipe: 'Cão mordeu', recado_problema: true }),
        at('a2', 'v1', 2, cli('Bruno', '101'), { recado_problema: true }),
      ],
    }))
    abrir()
    const p = within(await screen.findByRole('listitem', { name: 'Swiss Park L 622 · Priscila' }))
    expect(p.getByRole('alert')).toHaveTextContent('Problema: Cão mordeu')
    expect(p.queryByRole('list', { name: 'Observações da equipe' })).not.toBeInTheDocument()
    const b = within(screen.getByRole('listitem', { name: 'Swiss Park L 101 · Bruno' }))
    expect(b.getByRole('alert')).toHaveTextContent('Problema (a equipe não deixou recado)')
  })

  it('"Finalizar pelo Carlos" com os serviços feitos', async () => {
    const u = userEvent.setup()
    m.finalizarPeloCarlos.mockResolvedValue()
    abrir()
    const card = within(await screen.findByRole('listitem', { name: 'Swiss Park L 622 · Priscila' }))
    await u.click(card.getByRole('button', { name: 'Mais' }))
    await u.click(card.getByRole('button', { name: 'Finalizar' }))
    expect(card.getByRole('checkbox', { name: 'Thor · Banho' })).toBeChecked()
    await u.click(card.getByRole('button', { name: 'Confirmar' }))
    await waitFor(() => expect(m.finalizarPeloCarlos).toHaveBeenCalledWith('a1', ['a1-i'], []))
    expect(mv.ajustarValor).not.toHaveBeenCalled()
  })

  it('Finalizar mostra "Finalizando…" enquanto grava e o card já fica finalizado (Tata 19/12)', async () => {
    const u = userEvent.setup()
    let soltar: () => void = () => {}
    m.finalizarPeloCarlos.mockReturnValue(new Promise<void>((r) => { soltar = r }))
    abrir()
    const card = within(await screen.findByRole('listitem', { name: 'Swiss Park L 622 · Priscila' }))
    await u.click(card.getByRole('button', { name: 'Mais' }))
    await u.click(card.getByRole('button', { name: 'Finalizar' }))
    await u.click(card.getByRole('button', { name: 'Confirmar' }))
    expect(card.getByRole('button', { name: 'Finalizando…' })).toBeDisabled()
    soltar()
    await waitFor(() => expect(card.queryByRole('button', { name: 'Finalizando…' })).not.toBeInTheDocument())
    expect(card.queryByRole('button', { name: 'Finalizar' })).not.toBeInTheDocument()
  })

  it('U72: o nome do cliente abre o cadastro, com volta para o mesmo dia da Agenda', async () => {
    abrir()
    const card = within(await screen.findByRole('listitem', { name: 'Swiss Park L 622 · Priscila' }))
    const link = card.getByRole('link', { name: 'Swiss Park L 622 · Priscila' })
    expect(link.getAttribute('href')).toMatch(/^\/admin\/clientes\/[^?]+\?voltar=%2Fadmin%3Fdia%3D\d{4}-\d{2}-\d{2}$/)
  })

  it('U70: "Finalizar pelo Carlos" já traz o valor previsto e grava o que ele mudar', async () => {
    const u = userEvent.setup()
    m.finalizarPeloCarlos.mockResolvedValue()
    mv.ajustarValor.mockResolvedValue()
    mv.carregarValores.mockResolvedValue(new Map([['a1', [{ atendimento_id: 'a1', atendimento_item_id: 'a1-i', valor: 93, gravado: false,
      ajustado: false, motivo: null, valor_original: 93 }]]]))
    abrir()
    const card = within(await screen.findByRole('listitem', { name: 'Swiss Park L 622 · Priscila' }))
    await u.click(card.getByRole('button', { name: 'Mais' }))
    await u.click(card.getByRole('button', { name: 'Finalizar' }))
    const campo = card.getByLabelText('Valor Thor · Banho')
    expect(campo).toHaveValue('R$ 93,00')
    await u.clear(campo)
    await u.type(campo, '80')
    expect(card.queryByRole('checkbox', { name: /Usar este valor nas próximas vezes/ })).not.toBeInTheDocument()
    await u.click(card.getByRole('button', { name: 'Confirmar' }))
    await waitFor(() => expect(mv.ajustarValor).toHaveBeenCalledWith('a1-i', 80, 'Valor do dia, mudado ao finalizar'))
    expect(m.finalizarPeloCarlos).toHaveBeenCalledWith('a1', ['a1-i'], [])
    await waitFor(() => expect(vi.mocked(dadosPrecos).guardarPrecoPet).toHaveBeenCalledWith('a1-p', 's', 80, expect.any(String)))
  })
})

describe('Finalizar com serviço a mais (Thábata 16/12)', () => {
  it('"+ Adicionar serviço": pet e serviço da lista, valor da tabela; valor mudado ajusta o dia e vira preço do pet', async () => {
    const u = userEvent.setup()
    m.finalizarPeloCarlos.mockResolvedValue()
    m.listarPetsCliente.mockResolvedValue([{ id: 'a1-p', nome: 'Thor', porte: 'P' }])
    m.listarServicosAtivos.mockResolvedValue([{ id: 's', nome: 'Banho' }, { id: 'h', nome: 'Hidratação' }])
    m.precoDoDia.mockResolvedValue(25)
    m.itemDoAtendimento.mockResolvedValue('novo-i')
    mv.ajustarValor.mockResolvedValue()
    abrir()
    const card = within(await screen.findByRole('listitem', { name: 'Swiss Park L 622 · Priscila' }))
    await u.click(card.getByRole('button', { name: 'Mais' }))
    await u.click(card.getByRole('button', { name: 'Finalizar' }))
    await u.click(card.getByRole('button', { name: '+ Adicionar serviço' }))
    // um pet só: já vem escolhido
    await u.click(await card.findByRole('combobox', { name: 'Serviço' }))
    await u.click(card.getByRole('option', { name: 'Hidratação' }))
    const campo = await card.findByLabelText('Valor Thor · Hidratação')
    expect(campo).toHaveValue('R$ 25,00')
    expect(m.precoDoDia).toHaveBeenCalledWith('a1-p', 'h', DATA)
    await u.clear(campo)
    await u.type(campo, '30')
    await u.click(card.getByRole('button', { name: 'Confirmar' }))
    await waitFor(() => expect(m.finalizarPeloCarlos).toHaveBeenCalledWith('a1', ['a1-i'], [{ pet_id: 'a1-p', servico_id: 'h' }]))
    await waitFor(() => expect(mv.ajustarValor).toHaveBeenCalledWith('novo-i', 30, 'Valor do dia, mudado ao finalizar'))
    expect(vi.mocked(dadosPrecos).guardarPrecoPet).toHaveBeenCalledWith('a1-p', 'h', 30, expect.any(String))
  })

  it('serviço que já está no dia só fica marcado; "Tirar" desfaz o a mais', async () => {
    const u = userEvent.setup()
    m.listarPetsCliente.mockResolvedValue([{ id: 'a1-p', nome: 'Thor', porte: 'P' }])
    m.listarServicosAtivos.mockResolvedValue([{ id: 's', nome: 'Banho' }, { id: 'h', nome: 'Hidratação' }])
    m.precoDoDia.mockResolvedValue(null)
    abrir()
    const card = within(await screen.findByRole('listitem', { name: 'Swiss Park L 622 · Priscila' }))
    await u.click(card.getByRole('button', { name: 'Mais' }))
    await u.click(card.getByRole('button', { name: 'Finalizar' }))
    await u.click(card.getByRole('checkbox', { name: 'Thor · Banho' }))
    await u.click(card.getByRole('button', { name: '+ Adicionar serviço' }))
    await u.click(await card.findByRole('combobox', { name: 'Serviço' }))
    await u.click(card.getByRole('option', { name: 'Banho' }))
    expect(card.getByRole('checkbox', { name: 'Thor · Banho' })).toBeChecked()
    expect(card.queryByText('A mais:')).not.toBeInTheDocument()
    await u.click(card.getByRole('button', { name: '+ Adicionar serviço' }))
    await u.click(await card.findByRole('combobox', { name: 'Serviço' }))
    await u.click(card.getByRole('option', { name: 'Hidratação' }))
    expect(await card.findByLabelText('Valor Thor · Hidratação')).toHaveValue('')
    await u.click(card.getByRole('button', { name: 'Tirar Thor · Hidratação' }))
    expect(card.queryByLabelText('Valor Thor · Hidratação')).not.toBeInTheDocument()
  })
})

describe('Não atendido (R31)', () => {
  it('atendimento em andamento: "Não atendido" com motivo chama o banco', async () => {
    const u = userEvent.setup()
    m.marcarNaoAtendido.mockResolvedValue()
    m.carregarDia.mockResolvedValue(dia({
      atendimentos: [at('a1', 'v1', 1, cli('Priscila', '622'), { situacao: 'em_andamento', hora_no_local: '2026-12-01T12:00:00Z' })],
    }))
    abrir()
    const card = within(await screen.findByRole('listitem', { name: 'Swiss Park L 622 · Priscila' }))
    await u.click(card.getByRole('button', { name: 'Mais' }))
    await u.click(card.getByRole('button', { name: 'Não atendido' }))
    const campo = card.getByRole('textbox', { name: 'Motivo (opcional)' })
    expect(campo).toHaveValue('Cliente não trouxe o pet')
    await u.clear(campo)
    expect(card.getByRole('button', { name: 'Confirmar não atendido' })).toBeEnabled()
    await u.type(campo, 'Ninguém em casa')
    await u.click(card.getByRole('button', { name: 'Confirmar não atendido' }))
    await waitFor(() => expect(m.marcarNaoAtendido).toHaveBeenCalledWith('a1', 'Ninguém em casa'))
  })
})

describe('Etiqueta "conferir" (R38)', () => {
  it('"Conferido" no card chama o banco; sem a etiqueta não há botão', async () => {
    const u = userEvent.setup()
    m.conferirAtendimento.mockResolvedValue()
    m.carregarDia.mockResolvedValue(dia({
      atendimentos: [
        at('a1', 'v1', 1, cli('Priscila', '622'), { conflito_conferir: true }),
        at('a2', 'v1', 2, cli('Bruno', '101')),
      ],
    }))
    abrir()
    const card = within(await screen.findByRole('listitem', { name: 'Swiss Park L 622 · Priscila' }))
    expect(card.getByText('conferir')).toBeInTheDocument()
    await u.click(card.getByRole('button', { name: 'Conferido' }))
    await waitFor(() => expect(m.conferirAtendimento).toHaveBeenCalledWith('a1'))
    const outro = within(screen.getByRole('listitem', { name: 'Swiss Park L 101 · Bruno' }))
    expect(outro.queryByRole('button', { name: 'Conferido' })).not.toBeInTheDocument()
  })

  it('card mostra o previsto antes de finalizar e o gravado "ajustado" depois; ajustar recarrega o dia', async () => {
    const u = userEvent.setup()
    const vi_ = (a: string, valor: number, gravado: boolean, ajustado = false) => ({
      atendimento_id: a, atendimento_item_id: `${a}-i`, valor, gravado, ajustado, motivo: ajustado ? 'desconto' : null, valor_original: valor,
    })
    m.carregarDia.mockResolvedValue(dia({
      atendimentos: [
        at('a1', 'v1', 1, cli('Priscila', '622')),
        at('a2', 'v1', 2, cli('Renata', '131'), { situacao: 'finalizado', hora_finalizado: '2026-12-01T13:00:00Z' }),
      ],
    }))
    mv.carregarValores.mockResolvedValue(new Map([['a1', [vi_('a1', 85, false)]], ['a2', [vi_('a2', 70, true, true)]]]))
    mv.ajustarValor.mockResolvedValue()
    abrir()
    const priscila = await screen.findByRole('listitem', { name: 'Swiss Park L 622 · Priscila' })
    expect(await within(priscila).findByText('Previsto R$ 85,00')).toBeInTheDocument()
    const renata = screen.getByRole('listitem', { name: 'Swiss Park L 131 · Renata' })
    expect(within(renata).getByText('R$ 70,00')).toBeInTheDocument()
    expect(within(renata).getByText('ajustado')).toBeInTheDocument()
    expect(mv.carregarValores).toHaveBeenCalledWith(['a1', 'a2'])
    await u.click(within(renata).getByRole('button', { name: 'Mais' }))
    expect(within(renata).getByRole('button', { name: 'Corrigir serviços' })).toBeInTheDocument()
    await u.click(within(renata).getByRole('button', { name: 'Alterar valor' }))
    await u.type(within(renata).getByLabelText(/Motivo do ajuste/), 'cortesia')
    const antes = m.carregarDia.mock.calls.length
    await u.click(within(renata).getByRole('button', { name: 'Salvar valor' }))
    expect(mv.ajustarValor).toHaveBeenCalledWith('a2-i', 70, 'cortesia')
    await waitFor(() => expect(m.carregarDia.mock.calls.length).toBeGreaterThan(antes))
  })

  it('finalizado troca de van só pelo "Mais", com motivo (R68)', async () => {
    const u = userEvent.setup()
    m.carregarDia.mockResolvedValue(dia({
      atendimentos: [
        at('a1', 'v1', 1, cli('Priscila', '622')),
        at('a2', 'v1', 2, cli('Renata', '131'), { situacao: 'finalizado', hora_finalizado: '2026-12-01T13:00:00Z' }),
      ],
    }))
    mv.carregarValores.mockResolvedValue(new Map())
    abrir()
    const renata = await screen.findByRole('listitem', { name: 'Swiss Park L 131 · Renata' })
    await u.click(within(renata).getByRole('button', { name: 'Mais' }))
    expect(within(renata).queryByRole('combobox', { name: 'Mover para' })).not.toBeInTheDocument()
    await u.click(within(renata).getByRole('combobox', { name: 'Trocar de van' }))
    await u.click(within(renata).getByRole('option', { name: /Van 2/ }))
    await u.type(within(renata).getByLabelText(/Motivo da troca/), 'van quebrou')
    await u.click(within(renata).getByRole('button', { name: 'Trocar de van' }))
    expect(m.moverAtendimento).toHaveBeenCalledWith('a2', 'v2', Number.MAX_SAFE_INTEGER, 'van quebrou')
  })

  it('mover sem internet (23/12): avisa e o card volta para a van de antes, mesmo sem conseguir recarregar', async () => {
    const u = userEvent.setup()
    m.carregarDia.mockResolvedValueOnce(dia({ atendimentos: [at('a1', 'v1', 1, cli('Priscila', '622'), { situacao: 'em_andamento' })] }))
      .mockRejectedValue(new Error('Sem conexão com a internet. Tente de novo.'))
    m.moverAtendimento.mockRejectedValueOnce(new Error('Sem conexão com a internet. Tente de novo.'))
    abrir()
    const card = await screen.findByRole('listitem', { name: 'Swiss Park L 622 · Priscila' })
    await u.click(within(card).getByRole('button', { name: 'Mais' }))
    await u.click(within(card).getByRole('combobox', { name: 'Mover para' }))
    await u.click(within(card).getByRole('option', { name: /Van 2/ }))
    expect(await screen.findByText('Sem conexão com a internet. Tente de novo.')).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Van 1' })).getByRole('listitem', { name: 'Swiss Park L 622 · Priscila' })).toBeInTheDocument()
  })

  it('troca de van recusada: o motivo aparece no próprio cartão (16/12)', async () => {
    const u = userEvent.setup()
    m.carregarDia.mockResolvedValue(dia({
      atendimentos: [at('a2', 'v1', 1, cli('Renata', '131'), { situacao: 'finalizado', hora_finalizado: '2026-12-01T13:00:00Z' })],
    }))
    mv.carregarValores.mockResolvedValue(new Map())
    m.moverAtendimento.mockRejectedValueOnce(new Error('Van inválida'))
    abrir()
    const renata = await screen.findByRole('listitem', { name: 'Swiss Park L 131 · Renata' })
    await u.click(within(renata).getByRole('button', { name: 'Mais' }))
    await u.click(within(renata).getByRole('combobox', { name: 'Trocar de van' }))
    await u.click(within(renata).getByRole('option', { name: /Van 2/ }))
    await u.type(within(renata).getByLabelText(/Motivo da troca/), 'x')
    await u.click(within(renata).getByRole('button', { name: 'Trocar de van' }))
    expect(await within(renata).findByText('Não trocou de van: Van inválida')).toBeInTheDocument()
  })
})
