import { describe, expect, it } from 'vitest'
import { horarioDaParada, lerRestricao, ordemSugerida, sugerirTrocas } from './ordemDia'

const pesos = new Map([['banho', 0], ['tosa', 1]])
let n = 0
function atd(p: {
  van?: string; nome: string; cond?: string; complexo?: string; bairro?: string; ordem?: number; situacao?: 'agendado' | 'em_andamento' | 'finalizado' | 'cancelado'
  ini?: string; fim?: string; restricao?: string; servico?: string
}) {
  n++
  return {
    id: p.nome, van_id: p.van ?? 'v1', ordem: p.ordem ?? n, situacao: p.situacao ?? 'agendado',
    janela_inicio: p.ini ?? null, janela_fim: p.fim ?? null,
    itens: [{ id: `i${n}`, origem: 'agendado' as const, pet: { id: `p${n}`, nome: 'Rex', porte: 'M' }, servico: { id: p.servico ?? 'banho', nome: 'Banho' } }],
    cliente: {
      nome: p.nome, bairro: p.bairro ?? null, restricao_horario: p.restricao ?? null,
      condominio: p.cond ? { id: p.cond, nome: p.cond, bairro: p.bairro ?? null, cidade: null, complexo: p.complexo ?? null } : null,
    },
  }
}

describe('restrição de horário', () => {
  it('lê "a partir das 13h" e "pronto até 11h30"', () => {
    expect(lerRestricao('Só a partir das 13h')).toEqual({ desde: 780, ate: null })
    expect(lerRestricao('pronto até 11h30')).toEqual({ desde: null, ate: 690 })
    expect(lerRestricao('ligar antes')).toEqual({ desde: null, ate: null })
  })
  it('junta com a janela do atendimento (vale a mais apertada)', () => {
    expect(horarioDaParada(atd({ nome: 'x', ini: '09:00', fim: '12:00', restricao: 'pronto até 11h' }))).toEqual({ desde: 540, ate: 660 })
  })
})

describe('ordemSugerida', () => {
  it('agrupa o mesmo condomínio e o mesmo bairro e respeita o prazo', () => {
    const lista = [
      atd({ nome: 'Ana', cond: 'domo', bairro: 'Jardim', ordem: 1 }),
      atd({ nome: 'Bia', bairro: 'Centro', ordem: 2 }),
      atd({ nome: 'Caio', cond: 'domo', bairro: 'Jardim', ordem: 3 }),
      atd({ nome: 'Duda', bairro: 'Centro', ordem: 4, fim: '10:00' }),
      atd({ nome: 'Eva', cond: 'outro', bairro: 'Jardim', ordem: 5 }),
    ]
    expect(ordemSugerida(lista)).toEqual(['Duda', 'Bia', 'Ana', 'Caio', 'Eva'])
  })
  it('o que já começou fica no topo; "a partir das 13h" vai depois no grupo', () => {
    const lista = [
      atd({ nome: 'Ana', cond: 'domo', ordem: 1, restricao: 'a partir das 13h' }),
      atd({ nome: 'Bia', cond: 'domo', ordem: 2 }),
      atd({ nome: 'Caio', ordem: 3, situacao: 'finalizado' }),
    ]
    expect(ordemSugerida(lista)).toEqual(['Caio', 'Bia', 'Ana'])
  })
})

describe('sugerirTrocas', () => {
  const vans = [{ id: 'v1', nome: 'Van 1' }, { id: 'v2', nome: 'Van 2' }, { id: 'v3', nome: 'Van 3' }]

  it('sugere passar quem está sozinho para a van que já vai ao mesmo condomínio, com vaga e equipe', () => {
    const r = sugerirTrocas({
      vans,
      atendimentos: [
        atd({ van: 'v1', nome: 'Ana', cond: 'domo', bairro: 'Jardim' }),
        atd({ van: 'v1', nome: 'Bia', bairro: 'Centro' }),
        atd({ van: 'v2', nome: 'Caio', cond: 'domo', bairro: 'Jardim' }),
        atd({ van: 'v3', nome: 'Duda', cond: 'domo', bairro: 'Jardim' }),
      ],
      escala: [{ van_id: 'v1' }, { van_id: 'v2' }], // Van 3 sem equipe
      limite: 10,
      pesos,
    })
    // Ana → Van 2, Caio → Van 1 (ambos sozinhos) e Duda → Van 2, a mais vazia (a Van 3 está sem equipe e não recebe ninguém)
    expect(r.map((t) => `${t.atendimentoId}>${t.paraVan}`).sort()).toEqual(['Ana>v2', 'Caio>v1', 'Duda>v2'])
    expect(r.find((t) => t.atendimentoId === 'Ana')).toMatchObject({ paraVan: 'v2', posicaoNaTela: 2, motivo: 'Van 2 já vai ao mesmo condomínio', cargaDepois: 2 })
  })

  it('não passa do limite nem mexe em quem já está junto ou já começou', () => {
    const r = sugerirTrocas({
      vans,
      atendimentos: [
        atd({ van: 'v1', nome: 'Ana', cond: 'domo', servico: 'tosa' }),
        atd({ van: 'v2', nome: 'Caio', cond: 'domo', servico: 'tosa' }),
        atd({ van: 'v2', nome: 'Eva', cond: 'domo', situacao: 'em_andamento' }),
      ],
      escala: [],
      limite: 4,
      pesos,
    })
    // Ana (2) na Van 2 (3) passaria de 4; Caio já está junto com a Eva; a Eva já começou
    expect(r).toEqual([])
  })
})
