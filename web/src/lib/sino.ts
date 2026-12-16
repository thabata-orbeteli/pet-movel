/**
 * Sino em dois níveis (Thábata 16/12, item 15): "Prioridade" é o que pede ação no dia (alertas das vans, valor
 * diferente, caixa que não bateu, conflito); "Pode esperar" é o que só precisa ser visto (licenciamento, multas,
 * contas a vencer, anotação do pet, rotina, pedidos da equipe, comissões). Tipo novo cai em "Prioridade", para não
 * esconder nada importante.
 */
export type NivelAviso = 'agora' | 'quando_der'

const QUANDO_DER = new Set([
  'nota_pet', 'rotina_nao_fiz', 'rotina_sem_resposta', 'pedido_equipe', 'comissao_conferir', 'comissao_sem_liberacao',
  'comissoes_refeitas', 'fatura_reenviar', 'cartao_importar', 'ponto_conferir', 'semana_negativa', 'reposicao',
  'conta_vence', 'conta_tres_dias', 'caixa_anterior_aberto', 'multa_vence', 'multa_semana', 'licenciamento_mes', 'licenciamento_semana',
])

export function nivelAviso(tipo: string): NivelAviso {
  if (QUANDO_DER.has(tipo) || tipo.startsWith('parece_') || tipo.startsWith('licenciamento') || tipo.startsWith('multa') || tipo.startsWith('conta_')) return 'quando_der'
  return 'agora'
}

/** Texto do botão do sino: "🔔 2 prioridade · 3 podem esperar", "🔔 1 prioridade", "🔔 1 pode esperar" ou "🔔 Nenhum aviso". */
export function textoSino(agora: number, quandoDer: number): string {
  const partes = [agora && `${agora} prioridade`, quandoDer && `${quandoDer} ${quandoDer === 1 ? 'pode' : 'podem'} esperar`].filter(Boolean)
  return `🔔 ${partes.length ? partes.join(' · ') : 'Nenhum aviso'}`
}
