import type { ContaPagar } from '../dados/contasPagar'
import type { Painel } from '../dados/painel'
import { formatarReais } from './formatos'
import { agruparSaidas, numerosSaidas, type ResumoDespesasBanco } from './resumoDespesas'

export const DIAS_SEMANA = ['', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado', 'Domingo']

/** Variação percentual de `atual` sobre `anterior`; nulo quando não dá para comparar. */
export function variacaoPct(atual: number, anterior: number): number | null {
  if (!anterior) return null
  return Math.round(((atual - anterior) / anterior) * 100)
}

/** Contas a pagar vencidas e que vencem nos próximos 7 dias (a partir de `hoje`, 'AAAA-MM-DD'). */
export function resumoContas(contas: ContaPagar[], hoje: string) {
  const limite = new Date(`${hoje}T12:00:00Z`)
  limite.setUTCDate(limite.getUTCDate() + 7)
  const ate = limite.toISOString().slice(0, 10)
  const vencidas = contas.filter((c) => c.vencimento < hoje)
  const semana = contas.filter((c) => c.vencimento >= hoje && c.vencimento <= ate)
  const soma = (l: ContaPagar[]) => l.reduce((s, c) => s + c.valor, 0)
  return { vencidas: vencidas.length, valorVencidas: soma(vencidas), semana: semana.length, valorSemana: soma(semana) }
}

/** Frases curtas do que mais chama atenção no mês, da mais importante para a menos. */
export function destaques(p: Painel, hoje: string): string[] {
  const f: string[] = []
  const g = p.relatorios?.geral
  if (p.contas) {
    const c = resumoContas(p.contas, hoje)
    if (c.vencidas) f.push(`${c.vencidas === 1 ? '1 conta vencida' : `${c.vencidas} contas vencidas`} (${formatarReais(c.valorVencidas)}): marque como paga em Contas a pagar.`)
  }
  const a = p.meta?.acumulado
  if (a?.projecao != null && p.meta?.meta) {
    const d = a.projecao - p.meta.meta
    f.push(d >= 0
      ? `No ritmo de hoje, o mês fecha em ${formatarReais(a.projecao)}: ${formatarReais(d)} acima da meta.`
      : `No ritmo de hoje, o mês fecha em ${formatarReais(a.projecao)}: faltam ${formatarReais(-d)} para a meta.`)
  }
  if (g && g.anterior.pets_atendidos > 0) {
    const v = variacaoPct(g.atual.pets_atendidos, g.anterior.pets_atendidos)
    if (v != null) f.push(`${g.atual.pets_atendidos} pets atendidos, ${v >= 0 ? `${v}% a mais` : `${-v}% a menos`} que o mês passado inteiro.`)
  }
  const top = p.relatorios?.procedimentos?.[0]
  if (top) f.push(`O que mais sai: ${top.servico} (${top.quantidade}).`)
  const bairro = p.painel?.regioes.find((r) => r.bairro !== 'Sem bairro')
  if (bairro) f.push(`Bairro mais atendido: ${bairro.bairro} (${bairro.atendimentos} ${bairro.atendimentos === 1 ? 'atendimento' : 'atendimentos'}).`)
  const dia = [...(p.painel?.semana ?? [])].sort((x, y) => y.pets - x.pets)[0]
  if (dia) f.push(`Dia mais cheio: ${DIAS_SEMANA[dia.dia_semana].toLowerCase()} (${dia.pets} pets no mês).`)
  const pararam = p.relatorios?.clientes.pararam.length ?? 0
  if (pararam) f.push(`${pararam === 1 ? '1 cliente parou' : `${pararam} clientes pararam`} de vir: veja em Relatórios › Clientes.`)
  return f
}

/** '2026-12-08' → '08/12' */
export function dataCurta(iso: string): string {
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}`
}

/** "1 sem finalizar · 2 serviços sem preço" (Pendências do Painel, dias que passaram). */
export function textoDiaPassado(d: { sem_finalizar: number; sem_preco: number }): string {
  return [
    d.sem_finalizar > 0 && `${d.sem_finalizar} sem finalizar`,
    d.sem_preco > 0 && (d.sem_preco === 1 ? '1 serviço sem preço' : `${d.sem_preco} serviços sem preço`),
  ].filter(Boolean).join(' · ')
}

/** Largura da barra em %: com `de`, é progresso (valor/de, 0 fica vazia); sem `de`, é proporcional ao maior valor da lista. */
export function larguraBarra(valor: number, max: number, de?: number) {
  if (de != null) return de > 0 ? Math.min(100, Math.max(0, (valor / de) * 100)) : 0
  return Math.max(4, (valor / max) * 100)
}

/**
 * U113 (Tata 22/12): "Pago" do Painel = o "Total de saídas" de Relatórios › Resultados › Despesas do mês (mesma conta);
 * "Saldo do mês" = Recebido − Pago.
 */
export function pagoNoMes(r: ResumoDespesasBanco | null | undefined): { valor: number; anterior: number } | null {
  if (!r) return null
  const t = numerosSaidas(agruparSaidas(r.linhas))[0]
  return { valor: t.valor, anterior: t.anterior }
}

/** Ticket médio por pet; nulo sem pet atendido. */
export const ticketPorPet = (faturamento: number, pets: number): number | null => (pets > 0 ? Math.round((faturamento / pets) * 100) / 100 : null)
