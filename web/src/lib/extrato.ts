/** Extrato da semana de cada prestador (T61): texto para o WhatsApp e fila de envio um por vez. */
import { primeiroNome } from './cobranca'
import { formatarReais } from './formatos'
import { formatarDuracao } from './ponto'
import { somarDiasData } from './pontoAdmin'
import { rotuloAjusteSemana, rotuloG, type LinhaSemana } from './semana'

const DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']
const ddmm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`
const dia = (d: string) => `${DIAS[new Date(`${d}T12:00:00Z`).getUTCDay()]} ${ddmm(d)}`
const reais = (v: number) => formatarReais(v)
const sinal = (v: number) => `${v < 0 ? '− ' : '+ '}${reais(Math.abs(v))}`

/**
 * Texto do extrato da semana (de domingo `de` a sábado `ate`), só com as linhas que têm valor.
 * PROVISÓRIA (D-077): formato do texto.
 */
export function textoExtrato(l: LinhaSemana, de: string, ate: string): string {
  const resumo: string[] = []
  if (l.diarias || l.valor_diarias) resumo.push(`Diárias: ${l.diarias} = ${reais(l.valor_diarias)}`)
  if (l.minutos || l.valor_horas) resumo.push(`Horas: ${formatarDuracao(l.minutos)} = ${reais(l.valor_horas)}`)
  if (l.comissoes) resumo.push(`Comissões: ${reais(l.comissoes)}`)
  if (l.g) resumo.push(rotuloG(l.g, reais))
  if (l.extra) resumo.push(`Extra: ${reais(l.extra)}${l.motivo_extra ? ` (${l.motivo_extra})` : ''}`)
  if (l.ajuste) resumo.push(`Ajuste: ${sinal(l.ajuste)}${l.motivo_ajuste ? ` (${l.motivo_ajuste})` : ''}`)
  for (const a of l.ajuste_semanas) {
    const r = rotuloAjusteSemana(a, ddmm(somarDiasData(a.semana, -1))).replace('Correção da semana paga', 'Correção da semana')
    resumo.push(`${r}: ${sinal(a.valor)}`)
  }
  if (l.vales) resumo.push(`Vales: − ${reais(l.vales)}`)

  const dias = l.dias.map((d) => {
    const itens: string[] = []
    if (d.diaria) itens.push(`diária ${reais(d.diaria)}`)
    if (d.ponto_pendente) itens.push('ponto em conferência')
    else if (d.minutos || d.valor_horas) itens.push(`${formatarDuracao(d.minutos)} ${reais(d.valor_horas)}`)
    if (d.comissoes) itens.push(`comissões ${reais(d.comissoes)}`)
    if (d.comissoes_g) itens.push(`G do mês ${reais(d.comissoes_g)}`)
    if (d.vales) itens.push(`vale − ${reais(d.vales)}`)
    return itens.length ? `${dia(d.data)}: ${itens.join(' · ')}` : ''
  }).filter(Boolean)

  const partes = [
    `Olá, ${primeiroNome(l.nome)}! Extrato da semana de ${ddmm(de)} a ${ddmm(ate)}:`,
    resumo.join('\n'),
    dias.length ? `Dia a dia:\n${dias.join('\n')}` : '',
    `Total: ${reais(l.total)}${l.congelado ? ' (pago)' : ''}`,
    l.saldo_seguinte ? `Ficou ${sinal(l.saldo_seguinte)} (vales maiores que o ganho): desconto na próxima semana.` : '',
    'STUDIO PET MÓVEL - Carlos',
  ]
  return partes.filter((p) => p !== '').join('\n\n')
}

export type PendenciaExtrato = { prestador_id: string; nome: string; motivo: string }

/** Quem recebe o extrato (com WhatsApp) e quem fica nas pendências (sem WhatsApp no cadastro). */
export function filaExtratos(pessoas: LinhaSemana[], whatsapps: Record<string, string | null>):
  { fila: (LinhaSemana & { whatsapp: string })[]; pendencias: PendenciaExtrato[] } {
  const fila: (LinhaSemana & { whatsapp: string })[] = []
  const pendencias: PendenciaExtrato[] = []
  for (const l of pessoas) {
    const w = whatsapps[l.prestador_id]
    if (w && w.replace(/\D/g, '').length >= 10) fila.push({ ...l, whatsapp: w })
    else pendencias.push({ prestador_id: l.prestador_id, nome: l.nome, motivo: 'sem WhatsApp no cadastro' })
  }
  return { fila, pendencias }
}
