import { describe, expect, it } from 'vitest'
import { nivelAviso, textoSino } from './sino'

describe('sino em dois níveis', () => {
  it('alertas do dia vão para "Agora"; o que é só para ver, "Quando der"; tipo novo fica em "Agora"', () => {
    for (const t of ['conflito', 'zona_azul', 'mandar_descer', 'caixa_diferenca', 'recebimento_diferente', 'sem_preco', 'tipo_novo']) expect(nivelAviso(t)).toBe('agora')
    for (const t of ['licenciamento_semana', 'multa_vence', 'conta_vence', 'nota_pet', 'rotina_sem_resposta', 'pedido_equipe']) expect(nivelAviso(t)).toBe('quando_der')
  })
  it('texto do botão', () => {
    expect(textoSino(0, 0)).toBe('🔔 Nenhum aviso')
    expect(textoSino(2, 3)).toBe('🔔 2 prioridade · 3 podem esperar')
    expect(textoSino(0, 1)).toBe('🔔 1 pode esperar')
  })
})
