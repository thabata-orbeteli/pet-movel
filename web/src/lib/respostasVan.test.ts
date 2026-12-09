import { IDBFactory } from 'fake-indexeddb'
import { describe, expect, it } from 'vitest'
import { alterarRespostas, lerRespostas, textoDaResposta } from './respostasVan'

const rec = { funcao: 'registrar_recebimento', args: { p_valor: 100 } }

describe('respostas que a equipe precisa ver', () => {
  it('textos por resposta, sem aviso para o que deu certo', () => {
    expect(textoDaResposta(rec, { resultado: 'diferente', esperado: 120 }))
      .toBe('Valor diferente: esperado R$ 120,00, recebido R$ 100,00. O Carlos foi avisado.')
    expect(textoDaResposta(rec, { resultado: 'conferir' })).toBe('Recebimento guardado. O Carlos vai conferir o valor.')
    expect(textoDaResposta(rec, { resultado: 'apos_fechamento' })).toMatch(/caixa do dia já tinha sido fechado/)
    expect(textoDaResposta({ funcao: 'registrar_vale', args: {} }, 'apos_fechamento')).toMatch(/caixa do dia já tinha sido fechado/)
    expect(textoDaResposta({ funcao: 'registrar_gasto', args: {} }, 'recusado')).toMatch(/caixa do dia já tinha sido fechado/)
    expect(textoDaResposta({ funcao: 'finalizar_atendimento', args: {} }, 'conflito')).toMatch(/não bateu com a agenda/)
    expect(textoDaResposta({ funcao: 'registrar_evento', args: {} }, 'conflito')).toMatch(/não bateu com a agenda/)
    expect(textoDaResposta({ funcao: 'conferir_caixa_van', args: {} }, 'diferente')).toMatch(/não bateu com o calculado.*caixa ficou aberto/)
    expect(textoDaResposta({ funcao: 'conferir_caixa_van', args: {} }, 'bateu')).toBe('Bateu. O caixa do dia foi fechado.')
    expect(textoDaResposta(rec, { resultado: 'aplicado' })).toBeNull()
    expect(textoDaResposta(rec, { resultado: 'repetido' })).toBeNull()
    expect(textoDaResposta({ funcao: 'registrar_evento', args: {} }, 'aplicado')).toBeNull()
    expect(textoDaResposta({ funcao: 'registrar_gasto', args: {} }, 'aplicado', 'foto_nao_enviada')).toMatch(/^A foto do cupom não foi enviada/)
    expect(textoDaResposta({ funcao: 'registrar_gasto', args: {} }, 'apos_fechamento', 'foto_nao_enviada'))
      .toMatch(/caixa do dia já tinha sido fechado.*A foto do cupom não foi enviada/)
  })

  it('guardadas no celular; duas entregas seguidas não se sobrescrevem; Ok tira uma', async () => {
    const f = new IDBFactory()
    const r = (id: string) => ({ id, texto: id, hora: '2026-12-03T10:00:00Z' })
    await Promise.all([
      alterarRespostas((l) => [...l, r('a')], f),
      alterarRespostas((l) => [...l, r('b')], f),
    ])
    expect((await lerRespostas(f)).map((x) => x.id)).toEqual(['a', 'b'])
    await alterarRespostas((l) => l.filter((x) => x.id !== 'a'), f)
    expect((await lerRespostas(f)).map((x) => x.id)).toEqual(['b'])
  })
})
