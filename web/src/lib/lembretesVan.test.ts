import { describe, expect, it } from 'vitest'
import { calcularLembretes, itensAntesDeIrEmbora, type EntradaLembretes } from './lembretesVan'
import type { ItemRotina } from './rotina'

const item = (situacao: ItemRotina['situacao']) => ({ situacao } as ItemRotina)
const at = (id: string, situacao: 'agendado' | 'finalizado' | 'cancelado' | 'em_andamento', ordem = 1, iniciado = situacao !== 'agendado') =>
  ({ id, ordem, situacao, hora_iniciado: iniciado ? '2026-12-21T16:00:00Z' : null, hora_finalizado: situacao === 'finalizado' ? '2026-12-21T17:00:00Z' : null })
const base: EntradaLembretes = { rotina: null, caixa: null, atendimentos: null, ponto: null, aEnviar: [] }
const pessoa = (id: string, na_escala = true) => ({ id, nome: id, na_escala })
const vazio = { entrada: null, saida_almoco: null, volta_almoco: null, saida: null }

describe('calcularLembretes', () => {
  it('Rotina conta o que não tem "Feito" (inclusive "Não feito")', () => {
    expect(calcularLembretes({ ...base, rotina: [item('pendente'), item('nao_fiz'), item('feito')] }).rotina).toBe(2)
  })

  it('Caixa: cobra em dia com atendimento até a equipe conferir', () => {
    const dia = { ...base, atendimentos: [at('a', 'agendado')] }
    expect(calcularLembretes(dia).caixa).toBe(true)
    expect(calcularLembretes({ ...dia, caixa: { fechado_em: null, equipe_conferiu_em: null } }).caixa).toBe(true)
    expect(calcularLembretes({ ...dia, caixa: { fechado_em: null, equipe_conferiu_em: '2026-12-21T20:00:00Z' } }).caixa).toBe(false)
    expect(calcularLembretes({ ...dia, caixa: { fechado_em: '2026-12-21T20:00:00Z', equipe_conferiu_em: null } }).caixa).toBe(false)
    // conferência guardada no celular, sem sinal
    expect(calcularLembretes({ ...dia, aEnviar: [{ funcao: 'conferir_caixa_van', args: {} }] }).caixa).toBe(false)
  })

  it('Caixa: não cobra em dia sem atendimento (ou só cancelados)', () => {
    expect(calcularLembretes(base).caixa).toBe(false)
    expect(calcularLembretes({ ...base, atendimentos: [at('a', 'cancelado')] }).caixa).toBe(false)
  })

  it('Ponto: quem está na escala e não marcou a Saída (contando o que está a enviar)', () => {
    const ponto = { pessoas: [pessoa('b'), pessoa('c'), pessoa('d', false)], hoje: { c: { ...vazio, saida: '2026-12-21T21:00:00Z' } } }
    expect(calcularLembretes({ ...base, ponto }).ponto).toBe(1)
    const saindo = [{ funcao: 'bater_ponto', args: { p_prestador: 'b', p_tipo: 'saida', p_hora_celular: '2026-12-21T21:05:00Z' } }]
    expect(calcularLembretes({ ...base, ponto, aEnviar: saindo }).ponto).toBe(0)
  })

  it('Ponto: com dados de outro dia não cobra', () => {
    expect(calcularLembretes({ ...base, ponto: { pessoas: [pessoa('b')], hoje: {}, antigo: true } }).ponto).toBe(0)
  })

  it('fim do dia: a equipe tocou Iniciar no último cliente do dia (pela ordem, fora os cancelados)', () => {
    const dia = (ultimo: ReturnType<typeof at>) => ({ ...base, atendimentos: [at('a', 'finalizado', 1), ultimo, at('c', 'cancelado', 3)] })
    expect(calcularLembretes(dia(at('b', 'agendado', 2))).fimDoDia).toBe(false)
    expect(calcularLembretes(dia(at('b', 'em_andamento', 2, false))).fimDoDia).toBe(false) // só "No local"
    expect(calcularLembretes(dia(at('b', 'em_andamento', 2))).fimDoDia).toBe(true)
    expect(calcularLembretes(dia(at('b', 'finalizado', 2))).fimDoDia).toBe(true)
    // Iniciar tocado sem sinal (ainda na fila)
    expect(calcularLembretes({ ...dia(at('b', 'agendado', 2)),
      aEnviar: [{ funcao: 'registrar_evento', args: { p_atendimento: 'b', p_tipo: 'iniciado' } }] }).fimDoDia).toBe(true)
    // iniciar um do meio não conta
    expect(calcularLembretes({ ...base, atendimentos: [at('a', 'em_andamento', 1), at('b', 'agendado', 2)] }).fimDoDia).toBe(false)
    expect(calcularLembretes({ ...base, atendimentos: [] }).fimDoDia).toBe(false)
  })
})

describe('itensAntesDeIrEmbora', () => {
  it('só no fim do dia, com o que falta', () => {
    expect(itensAntesDeIrEmbora({ rotina: 2, caixa: true, ponto: 1, fimDoDia: false })).toEqual([])
    expect(itensAntesDeIrEmbora({ rotina: 2, caixa: true, ponto: 1, fimDoDia: true }).map((i) => i.texto))
      .toEqual(['Conferir o caixa', 'Marcar a saída', '2 tarefas da rotina'])
    expect(itensAntesDeIrEmbora({ rotina: 0, caixa: false, ponto: 0, fimDoDia: true })).toEqual([])
  })
})
