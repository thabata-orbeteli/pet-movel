/**
 * Sino em dois níveis (Thábata 16/12, item 15): "Prioridade" é o que pede ação no dia (alertas das vans, valor
 * diferente, caixa que não bateu, conflito); "Pode esperar" é o que só precisa ser visto (licenciamento, multas,
 * contas a vencer, anotação do pet, rotina, pedidos da equipe, comissões). Tipo novo cai em "Prioridade", para não
 * esconder nada importante.
 */
export type NivelAviso = 'agora' | 'quando_der'

const QUANDO_DER = new Set([
  'nota_pet', 'rotina_nao_fiz', 'rotina_sem_resposta', 'pedido_equipe', 'comissao_conferir', 'fatura_reenviar', 'cartao_importar', 'ponto_conferir', 'semana_negativa', 'reposicao',
  'conta_vence', 'conta_tres_dias', 'caixa_anterior_aberto', 'multa_vence', 'multa_semana', 'licenciamento_mes', 'licenciamento_semana',
])

export function nivelAviso(tipo: string): NivelAviso {
  if (QUANDO_DER.has(tipo) || tipo.startsWith('parece_') || tipo.startsWith('licenciamento') || tipo.startsWith('multa') || tipo.startsWith('conta_')) return 'quando_der'
  return 'agora'
}

/**
 * Nome do botão de avisos da Agenda (Thábata 19/12): "Avisos da agenda: 3" ou "Avisos da agenda: nenhum". Sem
 * "Prioridade / Pode esperar": o som ficou só para o Suporte, e o sino é uma lista só.
 */
export function textoSino(total: number): string {
  return `Avisos da agenda: ${total || 'nenhum'}`
}

/** Botão de cada aviso: "Feito" na observação da van e na anotação do pet (o Carlos marca quando resolveu). */
export function rotuloVisto(tipo: string): string {
  if (tipo.startsWith('parece_')) return 'Está certo'
  if (tipo === 'observacao_van' || tipo === 'nota_pet') return 'Feito'
  return 'Marcar como visto'
}

/**
 * Thábata 19/12: aviso de comissão não faz sentido (quem tem cada comissão já está no cadastro do prestador).
 * O banco não cria mais esses avisos (migration 20261219100000); os que já existiam deixam de aparecer.
 */
const ESCONDIDOS = new Set(['comissoes_refeitas', 'comissao_sem_liberacao'])

export function avisoAparece(tipo: string): boolean {
  return !ESCONDIDOS.has(tipo)
}

/**
 * Som e faixa em qualquer tela do admin (Thábata 19/12): SÓ o botão Suporte da van ("Avisar o Carlos": cliente
 * demorando, ninguém para receber, outro problema; pedir zona azul) e a espera que passou do tempo depois do
 * "Cliente demorando". O resto (caixa, problema na finalização, pedidos, contas...) não toca.
 */
export function avisoTocaSom(tipo: string): boolean {
  return tipo === 'avisar_carlos' || tipo === 'zona_azul' || tipo === 'espera'
}

/**
 * Thábata 19/12: na Agenda fica só o que é da agenda (a van falando com o Carlos e problemas do dia). O resto sai do
 * sino da Agenda e aparece no Painel e na tela do assunto (contas em Despesas, ponto em Ponto...). Marcar como visto
 * em qualquer lugar some de todos (é o mesmo aviso no banco). Tipo novo ou desconhecido fica na Agenda.
 */
export type AssuntoAviso = 'agenda' | 'caixa' | 'contas' | 'cartao' | 'cobranca' | 'envio' | 'ponto' | 'pagamento' | 'pedidos' | 'vans' | 'clientes'

export const TELA_DO_ASSUNTO: Record<Exclude<AssuntoAviso, 'agenda'>, { nome: string; rota: string }> = {
  caixa: { nome: 'Caixa das vans', rota: '/admin/caixas' },
  contas: { nome: 'Despesas › A pagar', rota: '/admin/despesas?aba=a-pagar' },
  cartao: { nome: 'Contabilidade › Fatura do cartão', rota: '/admin/contabilidade?aba=cartao' },
  cobranca: { nome: 'Cobrança do mês', rota: '/admin/fechamento' },
  envio: { nome: 'Enviar cobranças', rota: '/admin/cobrancas' },
  ponto: { nome: 'Ponto', rota: '/admin/ponto' },
  pagamento: { nome: 'Pagamento semanal', rota: '/admin/prestadores/pagamento' },
  pedidos: { nome: 'Pedidos da equipe', rota: '/admin/pedidos' },
  vans: { nome: 'Cadastros › Vans', rota: '/admin/cadastros' },
  clientes: { nome: 'Clientes', rota: '/admin/clientes' },
}

export function assuntoAviso(tipo: string): AssuntoAviso {
  if (tipo.startsWith('caixa_') || tipo.startsWith('recebimento_')) return 'caixa'
  if (tipo.startsWith('conta_')) return 'contas'
  if (tipo.startsWith('cartao_')) return 'cartao'
  if (tipo === 'fatura_reenviar' || tipo === 'parece_valor_estranho' || tipo === 'sem_preco') return 'cobranca'
  if (tipo === 'parece_fatura_parada') return 'envio'
  if (tipo.startsWith('ponto_')) return 'ponto'
  if (tipo === 'semana_negativa' || tipo.startsWith('comiss')) return 'pagamento'
  if (tipo.startsWith('pedido_equipe') || tipo === 'reposicao' || tipo.startsWith('rotina_')) return 'pedidos'
  if (tipo.startsWith('multa') || tipo.startsWith('licenciamento')) return 'vans'
  if (tipo === 'parece_cliente_repetido') return 'clientes'
  return 'agenda'
}

/** Tata 20/12: no Painel, cada aviso diz o que o Carlos precisa fazer. Tipo sem frase própria fica sem a linha. */
const ACAO: Record<string, string> = {
  avisar_carlos: 'Falar com a van', espera: 'Falar com a van ou com o cliente', zona_azul: 'Ligar a zona azul',
  problema: 'Ver o problema e responder a van', conflito: 'Resolver o horário em conflito',
  escala_diferente: 'Conferir a escala do dia', nota_pet: 'Ler a anotação do pet', observacao_van: 'Fazer o que a van anotou',
  parece_cadastro_incompleto: 'Completar os cadastros', parece_agendamento_duplo: 'Conferir o agendamento repetido',
  parece_nao_finalizado: 'Finalizar os atendimentos', parece_cliente_repetido: 'Conferir o cadastro repetido',
  parece_valor_estranho: 'Conferir o valor', parece_fatura_parada: 'Enviar a cobrança', sem_preco: 'Colocar o preço',
  conta_vence: 'Pagar a conta', conta_tres_dias: 'Pagar a conta', pedido_equipe: 'Responder o pedido da equipe',
  pedido_equipe_reforco: 'Responder o pedido da equipe', reposicao: 'Repor o material', rotina_nao_fiz: 'Ver a tarefa não feita',
  rotina_sem_resposta: 'Cobrar a tarefa da rotina',
}
export function acaoAviso(tipo: string): string | null {
  return ACAO[tipo] ?? null
}
