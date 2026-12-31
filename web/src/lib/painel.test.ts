import { describe, expect, it } from 'vitest'
import type { MetaMes } from './meta'
import type { ContaPagar } from '../dados/contasPagar'
import { canceladosDaSemana, contasParaPagarHoje, dataCurta, diaDePagar, diasParaAntecipar, faturadoSemana, resumoDoDia, textoAcimaDaMedia, textoDiaPassado, topServicos, vagasDaSemana, variacaoPct, type AtendimentoVagas } from './painel'
import { diasDaSemana } from './visaoSemana'

describe('Painel: textos e comparação', () => {
  it('variação sem mês anterior é nula', () => {
    expect(variacaoPct(10, 0)).toBeNull()
    expect(variacaoPct(10, null)).toBeNull()
    expect(variacaoPct(150, 100)).toBe(50)
  })
  it('dia que passou: sem finalizar e sem preço', () => {
    expect(textoDiaPassado({ sem_finalizar: 2, sem_preco: 1 })).toBe('2 sem finalizar · 1 serviço sem preço')
    expect(textoDiaPassado({ sem_finalizar: 0, sem_preco: 3 })).toBe('3 serviços sem preço')
    expect(dataCurta('2026-12-08')).toBe('08/12')
  })
  it('categorias acima da média', () => {
    expect(textoAcimaDaMedia([{ categoria: 'Vans › Combustível', valor: 118, media: 100 }, { categoria: 'Produtos', valor: 56, media: 50 }])).toBe('Combustível +18% · Produtos +12%')
  })
})

const meta = (mes: string, dias: [string, number, number | null, Record<string, number>?][]) => ({
  mes, dias: dias.map(([data, faturado, m, vans]) => ({ data, faturado, meta: m, vans: Object.entries(vans ?? {}).map(([van_id, f]) => ({ van_id, faturado: f })) })),
}) as unknown as MetaMes

describe('Painel: contas dos dias parados', () => {
  const natal = { data: '2026-12-25', nome: 'Natal', abrangencia: 'nacional', trabalha: null as boolean | null }
  const datas = (hoje: string, f: Parameters<typeof diasParaAntecipar>[2] = []) => diasParaAntecipar(hoje, null, f).map((d) => d.data)
  it('véspera de feriado, mesmo sem resposta ou trabalhando; dia normal para a conta', () => {
    expect(diasParaAntecipar('2026-12-24', null, [natal])).toEqual([{ data: '2026-12-25', motivo: 'Natal' }])
    expect(datas('2026-12-24', [{ ...natal, trabalha: true }])).toEqual(['2026-12-25'])
    expect(datas('2026-12-23', [natal])).toEqual([])
  })
  it('emenda folga e pula o domingo sem parar nele; municipal e meio expediente não contam', () => {
    expect(datas('2026-12-24', [natal, { data: '2026-12-26', nome: 'Folga', abrangencia: 'empresa' }])).toEqual(['2026-12-25', '2026-12-26'])
    expect(datas('2026-12-19')).toEqual([])
    expect(datas('2026-12-19', [{ data: '2026-12-21', nome: 'Folga', abrangencia: 'empresa' }])).toEqual(['2026-12-21'])
    expect(datas('2026-12-21', [{ data: '2026-12-22', nome: 'M', abrangencia: 'municipal' }, { data: '2026-12-22', nome: 'E', abrangencia: 'empresa', meio_expediente: true }])).toEqual([])
  })
})

describe('Painel: conta que vence no domingo (Tata 31/12)', () => {
  const contas = ['2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03', '2027-01-04'].map((v) => ({ id: v.slice(5), vencimento: v, valor: 1 }) as ContaPagar)
  const feriados = [{ data: '2027-01-01', nome: 'Ano Novo', abrangencia: 'nacional' }, { data: '2027-01-02', nome: 'Folga', abrangencia: 'empresa' }]
  const grupos = (hoje: string, l = contas, f = feriados) =>
    contasParaPagarHoje(l, hoje, diasParaAntecipar(hoje, null, f), f.filter((x) => x.abrangencia === 'nacional').map((x) => x.data)).map((g) => [g.chave, g.contas.map((c) => c.id)])
  it('não entra antes nem no próprio domingo; entra na segunda, sem virar vencida', () => {
    expect(grupos('2026-12-31')).toEqual([['hoje', ['12-31']], ['2027-01-01', ['01-01']], ['2027-01-02', ['01-02']]])
    expect(grupos('2027-01-03', contas.slice(3))).toEqual([])
    expect(grupos('2027-01-04', contas.slice(3))).toEqual([['domingo', ['01-03']], ['hoje', ['01-04']]])
    expect(grupos('2027-01-05', contas.slice(3))).toEqual([['vencidas', ['01-03', '01-04']]])
  })
  it('segunda de folga do Pet Móvel: a de segunda vem antes, a de domingo fica na segunda', () => {
    const folga = [{ data: '2027-01-04', nome: 'Folga', abrangencia: 'empresa' }]
    expect(grupos('2027-01-02', contas.slice(3), folga)).toEqual([['2027-01-04', ['01-04']]])
    expect(grupos('2027-01-04', contas.slice(3), folga)).toEqual([['domingo', ['01-03']], ['hoje', ['01-04']]])
  })
  it('segunda feriado (banco fechado): vai para a terça', () => {
    expect(diaDePagar('2027-01-03', ['2027-01-04'])).toBe('2027-01-05')
    expect(diaDePagar('2027-01-02', [])).toBe('2027-01-02')
  })
})

describe('Painel: resumo do dia', () => {
  it('a meta do dia se divide só pelas vans que saíram; termina quando todas fecham o caixa', () => {
    const m = meta('2026-12-01', [['2026-12-23', 1200, 1700, { a: 720, b: 480 }]])
    const vans = [{ id: 'a', nome: 'Van 1' }, { id: 'b', nome: 'Van 2' }]
    const r = resumoDoDia(m, '2026-12-23', vans, new Set(['a']))
    expect(r).toMatchObject({ faturado: 1200, meta: 1700, caixasFechados: 1, terminou: false })
    expect(r.vans.map((v) => [v.faturado, v.meta, v.fechado])).toEqual([[720, 850, true], [480, 850, false]])
    expect(resumoDoDia(m, '2026-12-23', vans, new Set(['a', 'b'])).terminou).toBe(true)
    expect(resumoDoDia(null, '2026-12-23', vans, new Set()).meta).toBeNull()
  })
})

const at = (data: string, van_id: string, itens: [string, string, boolean?][], situacao = 'agendado', motivo: string | null = null): AtendimentoVagas => ({
  data, van_id, situacao, motivo_cancelamento: motivo,
  itens: itens.map(([pet_id, servico_id, feito]) => ({ pet_id, servico_id, feito: feito ?? null, servico: { nome: servico_id } })),
})

describe('Painel: semana', () => {
  it('vagas: tosa conta 2; feriado da empresa sem vaga; van sem equipe não conta nas livres; dia passado sem livres', () => {
    const s = vagasDaSemana({
      datas: diasDaSemana('2026-12-21'), hoje: '2026-12-22', limite: 10, pesos: new Map([['banho', 0], ['tosa', 1]]),
      vans: [{ id: 'a', nome: 'Van 1' }, { id: 'b', nome: 'Van 2', limite_pets: 4 }],
      atendimentos: [
        at('2026-12-22', 'a', [['p1', 'banho'], ['p1', 'tosa'], ['p2', 'banho']]), at('2026-12-22', 'a', [['p3', 'banho']], 'cancelado'),
        at('2026-12-22', 'b', Array.from({ length: 6 }, (_, i) => [`x${i}`, 'banho'] as [string, string])),
      ],
      escala: [{ data: '2026-12-23', van_id: 'a' }],
      feriados: [{ data: '2026-12-25', nome: 'Natal', abrangencia: 'empresa' }],
    })
    expect(s.vans[0].celulas[1]).toEqual({ carga: 3, limite: 10, cor: 'vazia', semEquipe: false })
    expect(s.vans[1].celulas[1]).toMatchObject({ carga: 6, limite: 4, cor: 'cheia' })
    expect(s.vans[1].celulas[2]).toMatchObject({ semEquipe: true })
    expect(s.vans[0].celulas[4]).toBeNull()
    expect(s.dias.map((d) => d.livres)).toEqual([null, 7, 10, 14, null, 14]) // passar do limite não vira vaga negativa
    expect(s.dias[4].folga).toBe('Natal')
  })
  it('vagas: feriado nacional não conta como dia vazio, mas a ocupação aparece; municipal e meio expediente contam', () => {
    const s = vagasDaSemana({
      datas: diasDaSemana('2026-12-21'), hoje: '2026-12-21', limite: 10, pesos: new Map(), vans: [{ id: 'a', nome: 'Van 1' }], escala: [],
      atendimentos: [at('2026-12-25', 'a', [['p1', 'banho']])],
      feriados: [{ data: '2026-12-25', nome: 'Natal', abrangencia: 'nacional' }, { data: '2026-12-24', nome: 'Véspera', abrangencia: 'nacional', meio_expediente: true }, { data: '2026-12-23', nome: 'Cidade', abrangencia: 'municipal' }],
    })
    expect(s.dias.map((d) => d.feriado)).toEqual([null, null, null, null, 'Natal', null])
    expect(s.dias.map((d) => d.livres)).toEqual([10, 10, 10, 10, null, 10])
    expect(s.vans[0].celulas[4]).toMatchObject({ carga: 1, limite: 10 })
  })
  it('vagas: meio expediente da empresa corta cada van pela metade; livres soma as vans (Thábata 23/12)', () => {
    const s = vagasDaSemana({
      datas: diasDaSemana('2026-12-21'), hoje: '2026-12-21', limite: 10, pesos: new Map(), vans: [{ id: 'a', nome: 'Van 1' }, { id: 'b', nome: 'Van 2', limite_pets: 10 }],
      escala: [], atendimentos: [], feriados: [{ data: '2026-12-24', nome: 'Véspera', abrangencia: 'empresa', meio_expediente: true }],
    })
    expect(s.vans.map((v) => v.celulas[3]?.limite)).toEqual([5, 5])
    expect(s.dias.map((d) => d.livres)).toEqual([20, 20, 20, 10, 20, 20])
    expect(s.dias.map((d) => d.meio)).toEqual([false, false, false, true, false, false])
  })
  it('top serviços só do que foi feito; adiantado não é cancelado', () => {
    const l = [
      at('2026-12-21', 'a', [['p1', 'Banho', true], ['p1', 'Tosa', false]], 'finalizado'), at('2026-12-22', 'a', [['p2', 'Banho', true], ['p2', 'Hidratação', true]], 'finalizado'),
      at('2026-12-23', 'a', [['p3', 'Banho']]),
      at('2026-12-23', 'a', [], 'cancelado', 'Viagem do cliente'), at('2026-12-23', 'a', [], 'cancelado'), at('2026-12-23', 'a', [], 'cancelado', 'Adiantado para 21/12'),
      { ...at('2026-12-24', 'a', [], 'cancelado'), cancelado_no_dia: false }, // tirado antes do dia
    ]
    expect(topServicos(l)).toEqual([{ nome: 'Banho', n: 2 }, { nome: 'Hidratação', n: 1 }])
    expect(canceladosDaSemana(l)).toEqual({ total: 2, texto: '1 cancelado por imprevisto · 1 por viagem' })
  })
  it('faturado: compara até o mesmo dia da semana, mesmo virando o mês', () => {
    const metas = [
      meta('2026-12-01', [['2026-12-21', 100, null], ['2026-12-22', 50, null], ['2026-12-24', 500, null], ['2026-12-28', 90, null], ['2026-12-29', 90, null]]),
      meta('2027-01-01', [['2027-01-02', 1000, null]]),
    ]
    expect(faturadoSemana(metas, '2026-12-28', '2026-12-29')).toEqual({ atual: 180, passadaAteAqui: 150, passada: 650 })
    expect(faturadoSemana(metas, '2026-12-28', '2027-01-02').atual).toBe(1180)
  })
})
