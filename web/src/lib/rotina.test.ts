import { describe, expect, it } from 'vitest'
import { aplicarPendentesRotina, historico, itensDoDia, ocorre, textoAtrasada, textoFrequencia, ultimaOcorrencia, type RegistroRotina, type TarefaRotina } from './rotina'

// 09/12/2026 é quarta-feira
const lixo: TarefaRotina = { id: 't1', nome: 'Tirar o lixo', vanId: null, diasSemana: [1, 3, 5], aCadaDias: null, dataInicio: '2026-11-01', ativo: true }
const pneu: TarefaRotina = { id: 't2', nome: 'Pretinho no pneu', vanId: 'v1', diasSemana: null, aCadaDias: 15, dataInicio: '2026-11-20', ativo: true }
const reg = (r: Partial<RegistroRotina>): RegistroRotina => ({
  id: 'r', tarefaId: 't1', vanId: 'v1', data: '2026-12-09', feito: true, quem: 'a', quemNome: 'Angélica', comentario: null, hora: '2026-12-09T13:00:00Z', ...r,
})

describe('ocorrências da rotina (U14)', () => {
  it('por dia da semana', () => {
    expect(ocorre(lixo, '2026-12-09')).toBe(true)   // quarta
    expect(ocorre(lixo, '2026-12-10')).toBe(false)  // quinta
    expect(ultimaOcorrencia(lixo, '2026-12-10')).toBe('2026-12-09')
    expect(ultimaOcorrencia(lixo, '2026-12-08')).toBe('2026-12-07') // segunda
    expect(ultimaOcorrencia({ ...lixo, dataInicio: '2026-12-10' }, '2026-12-10')).toBeNull()
    expect(textoFrequencia(lixo)).toBe('seg, qua, sex')
  })

  it('a cada N dias a partir de uma data', () => {
    expect(ocorre(pneu, '2026-12-05')).toBe(true)
    expect(ocorre(pneu, '2026-12-06')).toBe(false)
    expect(ocorre(pneu, '2026-11-05')).toBe(false)
    expect(ultimaOcorrencia(pneu, '2026-12-19')).toBe('2026-12-05')
    expect(ultimaOcorrencia(pneu, '2026-12-20')).toBe('2026-12-20')
    expect(textoFrequencia(pneu)).toBe('a cada 15 dias desde 20/11')
  })

  it('atrasada aparece até ser feita; a próxima ocorrência substitui', () => {
    // quinta: o lixo de quarta sem resposta fica "atrasada desde quarta"
    let itens = itensDoDia([lixo], [], 'v1', '2026-12-10')
    expect(itens).toMatchObject([{ data: '2026-12-09', atrasada: true, situacao: 'pendente' }])
    expect(textoAtrasada('2026-12-07', '2026-12-10')).toBe('atrasada desde segunda')
    expect(textoAtrasada('2026-12-09', '2026-12-10')).toBe('atrasada desde ontem')
    // "Não feito" não tira
    itens = itensDoDia([lixo], [reg({ feito: false })], 'v1', '2026-12-10')
    expect(itens[0].situacao).toBe('nao_fiz')
    // feita: some no dia seguinte
    expect(itensDoDia([lixo], [reg({})], 'v1', '2026-12-10')).toEqual([])
    // sexta: a de quarta foi substituída pela de sexta
    expect(itensDoDia([lixo], [], 'v1', '2026-12-11')).toMatchObject([{ data: '2026-12-11', atrasada: false }])
    // feita hoje: continua na lista como feita
    expect(itensDoDia([lixo], [reg({})], 'v1', '2026-12-09')).toMatchObject([{ situacao: 'feito' }])
  })

  it('só tarefas ativas da van (ou de todas)', () => {
    expect(itensDoDia([pneu, { ...lixo, ativo: false }], [], 'v2', '2026-12-09')).toEqual([])
    expect(itensDoDia([pneu], [], 'v1', '2026-12-09')).toMatchObject([{ data: '2026-12-05', atrasada: true }])
  })

  it('resposta ainda no celular entra na conta', () => {
    const lista = aplicarPendentesRotina([], [{ id: 'x', funcao: 'registrar_rotina', hora: '2026-12-09T14:00:00Z',
      args: { p_id: 'x', p_tarefa: 't1', p_data: '2026-12-09', p_feito: true, p_quem: 'a', p_comentario: null } }], () => 'Angélica', 'v1')
    expect(itensDoDia([lixo], lista, 'v1', '2026-12-09')[0]).toMatchObject({ situacao: 'feito', resposta: { quemNome: 'Angélica', aEnviar: true } })
  })

  it('histórico: cada ocorrência com a resposta ou "Sem resposta"', () => {
    const h = historico(lixo, [reg({}), reg({ id: 'r2', data: '2026-12-04', feito: false, comentario: 'Choveu' })], 'v1', '2026-12-04', '2026-12-09', '2026-12-09')
    expect(h.map((l) => [l.data, l.situacao, l.comentario])).toEqual([
      ['2026-12-09', 'Feito', ''], ['2026-12-07', 'Sem resposta', ''], ['2026-12-04', 'Não feito', 'Choveu'],
    ])
  })
})
