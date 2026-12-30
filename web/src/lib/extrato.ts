/** Extrato da semana de cada prestador (T61): texto para o WhatsApp e fila de envio um por vez. */
import { primeiroNome } from './cobranca'
import { nomeEmpresa } from './empresa'
import { formatarReais } from './formatos'
import { formatarDuracao } from './ponto'
import { somarDiasData } from './pontoAdmin'
import { aReceberNoExtrato, extrasDaLinha, rotuloAjusteSemana, rotuloG, valesDaLinha, type LinhaSemana } from './semana'

const ddmm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`
/** Primeiro dia que aparece no extrato (imagem, texto e saudação): segunda; o domingo `de` só quando houve trabalho nele. */
export function inicioExtrato(l: LinhaSemana, de: string): string {
  return l.dias.some((d) => d.data === de && (d.minutos || d.diaria || d.comissoes || d.ponto_pendente)) ? de : somarDiasData(de, 1)
}
const reais = (v: number) => formatarReais(v)
const sinal = (v: number) => `${v < 0 ? '− ' : '+ '}${reais(Math.abs(v))}`

/**
 * Texto do extrato da semana (de domingo `de` a sábado `ate`), só com as linhas que têm valor (R66, D-077):
 * "Olá, {nome}!" / "*Pagamento da prestação de serviço* · semana de dd/mm a dd/mm" / diárias com os dias /
 * comissões semanais / G / acertos / extra / vales um por dia / total / "*nome da empresa*".
 * PROVISÓRIA: quem recebe por hora (José Bispo) ainda sai com "Horas: …"; a tabela por dia aguarda a planilha dele.
 */
export function textoExtrato(l: LinhaSemana, de: string, ate: string): string {
  const linhas: string[] = []
  const comDiaria = l.dias.filter((d) => d.diaria)
  if (comDiaria.length) {
    const valores = new Set(comDiaria.map((d) => d.diaria))
    const conta = valores.size === 1 ? `${comDiaria.length} × ${reais(comDiaria[0].diaria)} = ` : ''
    linhas.push(`Diárias: ${comDiaria.map((d) => ddmm(d.data)).join(', ')} = ${conta}${reais(l.valor_diarias)}`)
  } else if (l.diarias || l.valor_diarias) {
    linhas.push(`Diárias: ${l.diarias} = ${reais(l.valor_diarias)}`)
  }
  if (l.minutos || l.valor_horas) linhas.push(`Horas: ${formatarDuracao(l.minutos)} = ${reais(l.valor_horas)}`)
  if (l.comissoes) linhas.push(`Comissões: ${reais(l.comissoes)}`)
  if (l.g) linhas.push(rotuloG(l.g, reais))
  for (const a of l.ajuste_semanas.filter((x) => x.valor !== 0)) {
    const r = rotuloAjusteSemana(a, ddmm(somarDiasData(a.semana, -1))).replace('Correção da semana paga', 'Acerto da semana')
    linhas.push(`${r}: ${sinal(a.valor)}`)
  }
  if (l.ajuste) linhas.push(`Ajuste: ${sinal(l.ajuste)}${l.motivo_ajuste ? ` (${l.motivo_ajuste})` : ''}`)
  for (const e of extrasDaLinha(l)) linhas.push(`Extra: ${reais(e.valor)}${e.motivo ? ` (${e.motivo})` : ''}`)
  for (const r of l.reservas ?? []) linhas.push(`Reserva de férias usada em ${ddmm(r.data)}: ${reais(r.valor)}`)
  const vales = valesDaLinha(l)
  if (vales.length) linhas.push('Vales:', ...vales.map((d) => `${ddmm(d.data)}${d.anterior ? ' (semana anterior)' : ''}: − ${reais(d.valor)}`))
  else if (l.vales) linhas.push(`Vales: − ${reais(l.vales)}`)
  for (const v of l.vales_adiados ?? []) linhas.push(`Vale de ${ddmm(v.data)}: ${reais(v.valor)} (desconta na próxima semana)`)

  const partes = [
    `Olá, ${primeiroNome(l.nome)}!\n*Pagamento da prestação de serviço* · semana de ${ddmm(inicioExtrato(l, de))} a ${ddmm(ate)}`,
    linhas.join('\n'),
    `Total: ${reais(aReceberNoExtrato(l))}`,
    l.saldo_seguinte ? `Ficou ${sinal(l.saldo_seguinte)} (descontos maiores que o ganho): desconto na próxima semana.` : '',
    `*${nomeEmpresa()}*`,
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
