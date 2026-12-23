import { describe, expect, it } from 'vitest'
import {
  cabeMaisUm, cargaItens, chaveDupla, diaSemExpediente, limiteDoDia, montarVansNosDias, proximasDatas, proximidade, rotuloCarga, sugerirEncaixe, type Local, type VanNoDia,
} from './capacidade'

const pesos = new Map([['banho', 0], ['tosa', 1], ['desembolo', 0.6], ['hidratacao', 0]])
const L = (p: Partial<Local>): Local => ({ condominioId: null, complexo: null, bairro: null, cep: null, ...p })

describe('cargaItens (Tata 21/12)', () => {
  it('banho = 1; banho + tosa = 2; banho + desembolo = 1,6; banho + hidratação = 1', () => {
    expect(cargaItens([{ pet: 'a', servico: 'banho' }], pesos)).toBe(1)
    expect(cargaItens([{ pet: 'a', servico: 'banho' }, { pet: 'a', servico: 'tosa' }], pesos)).toBe(2)
    expect(cargaItens([{ pet: 'a', servico: 'banho' }, { pet: 'a', servico: 'desembolo' }], pesos)).toBe(1.6)
    expect(cargaItens([{ pet: 'a', servico: 'banho' }, { pet: 'a', servico: 'hidratacao' }], pesos)).toBe(1)
  })
  it('soma por pet e ignora linha vazia', () => {
    expect(cargaItens([
      { pet: 'a', servico: 'banho' }, { pet: 'b', servico: 'tosa' }, { pet: null, servico: null },
    ], pesos)).toBe(3)
  })
})

describe('rotuloCarga', () => {
  it('"11 de 10" acima do limite; "9,6 de 10" dentro', () => {
    expect(rotuloCarga(11, 10)).toEqual({ texto: '11 de 10', acima: true })
    expect(rotuloCarga(9.6, 10)).toEqual({ texto: '9,6 de 10', acima: false })
    expect(rotuloCarga(10, 10).acima).toBe(false)
  })
})

describe('proximidade', () => {
  it('condomínio > complexo > bairro > CEP vizinho > lugar novo', () => {
    const cli = L({ condominioId: 'c1', complexo: 'Royale', bairro: 'Jardim', cep: '09010-100' })
    expect(proximidade(cli, L({ condominioId: 'c1' }))).toBe(0)
    expect(proximidade(cli, L({ condominioId: 'c2', complexo: 'royale ' }))).toBe(1)
    expect(proximidade(cli, L({ bairro: 'JARDIM' }))).toBe(2)
    expect(proximidade(cli, L({ cep: '09010200' }))).toBe(3)
    expect(proximidade(cli, L({ bairro: 'Centro', cep: '09500000' }))).toBe(4)
    expect(proximidade(L({}), L({}))).toBe(4)
  })
})

describe('sugerirEncaixe', () => {
  const op = (data: string, vanNome: string, carga: number, locais: Local[] = []): VanNoDia =>
    ({ data, vanId: vanNome, vanNome, carga, locais })
  const cli = L({ condominioId: 'domo', bairro: 'Jardim' })

  it('nunca passa do limite, prefere o mesmo condomínio e devolve no máximo 3', () => {
    const r = sugerirEncaixe([
      op('2026-12-22', 'Van 1', 9.5, [L({ condominioId: 'domo' })]), // não cabe 1
      op('2026-12-23', 'Van 2', 8, [L({ bairro: 'jardim' })]),
      op('2026-12-24', 'Van 1', 5, [L({ condominioId: 'domo' })]),
      op('2026-12-22', 'Van 3', 2),
      op('2026-12-22', 'Van 2', 3),
    ], cli, 1, 10)
    expect(r.map((s) => `${s.data} ${s.vanNome}`)).toEqual(['2026-12-24 Van 1', '2026-12-23 Van 2', '2026-12-22 Van 3'])
    expect(r[0]).toMatchObject({ motivo: 'já vai ao mesmo condomínio', cargaDepois: 6 })
    expect(r[1].motivo).toBe('já vai ao mesmo bairro')
  })

  it('cabe exatamente no limite', () => {
    expect(sugerirEncaixe([op('2026-12-22', 'Van 1', 8)], cli, 2, 10)).toHaveLength(1)
    expect(sugerirEncaixe([op('2026-12-22', 'Van 1', 8.1)], cli, 2, 10)).toHaveLength(0)
  })
})

describe('dias e vans', () => {
  it('sem expediente: fora dos dias de trabalho ou folga da empresa (meio expediente trabalha)', () => {
    expect(diaSemExpediente('2026-12-27', [1, 2, 3, 4, 5, 6], [])).toBe(true) // domingo
    expect(diaSemExpediente('2026-12-22', null, [])).toBe(false)
    expect(diaSemExpediente('2026-12-24', null, [{ data: '2026-12-24', abrangencia: 'empresa', meio_expediente: true }])).toBe(false)
    expect(diaSemExpediente('2026-12-25', null, [{ data: '2026-12-25', abrangencia: 'empresa', meio_expediente: false }])).toBe(true)
    expect(diaSemExpediente('2026-12-25', null, [{ data: '2026-12-25', abrangencia: 'nacional' }])).toBe(false)
  })

  it('carga por van e dia; dia com escala só vê as vans com equipe; cancelado não conta', () => {
    const r = montarVansNosDias({
      datas: proximasDatas('2026-12-26', 3), // sáb, dom, seg
      vans: [{ id: 'v1', nome: 'Van 1' }, { id: 'v2', nome: 'Van 2' }],
      atendimentos: [
        { data: '2026-12-26', van_id: 'v1', situacao: 'agendado', local: L({ bairro: 'X' }), itens: [{ pet: 'a', servico: 'tosa' }] },
        { data: '2026-12-26', van_id: 'v1', situacao: 'cancelado', local: L({}), itens: [{ pet: 'b', servico: 'banho' }] },
        { data: '2026-12-28', van_id: 'v2', situacao: 'agendado', local: L({}), itens: [{ pet: 'c', servico: 'banho' }] },
      ],
      escala: [{ data: '2026-12-28', van_id: 'v2' }],
      feriados: [{ data: '2026-12-26', abrangencia: 'empresa', meio_expediente: true }],
      pesos,
      limite: 10,
    })
    expect(r.map((o) => o.limite)).toEqual([5, 5, 10]) // meio expediente: metade (Thábata 23/12)
    expect(r.map((o) => `${o.data} ${o.vanNome} ${o.carga}`)).toEqual([
      '2026-12-26 Van 1 2', '2026-12-26 Van 2 0', '2026-12-28 Van 2 1',
    ])
    expect(r[0].locais).toHaveLength(1)
  })
})

describe('expediente (Thábata 23/12)', () => {
  it('feriado nacional só fecha quando o Carlos diz que não trabalha', () => {
    const natal = (trabalha: boolean | null) => diaSemExpediente('2026-12-25', null, [{ data: '2026-12-25', abrangencia: 'nacional', trabalha }])
    expect([natal(null), natal(true), natal(false)]).toEqual([false, false, true])
  })
  it('metade do limite, para baixo', () => {
    expect([limiteDoDia(10, true), limiteDoDia(9, true), limiteDoDia(1, true), limiteDoDia(10, false)]).toEqual([5, 4, 1, 10])
  })
})

describe('U90: dupla e "cabe mais 1"', () => {
  it('chave da dupla: ids da escala da van em ordem', () => {
    expect(chaveDupla([{ van_id: 'v1', prestador_id: 'b' }, { van_id: 'v1', prestador_id: 'a' }, { van_id: 'v2', prestador_id: 'c' }], 'v1')).toBe('a,b')
    expect(chaveDupla([], 'v1')).toBeNull()
  })
  it('só quando a van chegou ao limite e a dupla costuma render mais', () => {
    expect(cabeMaisUm(15, 15, 17)).toBe(true)
    expect(cabeMaisUm(12, 15, 17)).toBe(false) // ainda cabe pelo limite normal
    expect(cabeMaisUm(15, 15, 15.5)).toBe(false)
    expect(cabeMaisUm(15, 15, null)).toBe(false)
  })
  it('limite próprio da van vale na sugestão', () => {
    const r = sugerirEncaixe([{ data: '2026-12-22', vanId: 'v1', vanNome: 'Van 1', carga: 8, locais: [], limite: 8 }], L({}), 1, 15)
    expect(r).toEqual([])
  })
})
