import type { LinhaSemana } from '../lib/semana'

/** Linha de `resumo_semana` para testes, zerada, com o que for passado. */
export function linhaExtrato(p: Partial<LinhaSemana>): LinhaSemana {
  return {
    prestador_id: 'x', nome: 'X', funcao: 'banhista', forma_pagamento: 'diaria', diarias: 0, valor_diarias: 0,
    minutos: 0, valor_horas: 0, comissoes: 0, vales: 0, base: 0, extra: 0, motivo_extra: null, ajuste: 0,
    motivo_ajuste: null, ajuste_auto: 0, ajuste_semanas: [], total: 0, pago_em: null, congelado: false, sem_valor: false,
    ponto_pendente: false, van_avisou_diferenca: false, trabalhando_hoje: false, dias: [], ...p,
  }
}
