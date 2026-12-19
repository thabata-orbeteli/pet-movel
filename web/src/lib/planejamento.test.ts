import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  agruparPorVan, andamento, avisosDoDia, descreverCliente, diaSemTrabalho, descreverItens, emAlerta, formatarJanela, HORARIOS_JANELA,
  motivoAlerta, moverLocal, numerarParadas, posicaoNoBanco, semanaCiclo, somarDias, tituloDia, totalPets, validarJanela,
  type AtendimentoDia, type ClienteDia,
} from './planejamento'

const swiss = { id: 'c-swiss', nome: 'Swiss Park', bairro: 'Centro', cidade: 'São Bernardo do Campo' }
const cli = (c: Partial<ClienteDia> = {}): ClienteDia => ({
  id: 'cli', nome: 'Priscila', torre: 'L', apto: '622', rua: null, numero: null, bairro: null, cidade: null,
  restricao_horario: null, condominio: swiss, ...c,
})
let seq = 0
const at = (a: Partial<AtendimentoDia> = {}): AtendimentoDia => ({
  id: `a${++seq}`, data: '2026-12-01', van_id: 'v1', ordem: seq, situacao: 'agendado', janela_inicio: null, janela_fim: null,
  origem: 'projetado', alterado_manualmente: false, hora_no_local: null, hora_iniciado: null, hora_finalizado: null,
  hora_entregue: null, alerta_motivo: null, alerta_em: null, recado_equipe: null, conflito_conferir: false,
  frequencia: 'semanal', cliente: cli(), itens: [], ...a,
})
const item = (pet: string, servico: string, porte = 'P') => ({
  id: `${pet}-${servico}`, origem: 'agendado' as const, pet: { id: pet, nome: pet, porte }, servico: { id: servico, nome: servico },
})

describe('datas', () => {
  it('título do dia e soma de dias', () => {
    expect(tituloDia('2026-12-01')).toBe('Terça, 1 de dezembro')
    expect(somarDias('2026-12-31', 1)).toBe('2027-01-01')
    expect(somarDias('2026-03-01', -1)).toBe('2026-02-28')
  })
  it('semana do ciclo igual à do banco', () => {
    expect(semanaCiclo('2026-11-30')).toBe('D')
    expect(semanaCiclo('2026-12-05')).toBe('D')
    expect(semanaCiclo('2026-12-07')).toBe('A')
    expect(semanaCiclo('2026-12-15')).toBe('B')
    expect(semanaCiclo('2026-03-02')).toBe('A')
    expect(semanaCiclo('2026-11-29')).toBe('C') // domingo é da semana que começou na segunda anterior
  })
  it('janela', () => {
    expect(formatarJanela('09:00:00', '10:00:00')).toBe('9h–10h')
    expect(formatarJanela('13:30:00', '15:00:00')).toBe('13h30–15h')
    expect(formatarJanela(null, null)).toBeNull()
    expect(HORARIOS_JANELA[0]).toBe('08:00')
    expect(HORARIOS_JANELA.at(-1)).toBe('17:00')
    expect(HORARIOS_JANELA).toHaveLength(19)
    expect(validarJanela(null, null)).toBeNull()
    expect(validarJanela('09:00', null)).toMatch(/início e o fim/)
    expect(validarJanela('10:00', '09:30')).toMatch(/depois do início/)
    expect(validarJanela('09:00', '09:30')).toBeNull()
  })
})

describe('descrições', () => {
  it('cliente de condomínio e de casa', () => {
    expect(descreverCliente(cli())).toBe('Swiss Park L 622 · Priscila')
    expect(descreverCliente(cli({ torre: null, apto: '34', condominio: { ...swiss, nome: 'Ed. Bela Vista' } }))).toBe('Ed. Bela Vista 34 · Priscila')
    expect(descreverCliente(cli({ nome: 'Márcia', condominio: null, bairro: 'Vila Assunção', rua: 'Rua A', numero: '10' }))).toBe('Vila Assunção · Márcia')
    expect(descreverCliente(cli({ nome: 'Márcia', condominio: null, rua: 'Rua A', numero: '10' }))).toBe('Rua A, 10 · Márcia')
    expect(descreverCliente(cli({ nome: 'Márcia', condominio: null }))).toBe('Márcia')
  })
  it('pets e serviços agrupados por pet', () => {
    expect(descreverItens([item('Thor', 'Banho'), item('Lulu', 'Banho'), item('Thor', 'Tosa')])).toBe('Thor (P): Banho, Tosa · Lulu (P): Banho')
    expect(descreverItens([{ ...item('Bob', 'Hidratação', 'G'), origem: 'a_mais' }])).toBe('Bob (G): Hidratação (a mais)')
  })
})

describe('listas por van', () => {
  it('agrupa por van em ordem, cancelados no fim', () => {
    const a = at({ van_id: 'v1', ordem: 2 })
    const b = at({ van_id: 'v1', ordem: 1, situacao: 'cancelado' })
    const c = at({ van_id: 'v1', ordem: 3 })
    const d = at({ van_id: 'v2', ordem: 1 })
    const g = agruparPorVan([{ id: 'v1', nome: 'Van 1' }, { id: 'v2', nome: 'Van 2' }, { id: 'v3', nome: 'Van 3' }], [c, d, a, b])
    expect(g.map((x) => x.atendimentos.map((y) => y.id))).toEqual([[a.id, c.id, b.id], [d.id], []])
  })

  it('paradas: mesmo condomínio seguido é uma parada; casa não agrupa; cancelado não conta', () => {
    const outro = { ...swiss, id: 'c-outro', nome: 'Atlântico' }
    const l = [
      at({ ordem: 1 }), at({ ordem: 2 }),
      at({ ordem: 3, cliente: cli({ condominio: outro }) }),
      at({ ordem: 4, cliente: cli({ condominio: null }) }), at({ ordem: 5, cliente: cli({ condominio: null }) }),
      at({ ordem: 6 }),
      at({ ordem: 7, situacao: 'cancelado' }),
    ]
    expect([...numerarParadas(l).values()]).toEqual([1, 1, 2, 3, 4, 5])
    expect(numerarParadas(l).has(l[6].id)).toBe(false)
  })

  it('total de pets distintos, sem cancelados', () => {
    const l = [
      at({ itens: [item('Thor', 'Banho'), item('Thor', 'Tosa'), item('Lulu', 'Banho')] }),
      at({ itens: [item('Bob', 'Banho')], situacao: 'cancelado' }),
    ]
    expect(totalPets(l)).toBe(2)
  })

  it('pet desmarcado na finalização não conta e aparece como não feito (João: 3 cães, só 1 feito)', () => {
    const l = [at({ situacao: 'finalizado', itens: [
      { ...item('Rex', 'Banho'), feito: true },
      { ...item('Bob', 'Banho'), feito: false },
      { ...item('Mel', 'Banho'), feito: false },
    ] })]
    expect(totalPets(l)).toBe(1)
    expect(descreverItens(l[0].itens)).toBe('Rex (P): Banho · Bob (P): Banho (não feito) · Mel (P): Banho (não feito)')
    // agendado (feito nulo) conta
    expect(totalPets([at({ itens: [{ ...item('Rex', 'Banho'), feito: null }, item('Bob', 'Banho')] })])).toBe(2)
  })

  it('posição no banco pula os cancelados que estão no meio da ordem', () => {
    const a = at({ id: 'a', ordem: 1 })
    const x = at({ id: 'x', ordem: 2, situacao: 'cancelado' })
    const b = at({ id: 'b', ordem: 3 })
    const c = at({ id: 'c', ordem: 4 })
    const l = [a, x, b, c]
    expect(posicaoNoBanco(l, 'a', 2)).toBe(3) // depois de b, antes de c (lista sem a: x, b, c)
    expect(posicaoNoBanco(l, 'c', 1)).toBe(1)
    expect(posicaoNoBanco(l, 'c', 2)).toBe(3) // antes de b
    expect(posicaoNoBanco(l, 'a', 9)).toBe(4) // fim
    expect(posicaoNoBanco([], 'z', 1)).toBe(1)
    expect(posicaoNoBanco([x], 'z', 1)).toBe(1)
  })

  it('move localmente e renumera origem e destino', () => {
    const a = at({ id: 'a', van_id: 'v1', ordem: 1 })
    const b = at({ id: 'b', van_id: 'v1', ordem: 2 })
    const c = at({ id: 'c', van_id: 'v2', ordem: 5 })
    const r = moverLocal([a, b, c], 'a', 'v2', 1)
    expect(r.map((x) => [x.id, x.van_id, x.ordem])).toEqual([['a', 'v2', 1], ['b', 'v1', 1], ['c', 'v2', 2]])
    const s = moverLocal([a, b, c], 'a', 'v1', 2)
    expect(s.map((x) => [x.id, x.ordem])).toEqual([['a', 2], ['b', 1], ['c', 5]])
  })
})

describe('andamento e alerta', () => {
  it('andamento pelas horas', () => {
    expect(andamento(at()).etapa).toBe('agendado')
    expect(andamento(at({ hora_no_local: '2026-12-01T12:00:00Z' })).etapa).toBe('no_local')
    expect(andamento(at({ hora_no_local: 'x', hora_iniciado: '2026-12-01T12:10:00Z' }))).toEqual({ etapa: 'iniciado', hora: '2026-12-01T12:10:00Z' })
    expect(andamento(at({ hora_finalizado: 'f', situacao: 'finalizado' })).etapa).toBe('finalizado')
    expect(andamento(at({ hora_finalizado: 'f', hora_entregue: 'e', situacao: 'finalizado' })).etapa).toBe('entregue')
    expect(andamento(at({ situacao: 'cancelado' })).etapa).toBe('cancelado')
  })
  it('alerta até um toque posterior neste ou noutro atendimento da van', () => {
    const a = at({ hora_no_local: '2026-12-01T12:00:00Z', alerta_em: '2026-12-01T12:10:00Z' })
    expect(emAlerta(a, [a])).toBe(true)
    const iniciou = { ...a, hora_iniciado: '2026-12-01T12:12:00Z' }
    expect(emAlerta(iniciou, [iniciou])).toBe(false)
    const proximo = at({ hora_no_local: '2026-12-01T12:30:00Z' })
    expect(emAlerta(a, [a, proximo])).toBe(false)
    const anterior = at({ hora_entregue: '2026-12-01T11:00:00Z' })
    expect(emAlerta(a, [anterior, a])).toBe(true)
    expect(emAlerta(at(), [])).toBe(false)
    expect(emAlerta({ ...a, situacao: 'cancelado' }, [a])).toBe(false)
  })
})

describe('avisos do dia', () => {
  const vans = [{ id: 'v1', nome: 'Van 1' }, { id: 'v2', nome: 'Van 2' }]
  const base = {
    vans,
    atendimentos: [at({ van_id: 'v1' })],
    escala: [
      { id: 'e1', van_id: 'v1', prestador_id: 'p1', funcao: 'motorista' as const, confirmado_em: null },
      { id: 'e2', van_id: 'v1', prestador_id: 'p2', funcao: 'tosador' as const, confirmado_em: null },
    ],
    prestadores: [{ id: 'p1', nome: 'Rubens', funcao: 'motorista' as const }, { id: 'p2', nome: 'Leonardo', funcao: 'tosador' as const }],
    disponibilidade: [],
    feriados: [],
  }

  it('sem avisos quando está tudo certo (van sem atendimento não precisa de escala)', () => {
    expect(avisosDoDia(base)).toEqual([])
  })

  it('dia da empresa: sem expediente e meio expediente (U51)', () => {
    const r = avisosDoDia({ ...base, feriados: [
      { id: 'e1', nome: 'Véspera de Natal', abrangencia: 'empresa', cidade: null, meio_expediente: true },
      { id: 'e2', nome: 'Folga', abrangencia: 'empresa', cidade: null, meio_expediente: false },
    ] })
    expect(r.map((a) => a.texto)).toEqual(['Meio expediente: Véspera de Natal.', 'Sem expediente: Folga.'])
  })
  it('feriado nacional e estadual sempre', () => {
    const r = avisosDoDia({ ...base, feriados: [
      { id: 'f1', nome: 'Natal', abrangencia: 'nacional', cidade: null },
      { id: 'f2', nome: 'Revolução Constitucionalista', abrangencia: 'estadual', cidade: null },
    ] })
    expect(r.map((x) => x.texto)).toEqual(['Feriado nacional: Natal.', 'Feriado estadual: Revolução Constitucionalista.'])
  })

  it('feriado municipal só se tem parada na cidade, sem acento e sem maiúsculas', () => {
    const fer = { id: 'f', nome: 'Aniversário', abrangencia: 'municipal' as const, cidade: 'SAO BERNARDO DO CAMPO' }
    expect(avisosDoDia({ ...base, feriados: [fer] })[0].texto).toBe('Feriado em SAO BERNARDO DO CAMPO: Aniversário. Tem parada lá (Van 1).')
    expect(avisosDoDia({ ...base, feriados: [{ ...fer, cidade: 'Santo André' }] })).toEqual([])
    const casa = at({ cliente: cli({ condominio: null, cidade: 'santo andre' }) })
    expect(avisosDoDia({ ...base, atendimentos: [casa], feriados: [{ ...fer, cidade: 'Santo André' }] })).toHaveLength(1)
    const cancelado = { ...casa, situacao: 'cancelado' as const }
    expect(avisosDoDia({ ...base, atendimentos: [base.atendimentos[0], cancelado], feriados: [{ ...fer, cidade: 'Santo André' }] })).toEqual([])
  })

  it('escalado que marcou "não vem"', () => {
    const r = avisosDoDia({ ...base, disponibilidade: [{ prestador_id: 'p2', vem: false, comentario: 'médico' }, { prestador_id: 'p1', vem: true, comentario: null }] })
    expect(r.map((x) => x.texto)).toEqual(['Leonardo está na escala da Van 1, mas marcou que não vem (médico).'])
  })

  it('van com atendimento sem motorista ou sem banho e tosa', () => {
    const r = avisosDoDia({ ...base, escala: [], atendimentos: [at({ van_id: 'v1' }), at({ van_id: 'v2' })] })
    expect(r.map((x) => x.texto)).toEqual([
      'Van 1 está sem motorista e sem profissional.',
      'Van 2 está sem motorista e sem profissional.',
    ])
    expect(avisosDoDia({ ...base, escala: [base.escala[0]] }).map((x) => x.texto)).toEqual(['Van 1 está sem profissional.'])
  })
})

describe('alerta de espera no planejamento ao vivo (T32)', () => {
  const base = (id: string, ordem: number, extra: Partial<AtendimentoDia> = {}): AtendimentoDia => ({
    id, data: '2026-12-03', van_id: 'v1', ordem, situacao: 'em_andamento', janela_inicio: null, janela_fim: null,
    origem: 'projetado', alterado_manualmente: false, hora_no_local: null, hora_iniciado: null, hora_finalizado: null,
    hora_entregue: null, alerta_motivo: null, alerta_em: null, recado_equipe: null, conflito_conferir: false,
    frequencia: 'semanal', itens: [],
    cliente: { id: 'c', nome: 'C', torre: null, apto: null, rua: null, numero: null, bairro: null, cidade: null, restricao_horario: null, condominio: null },
    ...extra,
  })
  const t = (hhmm: string) => `2026-12-03T${hhmm}:00Z`
  const ms = (hhmm: string) => new Date(t(hhmm)).getTime()

  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date(t('12:00'))) })
  afterEach(() => { vi.useRealTimers() })

  it('No local sem Iniciado acende só depois dos minutos do Carlos', () => {
    const a = base('a', 1, { hora_no_local: t('11:52') })
    expect(motivoAlerta(a, [a], 10, Date.now())).toBeNull()
    vi.advanceTimersByTime(2 * 60_000)
    expect(motivoAlerta(a, [a], 10, Date.now())).toBe('cliente não trouxe o pet há 10 min')
    expect(motivoAlerta(a, [a], 15, Date.now())).toBeNull()
  })

  it('Finalizado sem Entregue não acende alerta por tempo (Thábata 18/12)', () => {
    const a = base('a', 1, { hora_no_local: t('11:00'), hora_iniciado: t('11:05'), hora_finalizado: t('11:40'), situacao: 'finalizado' })
    expect(motivoAlerta(a, [a], 10, ms('12:00'))).toBeNull()
    // finalizado pelo Carlos (sem toque da van) também não
    const b = base('b', 1, { hora_no_local: t('11:00'), situacao: 'finalizado' })
    expect(motivoAlerta(b, [b], 10, ms('12:00'))).toBeNull()
  })

  it('Finalizado com "Avisar o Carlos" da equipe ainda acende', () => {
    const a = base('a', 1, { hora_finalizado: t('11:40'), situacao: 'finalizado', alerta_em: t('11:55'), alerta_motivo: 'Cliente não veio buscar' })
    expect(motivoAlerta(a, [a], 10, ms('12:00'))).toBe('Cliente não veio buscar')
  })

  it('some quando a van toca o próximo atendimento', () => {
    const a = base('a', 1, { hora_no_local: t('11:30') })
    const b = base('b', 2, { hora_no_local: t('11:45') })
    expect(motivoAlerta(a, [a, b], 10, ms('12:00'))).toBeNull()
    expect(motivoAlerta(b, [a, b], 10, ms('12:00'))).toBe('cliente não trouxe o pet há 15 min')
  })

  it('"Avisar o Carlos" acende na hora, com o motivo da equipe; cancelado nunca acende', () => {
    const a = base('a', 1, { hora_no_local: t('11:58'), alerta_em: t('11:59'), alerta_motivo: 'Cliente não trouxe o pet' })
    expect(motivoAlerta(a, [a], 10, ms('12:00'))).toBe('Cliente não trouxe o pet')
    expect(motivoAlerta({ ...a, situacao: 'cancelado' }, [a], 10, ms('12:30'))).toBeNull()
  })

  it('dia passado abre sem alertas (nem por tempo, nem "Avisar o Carlos")', () => {
    const ontem = { data: '2026-12-02' }
    const espera = base('a', 1, { ...ontem, hora_no_local: '2026-12-02T20:00:00Z' })
    const avisou = base('b', 1, { ...ontem, hora_no_local: '2026-12-02T20:00:00Z', alerta_em: '2026-12-02T20:05:00Z', alerta_motivo: 'x' })
    expect(motivoAlerta(espera, [espera], 10, Date.now())).toBeNull()
    expect(motivoAlerta(avisou, [avisou], 10, Date.now())).toBeNull()
  })

  it('último do dia "No local" sem "Iniciado" some 2 h depois do toque', () => {
    const a = base('a', 1, { hora_no_local: t('10:01') })
    expect(motivoAlerta(a, [a], 10, Date.now())).toBe('cliente não trouxe o pet há 119 min')
    vi.advanceTimersByTime(60_000)
    expect(motivoAlerta(a, [a], 10, Date.now())).toBeNull()
  })

  it('hoje, dentro do prazo, continua acendendo; vale o dia de Brasília', () => {
    const a = base('a', 1, { hora_no_local: t('11:30') })
    expect(motivoAlerta(a, [a], 10, Date.now())).toBe('cliente não trouxe o pet há 30 min')
    // 01:30 UTC de 04/12 ainda é 03/12 em Brasília
    const noite = base('n', 1, { hora_no_local: '2026-12-04T01:00:00Z' })
    expect(motivoAlerta(noite, [noite], 10, new Date('2026-12-04T01:30:00Z').getTime())).toBe('cliente não trouxe o pet há 30 min')
  })

  it('a caminho aparece antes do No local', () => {
    expect(andamento(base('a', 1, { situacao: 'agendado', hora_a_caminho: t('11:50') }))).toEqual({ etapa: 'a_caminho', hora: t('11:50') })
    expect(andamento(base('a', 1, { hora_a_caminho: t('11:50'), hora_no_local: t('11:58') })).etapa).toBe('no_local')
  })
})

describe('alerta "Pode mandar descer" (U48)', () => {
  it('aparece com a hora até o No local, separado do alerta de espera', async () => {
    const { alertaMandarDescer } = await import('./planejamento')
    const a = { situacao: 'agendado', hora_no_local: null, hora_finalizado: null, hora_entregue: null, mandar_descer_em: '2026-12-03T13:32:00Z' } as never
    expect(alertaMandarDescer(a)).toBe('Pode mandar descer · 10:32')
    expect(alertaMandarDescer({ ...(a as object), hora_no_local: '2026-12-03T13:40:00Z' } as never)).toBeNull()
    expect(alertaMandarDescer({ ...(a as object), mandar_descer_em: null } as never)).toBeNull()
  })
})

describe('dia sem trabalho (Thábata 19/12)', () => {
  const folga = { id: 'f', nome: 'Pós Natal', abrangencia: 'empresa' as const, cidade: null, meio_expediente: false }
  it('dia da semana fora dos dias de trabalho, folga da empresa; meio expediente e feriado nacional trabalham', () => {
    expect(diaSemTrabalho('2026-12-20', undefined, [])).toBe('domingo')
    expect(diaSemTrabalho('2026-12-19', [1, 2, 3, 4, 5], [])).toBe('sábado')
    expect(diaSemTrabalho('2026-12-26', undefined, [folga])).toBe('Pós Natal')
    expect(diaSemTrabalho('2026-12-24', undefined, [{ ...folga, meio_expediente: true }])).toBeNull()
    expect(diaSemTrabalho('2026-12-25', undefined, [{ ...folga, abrangencia: 'nacional', nome: 'Natal' }])).toBeNull()
  })
})
