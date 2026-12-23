import { describe, expect, it } from 'vitest'
import { montarEscala, opcoesDoLugar, previstoSemana, type DadosEscalaSemana, type PessoaEscala } from './escalaSemana'

const p = (id: string, funcao: PessoaEscala['funcao'], dias: number[], extra: Partial<PessoaEscala> = {}): PessoaEscala => ({
  id, nome: id, ativo: true, funcao, funcoes: null, sem_custo: false, forma_pagamento: 'diaria', dias_costume: dias,
  valores: [{ valor: 100, vigencia_inicio: '2026-01-01' }], ...extra,
})
// segunda 14/12/2026
const base: DadosEscalaSemana = {
  segunda: '2026-12-14',
  vans: [{ id: 'v1', nome: 'Van 1' }, { id: 'v2', nome: 'Van 2' }],
  pessoas: [p('Mot', 'motorista', [1, 2, 3, 4, 5, 6]), p('Bia', 'banhista', [2, 4]), p('Free', 'tosador', []), p('Saiu', 'banhista', [1, 2], { ativo: false })],
  escala: [{ data: '2026-12-15', van_id: 'v1', prestador_id: 'Mot', funcao: 'motorista' }],
  disponibilidade: [{ data: '2026-12-17', prestador_id: 'Bia', vem: false, comentario: 'folga' }, { data: '2026-12-16', prestador_id: 'Free', vem: true, comentario: null }],
  feriados: [{ id: 'f', data: '2026-12-18', nome: 'Feriado', abrangencia: 'nacional', cidade: null }, { id: 'g', data: '2026-12-19', nome: 'Folga geral', abrangencia: 'empresa', cidade: null }],
  diasTrabalho: null,
}

describe('montarEscala', () => {
  const { dias, linhas } = montarEscala(base, '2026-12-15')
  const livres = (i: number) => dias[i].livres.map((x) => x.id)
  it('Vêm hoje: dias de costume ou marcou que vem, sem quem já está numa van, faltou ou está inativo', () => {
    expect([0, 1, 2, 3].map(livres)).toEqual([['Mot'], ['Bia'], ['Mot', 'Free'], ['Mot']])
    expect(dias[3].faltas).toEqual([{ pessoa: base.pessoas[1], motivo: 'folga' }])
  })
  it('van sem dupla fica vermelha só de hoje em diante, fora de folga e feriado', () => {
    expect(linhas[0].celulas.map((c) => c.incompleta)).toEqual([false, true, true, true, false, false])
    expect(linhas[0].celulas[1].lugares.map((l) => l.pessoa?.id ?? null)).toEqual(['Mot', null])
    expect([dias[4].feriado, dias[4].folga, dias[5].folga]).toEqual(['Feriado', null, 'Folga geral'])
  })
})

it('opções do lugar: quem vem, quem não tem dia de costume, quem está noutra van e, no fim, quem não vem', () => {
  const d = { ...base, pessoas: [...base.pessoas, p('Rita', 'banhista', [4]), p('Lia', 'banhista', [4])], escala: [{ data: '2026-12-17', van_id: 'v2', prestador_id: 'Lia', funcao: 'banhista' as const }] }
  expect(opcoesDoLugar(d, '2026-12-17', 'v1', 'banho').map((o) => `${o.pessoa.id}: ${o.detalhe}`))
    .toEqual(['Rita: vem hoje', 'Free: tosador', 'Lia: está na Van 2', 'Bia: não vem (folga)'])
})

it('previsto: diária vigente em cada dia; por hora sem valor; sem custo fora', () => {
  const na = (id: string, ...datas: string[]) => datas.map((data) => ({ data, van_id: 'v1', prestador_id: id, funcao: 'motorista' as const }))
  const r = previstoSemana({
    ...base,
    pessoas: [
      p('Mot', 'motorista', [], { valores: [{ valor: 100, vigencia_inicio: '2026-01-01' }, { valor: 150, vigencia_inicio: '2026-12-16' }] }),
      p('Hora', 'motorista', [], { forma_pagamento: 'hora' }), p('Dono', 'motorista', [], { sem_custo: true }), p('Novo', 'motorista', [], { valores: [] }),
    ],
    escala: [...na('Mot', '2026-12-15', '2026-12-16'), ...na('Hora', '2026-12-14'), ...na('Dono', '2026-12-17'), ...na('Novo', '2026-12-18')],
  })
  expect(r.map((x) => [x.pessoa.id, x.dias, x.total, x.porHora, x.semValor])).toEqual([['Mot', 2, 250, false, false], ['Hora', 1, 0, true, false], ['Novo', 1, 0, false, true]])
})
