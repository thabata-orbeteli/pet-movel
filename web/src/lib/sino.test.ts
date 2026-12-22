import { describe, expect, it } from 'vitest'
import { assuntoAviso, nivelAviso, rotuloVisto, textoSino } from './sino'

describe('sino em dois níveis', () => {
  it('alertas do dia vão para "Agora"; o que é só para ver, "Quando der"; tipo novo fica em "Agora"', () => {
    for (const t of ['conflito', 'zona_azul', 'mandar_descer', 'caixa_diferenca', 'recebimento_diferente', 'sem_preco', 'tipo_novo']) expect(nivelAviso(t)).toBe('agora')
    for (const t of ['licenciamento_semana', 'multa_vence', 'conta_vence', 'nota_pet', 'rotina_sem_resposta', 'pedido_equipe']) expect(nivelAviso(t)).toBe('quando_der')
  })
  it('texto do botão', () => {
    expect(textoSino(0)).toBe('Avisos da agenda: nenhum')
    expect(textoSino(5)).toBe('Avisos da agenda: 5')
    expect(rotuloVisto('observacao_van')).toBe('Feito')
    expect(rotuloVisto('parece_nao_finalizado')).toBe('Está certo')
    expect(rotuloVisto('conflito')).toBe('Marcar como visto')
  })
  it('na Agenda fica só o que é da agenda; o resto vai para a tela do assunto (Tata 19/12)', () => {
    for (const t of ['avisar_carlos', 'zona_azul', 'problema', 'conflito', 'escala_diferente', 'nota_pet', 'parece_agendamento_duplo', 'parece_nao_finalizado', 'parece_cadastro_incompleto', 'tipo_novo']) expect(assuntoAviso(t)).toBe('agenda')
    const casos: [string, string][] = [['caixa_diferenca', 'caixa'], ['recebimento_outra_van', 'caixa'], ['conta_vence', 'contas'], ['cartao_importar_atrasada', 'cartao'],
      ['fatura_reenviar', 'cobranca'], ['sem_preco', 'cobranca'], ['parece_fatura_parada', 'cobranca'], ['ponto_fora_escala', 'ponto'], ['semana_negativa', 'pagamento'],
      ['comissao_conferir', 'pagamento'], ['pedido_equipe', 'pedidos'], ['rotina_nao_fiz', 'pedidos'], ['multa_vence', 'vans'], ['licenciamento_mes', 'vans'], ['parece_cliente_repetido', 'clientes']]
    for (const [t, assunto] of casos) expect(assuntoAviso(t)).toBe(assunto)
  })
})
