import { describe, expect, it } from 'vitest'
import { abasMeta, linhasOntem, rotuloDia, type MetaMes } from './meta'

const m: MetaMes = {
  mes: '2026-12-01', dias_uteis: 26, vans_ativas: 2, custo_sugerido: 100, meses_base: 1, custo_digitado: null,
  custo_dia_util: 100, retirada_prevista: 1000, meta_calculada: 3600, meta_digitada: null, meta: 3600, meta_dia: 138.46, meta_van: 69.23,
  vans: [{ van_id: 'v1', nome: 'Van 1' }, { van_id: 'v2', nome: 'Van 2' }],
  dias: [
    { data: '2026-12-07', util: true, feriado: null, faturado: 100, meta: 138.46, diferenca: -38.46,
      vans: [{ van_id: 'v1', faturado: 100, meta: 69.23, diferenca: 30.77 }, { van_id: 'v2', faturado: 0, meta: 69.23, diferenca: -69.23 }] },
    { data: '2026-12-25', util: false, feriado: 'Natal', faturado: 50, meta: null, diferenca: 50,
      vans: [{ van_id: 'v1', faturado: 0, meta: null, diferenca: 0 }, { van_id: 'v2', faturado: 50, meta: null, diferenca: 50 }] },
  ],
  acumulado: { faturado: 100, dias_uteis_ate_hoje: 6, meta_ate_hoje: 830.77, dias_uteis_passados: 6, projecao: 433.33, diferenca: -730.77 },
}

describe('meta do mês', () => {
  it('rótulo do dia com o dia da semana', () => {
    expect(rotuloDia('2026-12-07')).toBe('07/12 seg')
    expect(rotuloDia('2026-12-25')).toBe('25/12 sex')
  })
  it('cartão Ontem: uma linha por van, com nome', () => {
    expect(linhasOntem(m, '2026-12-07')).toEqual({
      util: true,
      linhas: [{ van: 'Van 1', faturado: 100, meta: 69.23, diferenca: 30.77 }, { van: 'Van 2', faturado: 0, meta: 69.23, diferenca: -69.23 }],
    })
    expect(linhasOntem(m, '2026-12-25')?.util).toBe(false)
    expect(linhasOntem(m, '2026-11-30')).toBeNull()
  })
  it('planilha: resumo e dia × van', () => {
    const [resumo, dias] = abasMeta(m)
    expect(resumo.linhas.find((l) => l[0] === 'Meta do mês')).toEqual(['Meta do mês', { reais: 3600 }])
    expect(resumo.linhas.find((l) => l[0] === 'Meta digitada')).toEqual(['Meta digitada', null])
    expect(dias.colunas.slice(0, 5)).toEqual(['Dia', 'Útil', 'Van 1 faturado', 'Van 1 meta', 'Van 1 diferença'])
    expect(dias.linhas[1]).toEqual(['25/12 sex', 'Natal', { reais: 0 }, null, { reais: 0 }, { reais: 50 }, null, { reais: 50 }, { reais: 50 }, null, { reais: 50 }])
  })
})
