import { describe, expect, it } from 'vitest'
import { aberturaPendente, dimensoesReduzidas, movimentosPendentes, reduzirAte, saldo } from './caixa'

describe('saldo do caixa', () => {
  it('emergência + recebimentos − gastos − vales, sem erro de centavos', () => {
    expect(saldo(200, [
      { tipo: 'gasto', valor: 120 }, { tipo: 'recebimento', valor: 300 }, { tipo: 'gasto', valor: 15 },
      { tipo: 'recebimento', valor: 140 }, { tipo: 'vale', valor: 50 },
    ])).toBe(455)
    expect(saldo(0.1, [{ tipo: 'recebimento', valor: 0.2 }])).toBe(0.3)
  })

  it('dinheiro deixado pelo Carlos soma como entrada, também quando ainda está na fila (U12)', () => {
    const pend = [{ id: 'x', funcao: 'registrar_dinheiro_carlos', args: { p_valor: 50 }, hora: 'h1' }]
    const mov = movimentosPendentes(pend, () => 'Carlos deixou')
    expect(mov).toEqual([{ id: 'x', tipo: 'dinheiro_carlos', valor: 50, hora: 'h1', descricao: 'Carlos deixou', aEnviar: true }])
    expect(saldo(100, [...mov, { tipo: 'gasto', valor: 30 }])).toBe(120)
  })

  it('o que está na fila entra no saldo e na lista', () => {
    const pend = [
      { id: 'a', funcao: 'abrir_caixa', args: { p_saldo_inicial: 200 }, hora: 'h0' },
      { id: 'b', funcao: 'registrar_gasto', args: { p_valor: 30.5 }, hora: 'h1' },
      { id: 'c', funcao: 'registrar_finalizar', args: {}, hora: 'h2' },
    ]
    expect(aberturaPendente(pend)).toBe(0) // R60: o saldo inicial vem do banco (caixa anterior)
    expect(aberturaPendente(pend.slice(1))).toBeNull()
    const mov = movimentosPendentes(pend, () => 'Gasolina')
    expect(mov).toEqual([{ id: 'b', tipo: 'gasto', valor: 30.5, hora: 'h1', descricao: 'Gasolina', aEnviar: true }])
    expect(saldo(200, mov)).toBe(169.5)
  })
})

describe('foto do cupom', () => {
  it('lado maior até 1280, sem aumentar', () => {
    expect(dimensoesReduzidas(4000, 3000)).toEqual({ largura: 1280, altura: 960 })
    expect(dimensoesReduzidas(800, 600)).toEqual({ largura: 800, altura: 600 })
  })

  it('reduz qualidade e tamanho até ficar perto de 150 KB', async () => {
    const chamadas: string[] = []
    // "codificador" falso: bytes ~ pixels × qualidade
    const codificar = async (l: number, a: number, q: number) => {
      chamadas.push(`${l}x${a}@${q}`)
      return new Blob([new Uint8Array(Math.round(l * a * q * 0.3))])
    }
    const b = await reduzirAte(4000, 3000, codificar)
    expect(b.size).toBeLessThanOrEqual(150_000)
    expect(chamadas[0]).toBe('1280x960@0.8')
    expect(chamadas.length).toBeGreaterThan(3) // precisou diminuir o tamanho também
  })
})
