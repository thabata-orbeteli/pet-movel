/**
 * Cobrança do mês (T54): texto do requisito e fila de envio pelo WhatsApp.
 * Quem entra: só a fatura mais recente de cada cliente (já carrega o saldo das anteriores), com saldo em
 * aberto, não bloqueada, ainda não enviada ou marcada "reenviar". Sem pagador principal com WhatsApp ou com
 * serviço sem preço (a página do link não mostraria o Pix; R51): vai para as pendências.
 */
import { formatarReais } from './formatos'
import { rotuloMes, somarMeses } from './fechamento'

export type DiaCobranca = { data: string; pets: { pet: string; servicos: string[] }[] }
export type DadosTexto = {
  nome: string
  mes: string
  dias: DiaCobranca[]
  saldoAnterior: number
  /** o que falta pagar (saldo anterior + total − pagamentos) */
  emAberto: number
  chavePix: string
  link: string
}

const valor = (v: number) => formatarReais(v).replace(/^R\$\s/, '')
const ddmm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`

export function textoCobranca(d: DadosTexto): string {
  const mes = rotuloMes(d.mes).split(' ')[0]
  const anterior = rotuloMes(somarMeses(d.mes, -1)).split(' ')[0]
  const linhas = d.dias.map((x) => `${ddmm(x.data)} · ${x.pets.map((p) => `${p.pet} (${p.servicos.map((s) => s.toLowerCase()).join(', ')})`).join(' · ')}`)
  const partes = [
    `Boa tarde, ${d.nome}! Segue o fechamento de ${mes.toUpperCase()}:`,
    linhas.join('\n'),
  ]
  if (d.saldoAnterior > 0) partes.push(`Saldo de ${anterior}: R$ ${valor(d.saldoAnterior)}`)
  if (d.saldoAnterior < 0) partes.push(`Crédito de ${anterior}: R$ ${valor(-d.saldoAnterior)}`)
  partes.push(
    `Total: R$ ${valor(d.emAberto)}`,
    `PIX - CNPJ: ${d.chavePix}\nDetalhes e Pix copia e cola: ${d.link}`,
    'Por gentileza, caso seja transferência via PIX, enviar comprovante.',
    'Grato\nSTUDIO PET MÓVEL - Carlos',
  )
  return partes.filter((p) => p !== '').join('\n\n')
}

export type FaturaParaEnvio = {
  id: string
  clienteId: string
  cliente: string
  mes: string
  emAberto: number
  bloqueada: boolean
  /** serviços finalizados sem preço gravado no mês da fatura */
  semPreco: number
  enviada: boolean
  reenviar: boolean
  pagador: { nome: string; whatsapp: string } | null
}
/** `link`: onde resolver (ficha do cliente ou a fatura) */
export type Pendencia = { fatura: FaturaParaEnvio; motivo: string; link: string }

export function filaDeEnvio(faturas: FaturaParaEnvio[]): { fila: FaturaParaEnvio[]; pendencias: Pendencia[] } {
  const maisRecente = new Map<string, FaturaParaEnvio>()
  for (const f of faturas) {
    const atual = maisRecente.get(f.clienteId)
    if (!atual || f.mes > atual.mes) maisRecente.set(f.clienteId, f)
  }
  const fila: FaturaParaEnvio[] = []
  const pendencias: Pendencia[] = []
  for (const f of [...maisRecente.values()].sort((a, b) => a.cliente.localeCompare(b.cliente, 'pt-BR'))) {
    if (f.bloqueada || (f.enviada && !f.reenviar)) continue
    // antes do "em aberto": o serviço sem preço pode ser justamente o que falta cobrar (total 0)
    if (f.semPreco > 0) pendencias.push({ fatura: f, motivo: 'serviço sem preço: preencha o valor', link: `/admin/faturas/${f.id}` })
    else if (f.emAberto <= 0) continue
    else if (!f.pagador || !f.pagador.whatsapp) {
      pendencias.push({ fatura: f, motivo: 'sem contato pagador principal com WhatsApp', link: `/admin/clientes/${f.clienteId}` })
    }
    else fila.push(f)
  }
  return { fila, pendencias }
}

/** Primeiro nome para a saudação */
export const primeiroNome = (nome: string) => nome.trim().split(/\s+/)[0] ?? ''

export function linkWhatsApp(whatsapp: string, texto: string): string {
  return `https://wa.me/${whatsapp.replace(/\D/g, '')}?text=${encodeURIComponent(texto)}`
}
