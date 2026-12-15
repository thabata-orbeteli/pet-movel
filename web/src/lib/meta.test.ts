import { describe, expect, it } from 'vitest'
import { abasMeta, contaMeta, linhasOntem, rotuloDia, textoCusto, textoRetirada, type MetaMes } from './meta'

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
      linhas: [{ vanId: expect.any(String), van: 'Van 1', faturado: 100, meta: 69.23, diferenca: 30.77 }, { vanId: expect.any(String), van: 'Van 2', faturado: 0, meta: 69.23, diferenca: -69.23 }],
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
  it('U50: de onde vêm o custo e a retirada, e a conta da meta por extenso', () => {
    expect(textoCusto(m)).toBe('Sugerido: R$ 100,00 (média de 1 mês fechado). Vazio = usar o sugerido.')
    const semFechado = { ...m, custo_sugerido: null, meses_base: 0, custo_anterior: 110, custo_dia_util: 110 }
    expect(textoCusto(semFechado)).toBe('Sem mês fechado: vazio = R$ 110,00, o último custo digitado num mês anterior.')
    expect(textoCusto({ ...semFechado, custo_anterior: null })).toBe('Sem mês fechado ainda: digite o custo.')
    expect(textoRetirada({ ...m, retirada_sugerida: 2000 })).toBe('Sugerida: R$ 2.000,00 (sócios). Vazio = usar a sugerida.')
    expect(textoRetirada({ ...m, retirada_sugerida: null })).toBe('Sem retirada padrão nos sócios ativos: digite a retirada.')
    const doSocio = { ...m, retirada_prevista: null, retirada_usada: 2000, meta_calculada: 4600 }
    expect(contaMeta(doSocio)).toBe('custo R$ 100,00 × 26 dias úteis + retirada R$ 2.000,00 = R$ 4.600,00')
    expect(contaMeta({ ...m, custo_dia_util: null, meta_calculada: null })).toBeNull()
  })
})
