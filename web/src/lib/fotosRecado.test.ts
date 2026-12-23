import { describe, expect, it, vi } from 'vitest'
import { enviarComCupom, erroDefinitivo, type RespostaBanco } from './fila'
import { fotosQueCabem, MAX_FOTOS_RECADO } from './van'
import { textoDaResposta } from './respostasVan'

const blob = new Blob(['x'], { type: 'image/jpeg' })
const ok = async (): Promise<RespostaBanco> => ({ data: 'aplicado', error: null })

describe('fotos do recado da equipe (19/12)', () => {
  it('sobe no bucket pedido em _bucket e não manda _foto/_bucket ao banco', async () => {
    const subir = vi.fn(async () => null)
    const chamar = vi.fn(ok)
    await enviarComCupom('anexar_foto_atendimento',
      { p_id: '1', p_atendimento: 'a', p_foto: 'e/v/1.jpg', p_hora_celular: 'h', _foto: blob, _bucket: 'atendimentos' }, subir, chamar)
    expect(subir).toHaveBeenCalledWith('e/v/1.jpg', blob, 'atendimentos')
    expect(chamar).toHaveBeenCalledWith('anexar_foto_atendimento', { p_id: '1', p_atendimento: 'a', p_foto: 'e/v/1.jpg', p_hora_celular: 'h' })
  })

  it('sem _bucket continua no bucket dos cupons', async () => {
    const subir = vi.fn(async () => null)
    await enviarComCupom('registrar_gasto', { p_id: '1', p_foto: 'e/v/1.jpg', _foto: blob }, subir, ok)
    expect(subir).toHaveBeenCalledWith('e/v/1.jpg', blob, 'cupons')
  })

  it('foto recusada de vez pelo Storage: vira erro definitivo (fica no celular), sem chamar o banco', async () => {
    const chamar = vi.fn(ok)
    const r = await enviarComCupom('anexar_foto_atendimento',
      { p_id: '1', p_atendimento: 'a', p_foto: 'e/v/1.jpg', _foto: blob, _bucket: 'atendimentos' },
      async () => ({ message: 'mime type not supported', statusCode: '415' }), chamar)
    expect(r.error?.code).toBe('22023')
    expect(erroDefinitivo(r.error)).toBe(true)
    expect(chamar).not.toHaveBeenCalled()
    expect(textoDaResposta({ funcao: 'anexar_foto_atendimento', args: {} }, 'sem_foto', 'foto_nao_enviada'))
      .toMatch(/foto da observação não foi enviada/)
  })

  it('cabem até 3 por atendimento, contando as do banco e as da fila', () => {
    const fila = (n: number, at = 'a') => Array.from({ length: n }, () => ({ funcao: 'anexar_foto_atendimento', args: { p_atendimento: at } }))
    expect(MAX_FOTOS_RECADO).toBe(3)
    expect(fotosQueCabem({ id: 'a' }, [])).toBe(3)
    expect(fotosQueCabem({ id: 'a', fotos: [{ id: '1' }] }, fila(1))).toBe(1)
    expect(fotosQueCabem({ id: 'a', fotos: [{ id: '1' }, { id: '2' }] }, fila(2))).toBe(0)
    expect(fotosQueCabem({ id: 'a' }, fila(2, 'outro'))).toBe(3)
  })
})
