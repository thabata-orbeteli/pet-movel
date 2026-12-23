/**
 * U119 (Thábata 23/12): tudo que a van manda ao Carlos sai do botão "Avisar". As opções da van, se toca som no admin e
 * as respostas de um toque do Carlos ficam SÓ nesta lista (na segunda etapa ela vira cadastro por empresa).
 */
export type TipoAvisoVan = 'chamar_cliente' | 'zona_azul' | 'observacao'

export type OpcaoAviso = {
  tipo: TipoAvisoVan
  /** texto do botão na van; no "Chamar o cliente" é também o motivo gravado */
  rotulo: string
  /** toca som no admin (sem som, a tela só pisca) */
  som: boolean
  /** respostas de um toque do Carlos; vazio = não tem resposta */
  respostas: string[]
}

export const OPCOES_AVISO: OpcaoAviso[] = [
  { tipo: 'chamar_cliente', rotulo: 'Chamar o cliente', som: true, respostas: ['Descendo', 'Não atende, toquem na casa/portaria', 'Seguir para o próximo', 'Me liguem'] },
  { tipo: 'zona_azul', rotulo: 'Zona azul', som: true, respostas: ['Ligado'] },
  { tipo: 'observacao', rotulo: 'Observação', som: false, respostas: [] },
]

export function opcaoAviso(tipo: TipoAvisoVan): OpcaoAviso {
  return OPCOES_AVISO.find((o) => o.tipo === tipo)!
}

/** Tipo do aviso que chega no admin → opção da van (nulo = não veio do botão "Avisar"). */
const OPCAO_DO_AVISO: Record<string, TipoAvisoVan> = {
  avisar_carlos: 'chamar_cliente', espera: 'chamar_cliente', zona_azul: 'zona_azul', observacao_van: 'observacao',
}
export function opcaoDoAviso(tipoAviso: string): OpcaoAviso | null {
  const t = OPCAO_DO_AVISO[tipoAviso]
  return t ? opcaoAviso(t) : null
}
