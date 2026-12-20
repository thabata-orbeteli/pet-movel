import type { TipoCard } from './planejamento'

/**
 * Cor de cada tipo de card (Tata 20/12, visão do Carlos): o fundo inteiro do card tem a cor do tipo ("pinta todo o
 * fundo"), e o finalizado continua na cor dele, com a borda grossa da mesma cor (antes ficava verde). Alerta continua
 * vermelho e cancelado apagado. Avulso não tem cor.
 */
export const COR_TIPO: Record<TipoCard, { etiqueta: string; fundo: string; finalizado: string }> = {
  semanal: { etiqueta: 'bg-white text-verde', fundo: 'bg-card-semanal border-verde/40', finalizado: 'bg-card-semanal border-verde border-2' },
  quinzenal: { etiqueta: 'bg-white text-azul', fundo: 'bg-card-quinzenal border-azul/40', finalizado: 'bg-card-quinzenal border-azul border-2' },
  // Tata 20/12: não existe mais mensal com dia fixo; se sobrar algum, fica roxo-claro como o mensal sem dia
  mensal: { etiqueta: 'bg-white text-roxo', fundo: 'bg-card-mensal-sem-dia border-roxo-claro', finalizado: 'bg-card-mensal-sem-dia border-roxo border-2' },
  mensal_sem_dia: { etiqueta: 'bg-white text-roxo', fundo: 'bg-card-mensal-sem-dia border-roxo-claro', finalizado: 'bg-card-mensal-sem-dia border-roxo border-2' },
  pendencia: { etiqueta: 'bg-white text-amarelo-escuro', fundo: 'bg-card-pendencia border-amarelo', finalizado: 'bg-card-pendencia border-amarelo-escuro border-2' },
  adiantado: { etiqueta: 'bg-white text-laranja-texto', fundo: 'bg-card-adiantado border-laranja-borda', finalizado: 'bg-card-adiantado border-laranja-texto border-2' },
  // Tata 20/12 (depois): avulso também amarelo, como o que veio das Pendências
  avulso: { etiqueta: 'bg-white text-amarelo-escuro', fundo: 'bg-card-pendencia border-amarelo', finalizado: 'bg-card-pendencia border-amarelo-escuro border-2' },
}
