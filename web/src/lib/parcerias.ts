/**
 * Parcerias (Thábata 18/12):
 * - receitas de parceria: comissão que um parceiro (ex.: Petlove) deposita; o Studio emite a NF para ele;
 * - clientes da parceria: relatório "Clientes <parceiro>" (ex.: Clientes Adriano), com os atendimentos do mês dos
 *   clientes marcados, que o Carlos manda ao parceiro (ele cobra os clientes e repassa o valor).
 */
import { rotuloMes } from './fechamento'
import { formatarReais } from './formatos'
import type { Aba, Celula } from './planilha'

export type ReceitaParceria = {
  id: string
  data: string
  mes: string
  parceiroId: string
  parceiro: string
  descricao: string | null
  valor: number
  /** número da NF emitida para o parceiro; null = ainda não emitida */
  nf: string | null
}

export type ResumoReceitas = {
  doMes: ReceitaParceria[]
  totalMes: number
  /** receitas do mês ainda sem NF */
  semNf: number
  /** do começo do ano até o mês escolhido, por parceiro */
  porParceiroAno: { parceiro: string; total: number; quantidade: number }[]
  totalAno: number
}

const centavos = (v: number) => Math.round(v * 100)

/** `linhas`: receitas de parceria do ano do mês (mês = mês de referência do lançamento). */
export function resumirReceitas(linhas: ReceitaParceria[], mes: string): ResumoReceitas {
  const ate = linhas.filter((l) => l.mes.slice(0, 4) === mes.slice(0, 4) && l.mes <= mes)
  const doMes = linhas.filter((l) => l.mes === mes).sort((a, b) => a.data.localeCompare(b.data) || a.parceiro.localeCompare(b.parceiro))
  const grupos = new Map<string, { parceiro: string; c: number; quantidade: number }>()
  for (const l of ate) {
    const g = grupos.get(l.parceiroId) ?? { parceiro: l.parceiro, c: 0, quantidade: 0 }
    g.c += centavos(l.valor)
    g.quantidade += 1
    grupos.set(l.parceiroId, g)
  }
  const porParceiroAno = [...grupos.values()]
    .map((g) => ({ parceiro: g.parceiro, total: g.c / 100, quantidade: g.quantidade }))
    .sort((a, b) => b.total - a.total || a.parceiro.localeCompare(b.parceiro))
  return {
    doMes,
    totalMes: doMes.reduce((s, l) => s + centavos(l.valor), 0) / 100,
    semNf: doMes.filter((l) => !l.nf).length,
    porParceiroAno,
    totalAno: ate.reduce((s, l) => s + centavos(l.valor), 0) / 100,
  }
}

const dataBr = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`

export function abasReceitas(r: ResumoReceitas, ano: string): Aba[] {
  return [
    {
      nome: 'Receitas do mês',
      colunas: ['Data', 'Parceiro', 'Descrição', 'Valor', 'NF'],
      linhas: [
        ...r.doMes.map((l): Celula[] => [dataBr(l.data), l.parceiro, l.descricao ?? '', { reais: l.valor }, l.nf ?? 'Falta emitir']),
        ['Total', '', '', { reais: r.totalMes }, ''],
      ],
    },
    {
      nome: `Acumulado ${ano}`,
      colunas: ['Parceiro', 'Receitas', 'Total'],
      linhas: [...r.porParceiroAno.map((p): Celula[] => [p.parceiro, p.quantidade, { reais: p.total }]), ['Total', '', { reais: r.totalAno }]],
    },
  ]
}

// ---------------------------------------------------------------- clientes da parceria

/** Atendimento finalizado do mês, como vem do banco (mesmo formato da cobrança). */
export type AtendimentoParceiro = {
  data: string
  cliente_id: string
  itens: { feito: boolean | null; pet: { nome: string } | null; servico: { nome: string } | null; valor: { valor: number | null } | null }[]
}
export type PetDoDia = { pet: string; servicos: string[]; valor: number | null }
export type ClienteDoParceiro = {
  clienteId: string
  cliente: string
  dias: { data: string; pets: PetDoDia[] }[]
  /** ajustes à mão na fatura do mês (desconto com sinal negativo) */
  ajustes: { motivo: string; valor: number }[]
  total: number
  /** algum serviço sem preço gravado: o total fica incompleto */
  semPreco: boolean
  /** o que falta pagar de cada mês anterior (Tata 31/12: quem está em aberto continua no relatório) */
  antes: { mes: string; valor: number }[]
  /** quanto do total do mês já foi pago */
  pago: number
  /** meses anteriores + o que falta deste */
  falta: number
}

/** Faturas do cliente e tudo o que ele já pagou (sem estornos). */
export type ContaCliente = { faturas: { mes: string; total: number }[]; pago: number }

/**
 * Uma linha por cliente marcado que teve atendimento (ou ajuste) no mês, em ordem de nome. Só conta serviço feito
 * (feito diferente de "não"), com o valor gravado na finalização, como a cobrança. Quem ainda deve de meses anteriores
 * aparece mesmo sem atendimento no mês; o que foi pago quita primeiro o mês mais antigo, como na baixa.
 */
export function montarClientesParceiro(
  clientes: { id: string; nome: string }[],
  atendimentos: AtendimentoParceiro[],
  ajustes: Record<string, { motivo: string; valor: number }[]> = {},
  mes = '',
  contas: Record<string, ContaCliente> = {},
): ClienteDoParceiro[] {
  const nomes = new Map(clientes.map((c) => [c.id, c.nome]))
  const porCliente = new Map<string, Map<string, Map<string, { servicos: string[]; c: number | null }>>>()
  for (const a of atendimentos) {
    if (!nomes.has(a.cliente_id)) continue
    const dias = porCliente.get(a.cliente_id) ?? new Map()
    const pets = dias.get(a.data) ?? new Map<string, { servicos: string[]; c: number | null }>()
    for (const i of a.itens) {
      if (i.feito === false || !i.pet || !i.servico) continue
      const p = pets.get(i.pet.nome) ?? { servicos: [], c: 0 }
      const v = i.valor?.valor
      p.servicos.push(i.servico.nome)
      p.c = p.c === null || v === null || v === undefined ? null : p.c + centavos(Number(v))
      pets.set(i.pet.nome, p)
    }
    if (pets.size) dias.set(a.data, pets)
    porCliente.set(a.cliente_id, dias)
  }
  const linhas: ClienteDoParceiro[] = []
  for (const c of clientes) {
    const dias = [...(porCliente.get(c.id) ?? new Map<string, Map<string, { servicos: string[]; c: number | null }>>())]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([data, pets]) => ({
        data,
        pets: [...pets].map(([pet, p]) => ({ pet, servicos: p.servicos, valor: p.c === null ? null : p.c / 100 })),
      }))
    const aj = ajustes[c.id] ?? []
    const conta = contas[c.id]
    let resta = centavos(conta?.pago ?? 0)
    const antes: { mes: string; valor: number }[] = []
    for (const f of [...(conta?.faturas ?? [])].filter((x) => x.mes < mes).sort((a, b) => a.mes.localeCompare(b.mes))) {
      const t = centavos(f.total)
      const quitado = Math.max(Math.min(resta, t), 0)
      resta -= quitado
      if (t > quitado) antes.push({ mes: f.mes, valor: (t - quitado) / 100 })
    }
    if (!dias.length && !aj.length && !antes.length) continue
    const todos = dias.flatMap((d) => d.pets)
    const soma = todos.reduce((s, p) => s + (p.valor === null ? 0 : centavos(p.valor)), 0) + aj.reduce((s, a) => s + centavos(a.valor), 0)
    const pago = Math.max(Math.min(resta, soma), 0)
    linhas.push({ clienteId: c.id, cliente: c.nome, dias, ajustes: aj, total: soma / 100, semPreco: todos.some((p) => p.valor === null),
      antes, pago: pago / 100, falta: (antes.reduce((s, x) => s + centavos(x.valor), 0) + soma - pago) / 100 })
  }
  return linhas.sort((a, b) => a.cliente.localeCompare(b.cliente, 'pt-BR'))
}

export const totalParceiro = (linhas: ClienteDoParceiro[]) => linhas.reduce((s, l) => s + centavos(l.total), 0) / 100

export const faltaParceiro = (linhas: ClienteDoParceiro[]) => linhas.reduce((s, l) => s + centavos(l.falta), 0) / 100
/** Algum pagamento ou saldo de mês anterior: aí o relatório mostra também o que falta pagar. */
export const temConta = (l: ClienteDoParceiro) => l.antes.length > 0 || l.pago > 0

/** Linhas de pagamento de um cliente: [texto, valor], iguais na tela, no texto e na planilha. */
export function linhasConta(l: ClienteDoParceiro): [string, number][] {
  if (!temConta(l)) return []
  return [
    ...l.antes.map((a): [string, number] => [`Em aberto de ${rotuloMes(a.mes)}`, a.valor]),
    ...(l.pago > 0 ? [['Já pago deste mês', -l.pago] as [string, number]] : []),
    ['Falta pagar', l.falta],
  ]
}

/** Texto para mandar ao parceiro (WhatsApp ou e-mail). */
export function textoClientesParceiro(linhas: ClienteDoParceiro[], parceiro: string, nomeDoMes: string): string {
  const partes = [`Clientes ${parceiro} · ${nomeDoMes}`, '']
  for (const l of linhas) {
    partes.push(`*${l.cliente}*`)
    for (const d of l.dias) {
      for (const p of d.pets) {
        partes.push(`${dataBr(d.data).slice(0, 5)} · ${p.pet}: ${p.servicos.join(' + ')} · ${p.valor === null ? 'a confirmar' : formatarReais(p.valor)}`)
      }
    }
    for (const a of l.ajustes) partes.push(`Ajuste: ${a.motivo} · ${formatarReais(a.valor)}`)
    if (l.dias.length || l.ajustes.length) partes.push(`Total: ${formatarReais(l.total)}${l.semPreco ? ' (falta preço)' : ''}`)
    for (const [t, v] of linhasConta(l)) partes.push(`${t}: ${formatarReais(v)}`)
    partes.push('')
  }
  partes.push(`*Total do mês: ${formatarReais(totalParceiro(linhas))}*`)
  if (linhas.some(temConta)) partes.push(`*Falta pagar ao todo: ${formatarReais(faltaParceiro(linhas))}*`)
  return partes.join('\n')
}

export function abasClientesParceiro(linhas: ClienteDoParceiro[], parceiro: string): Aba[] {
  const corpo: Celula[][] = []
  for (const l of linhas) {
    for (const d of l.dias) {
      for (const p of d.pets) corpo.push([l.cliente, dataBr(d.data), p.pet, p.servicos.join(' + '), p.valor === null ? 'a confirmar' : { reais: p.valor }])
    }
    for (const a of l.ajustes) corpo.push([l.cliente, '', '', `Ajuste: ${a.motivo}`, { reais: a.valor }])
    if (l.dias.length || l.ajustes.length) corpo.push([`Total ${l.cliente}`, '', '', '', { reais: l.total }])
    for (const [t, v] of linhasConta(l)) corpo.push([l.cliente, '', '', t, { reais: v }])
  }
  corpo.push(['Total do mês', '', '', '', { reais: totalParceiro(linhas) }])
  if (linhas.some(temConta)) corpo.push(['Falta pagar ao todo', '', '', '', { reais: faltaParceiro(linhas) }])
  return [{ nome: `Clientes ${parceiro}`.slice(0, 31), colunas: ['Cliente', 'Data', 'Pet', 'Serviços', 'Valor'], linhas: corpo }]
}

/** comissao = paga comissão (receita); clientes = só o relatório de clientes do parceiro (Thábata 20/12) */
export type TipoParceiro = 'comissao' | 'clientes'
export const TIPOS_PARCEIRO: { valor: TipoParceiro; rotulo: string }[] = [
  { valor: 'comissao', rotulo: 'Comissão' },
  { valor: 'clientes', rotulo: 'Relatório de clientes' },
]
