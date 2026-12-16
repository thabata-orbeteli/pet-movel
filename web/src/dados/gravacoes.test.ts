import { beforeEach, describe, expect, it, vi } from 'vitest'

const rpc = vi.fn()
const from = vi.fn()
vi.mock('../lib/supabase', () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a), from: (...a: unknown[]) => from(...a) } }))

const { criarAvulso, moverAtendimento, mudarSituacao, salvarEscala } = await import('./planejamento')
const { encaixarFixo, encaixarUmaVez } = await import('./encaixe')

const itens = [{ pet_id: 'p1', servico_id: 's1' }]

beforeEach(() => {
  rpc.mockReset().mockResolvedValue({ data: 'novo-id', error: null })
  from.mockReset()
})

describe('gravações do planejamento: uma chamada só ao banco (R25)', () => {
  it('avulso', async () => {
    const id = await criarAvulso({ data: '2026-12-10', van_id: 'v1', cliente_id: 'c1', janela_inicio: null, janela_fim: null, itens })
    expect(id).toBe('novo-id')
    expect(rpc).toHaveBeenCalledWith('criar_atendimento', {
      p_dados: { data: '2026-12-10', van_id: 'v1', cliente_id: 'c1', janela_inicio: null, janela_fim: null, origem: 'manual' },
      p_itens: itens,
    })
  })

  it('encaixe só uma vez e fixo', async () => {
    await encaixarUmaVez({ id: 'pd1', cliente_id: 'c1' }, { data: '2026-12-10', van_id: 'v1', janela_inicio: null, janela_fim: null, itens })
    expect(rpc).toHaveBeenLastCalledWith('encaixar_pedido', {
      p_pedido: 'pd1', p_tipo: 'unica', p_dados: { data: '2026-12-10', van_id: 'v1', janela_inicio: null, janela_fim: null }, p_itens: itens,
    })
    await encaixarFixo({ id: 'pd2', cliente_id: 'c1' }, {
      frequencia: 'semanal', quinzena: null, semana_do_mes: null, dia_semana: 2, van_id: 'v1', posicao: 99,
      janela_inicio: null, janela_fim: null, vigencia_inicio: '2026-12-08', itens,
    })
    expect(rpc).toHaveBeenLastCalledWith('encaixar_pedido', expect.objectContaining({ p_pedido: 'pd2', p_tipo: 'fixo', p_itens: itens }))
    expect(rpc).toHaveBeenCalledTimes(2)
  })

  it('trocar de van "no fim da lista" manda posição que cabe em int (bug 16/12)', async () => {
    rpc.mockResolvedValue({ data: null, error: null })
    await moverAtendimento('a1', 'v1', Number.MAX_SAFE_INTEGER, 'motivo')
    expect(rpc).toHaveBeenCalledWith('mover_atendimento', { p_atendimento: 'a1', p_van: 'v1', p_posicao: 2147483647, p_motivo: 'motivo' })
  })

  it('escala', async () => {
    await salvarEscala('2026-12-10', 'v1', 'banho', null)
    expect(rpc).toHaveBeenCalledWith('salvar_escala', { p_data: '2026-12-10', p_van: 'v1', p_papel: 'banho', p_prestador: null })
  })

  it('erro do banco chega em português e nada mais é gravado', async () => {
    rpc.mockResolvedValue({ data: null, error: { code: '22023', message: 'Este pedido já foi encaixado ou cancelado' } })
    await expect(encaixarUmaVez({ id: 'pd1', cliente_id: 'c1' }, { data: '2026-12-10', van_id: 'v1', janela_inicio: null, janela_fim: null, itens }))
      .rejects.toThrow('Este pedido já foi encaixado ou cancelado')
    expect(rpc).toHaveBeenCalledTimes(1)
    expect(from).not.toHaveBeenCalled()
  })

  it('cancelar e reativar pelas funções do banco (T24)', async () => {
    await mudarSituacao('a1', 'cancelado')
    expect(rpc).toHaveBeenLastCalledWith('cancelar_atendimento', { p_atendimento: 'a1' })
    await mudarSituacao('a1', 'agendado')
    expect(rpc).toHaveBeenLastCalledWith('reativar_atendimento', { p_atendimento: 'a1' })
    expect(from).not.toHaveBeenCalled()
  })

  it('recusa do banco ao cancelar chega em português', async () => {
    rpc.mockResolvedValue({ data: null, error: { code: '22023', message: 'Só dá para cancelar um atendimento que ainda não começou' } })
    await expect(mudarSituacao('a1', 'cancelado')).rejects.toThrow('Só dá para cancelar um atendimento que ainda não começou')
  })
})
