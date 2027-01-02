/** Contas da tela Relatórios (T77). */
import { primeiroNome } from './cobranca'
import { formatarReais } from './formatos'
import type { FluxoCaixa, LinhaNf, LinhaPrestador, NfMes, NotasFiscaisMes, PagamentosContador, Relatorios } from '../dados/relatorios'
import { DIAS_SEMANA } from './painel'
import type { Aba } from './planilha'
import { oResponsavel } from './empresa'

export type Variacao = { texto: string; sinal: 1 | 0 | -1 }

/**
 * Variação para o mês anterior em porcentagem, com sinal: "+ 12%", "− 3%", "igual" (D-110). Abaixo de 1% mostra uma
 * casa ("+ 0,4%"). Nulo quando um dos dois meses não tem o número (ex.: em aberto de mês sem faturas) ou quando o
 * mês anterior é zero (não há porcentagem).
 */
export function variacao(atual: number | null, anterior: number | null): Variacao | null {
  if (atual === null || anterior === null) return null
  const dif = Math.round((atual - anterior) * 100) / 100
  if (dif === 0) return { texto: 'igual', sinal: 0 }
  if (anterior === 0) return null
  const pct = Math.abs(dif / anterior) * 100
  const casas = pct < 1 ? 1 : 0
  const texto = pct.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas })
  return { texto: `${dif > 0 ? '+' : '−'} ${texto}%`, sinal: dif > 0 ? 1 : -1 }
}

export type ColunaPrestador = 'nome' | 'dias' | 'pets' | 'pets_por_dia' | 'intervalo_min'
  | 'tempo_servico_min' | 'tosas' | 'problemas'

/**
 * Quem veio menos que isso no mês fica no fim da classificação por pets por dia, marcado "poucos dias"
 * (Thábata 19/12/2026: comparar pela proporção dos dias, sem que 1 ou 2 dias bons fiquem no topo).
 */
export const MIN_DIAS_CLASSIFICAR = 3
export const poucosDias = (l: Pick<LinhaPrestador, 'dias'>) => l.dias < MIN_DIAS_CLASSIFICAR

/** "4,5 por dia em 4 dias" (· poucos dias) */
export function textoPorDia(l: Pick<LinhaPrestador, 'dias' | 'pets_por_dia'>): string {
  if (l.pets_por_dia === null) return '—'
  const n = l.pets_por_dia.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
  return `${n} por dia em ${l.dias} ${l.dias === 1 ? 'dia' : 'dias'}${poucosDias(l) ? ' · poucos dias' : ''}`
}

/** Classificação por pets por dia (maior primeiro); quem tem poucos dias vai para o fim; empate pelo nome. */
export function classificarPorDia<T extends Pick<LinhaPrestador, 'dias' | 'pets_por_dia' | 'nome'>>(linhas: T[]): T[] {
  return [...linhas].sort((a, b) => Number(poucosDias(a)) - Number(poucosDias(b))
    || (b.pets_por_dia ?? -1) - (a.pets_por_dia ?? -1) || a.nome.localeCompare(b.nome, 'pt-BR'))
}

/** Compara dois números de uma coluna; vazios sempre no fim, nos dois sentidos. 0 = empate. */
function compararNumeros(x: number | null, y: number | null, crescente: boolean): number {
  if (x === null || y === null) return Number(x === null) - Number(y === null)
  return crescente ? x - y : y - x
}

/** Ordena por uma coluna; vazios sempre no fim; empate pelo nome. Por "pets por dia", poucos dias sempre no fim. */
export function ordenarPrestadores(linhas: LinhaPrestador[], coluna: ColunaPrestador, crescente: boolean): LinhaPrestador[] {
  const nome = (a: LinhaPrestador, b: LinhaPrestador) => a.nome.localeCompare(b.nome, 'pt-BR')
  return [...linhas].sort((a, b) => {
    if (coluna === 'pets_por_dia' && poucosDias(a) !== poucosDias(b)) return poucosDias(a) ? 1 : -1
    if (coluna === 'nome') return (crescente ? 1 : -1) * nome(a, b)
    return compararNumeros(a[coluna], b[coluna], crescente) || nome(a, b)
  })
}

/** "48 min" / "—" */
export const minutos = (m: number | null | undefined) => (m === null || m === undefined ? '—' : `${m} min`)

const r$ = (v: number | null | undefined) => (v === null || v === undefined ? null : { reais: v })

/** Abas de cada relatório para baixar em .xlsx (T78): uma planilha por bloco da tela. */
export function abasNumeros(g: Relatorios['geral'], nomeAtual: string, nomeAnterior: string): Aba[] {
  const itens: [string, keyof Relatorios['geral']['atual'], boolean][] = [
    ['Faturamento', 'faturamento', true], ['Visitas', 'visitas', false], ['Pets atendidos', 'pets_atendidos', false],
    ['Total de serviços', 'servicos', false], ['Clientes ativos', 'clientes_ativos', false],
    ['Média por cliente', 'media_por_cliente', true], ['Em aberto', 'em_aberto', true],
  ]
  return [{
    nome: 'Números do mês', colunas: ['Número', nomeAtual, nomeAnterior, 'Diferença'],
    linhas: itens.map(([rot, k, reais]) => {
      const a = g.atual[k] as number | null
      const b = g.anterior[k] as number | null
      const dif = a === null || b === null ? null : Math.round((a - b) * 100) / 100
      return reais ? [rot, r$(a), r$(b), r$(dif)] : [rot, a, b, dif]
    }),
  }]
}

export function abasProcedimentos(lista: Relatorios['procedimentos']): Aba[] {
  const vans = [...new Set(lista.flatMap((p) => p.por_van.map((v) => v.van)))].sort((a, b) => a.localeCompare(b, 'pt-BR'))
  return [{
    nome: 'Procedimentos', colunas: ['Serviço', 'Quantidade', 'Porte P', 'Porte M', 'Porte G', 'Porte GG', ...vans],
    linhas: lista.map((p) => [p.servico, p.quantidade, p.por_porte.P, p.por_porte.M, p.por_porte.G, p.por_porte.GG ?? 0,
      ...vans.map((v) => p.por_van.find((x) => x.van === v)?.quantidade ?? 0)]),
  }]
}

export function abasClientes(c: Relatorios['clientes']): Aba[] {
  const f = c.frequencias
  return [
    { nome: 'Novos', colunas: ['Cliente', 'Primeiro atendimento'], linhas: c.novos.map((x) => [x.nome, x.primeiro]) },
    { nome: 'Pararam', colunas: ['Cliente', 'Último atendimento', 'Dias'], linhas: c.pararam.map((x) => [x.nome, x.ultimo, x.dias]) },
    { nome: 'Frequências', colunas: ['Frequência', 'Clientes'],
      linhas: [['Semanal', f.semanal], ['Quinzenal', f.quinzenal], ['Mensal', f.mensal], ['Avulso', f.avulso]] },
  ]
}

type TotalResultado = Relatorios['resultado']['total']
const cent = (v: number) => Math.round(v * 100) / 100

/** Os três números do Resultado do mês (U86). Sobrou é o `resultado` do banco; saiu = entrou − sobrou, por grupo. */
export function entrouSaiuSobrou(t: TotalResultado): { entrou: number; saiu: number; sobrou: number } {
  return {
    entrou: cent(t.faturamento + t.receitas),
    saiu: cent(t.despesas_van + t.prestadores + t.rateio + t.das + t.reservas),
    sobrou: t.resultado,
  }
}

export type LinhaDoResultado = { rotulo: string; dinheiro: boolean; soma: boolean; total: number; vans: number[] }

/** Linhas do Resultado do mês: o que entrou, o que saiu por grupo e o que sobrou, no total e por van (tela e planilha). */
export function linhasResultado(r: Relatorios['resultado'], ret?: Relatorios['retirada']): LinhaDoResultado[] {
  const linha = (rotulo: string, valor: (t: TotalResultado) => number, soma = false, dinheiro = true): LinhaDoResultado =>
    ({ rotulo, dinheiro, soma, total: valor(r.total), vans: r.vans.map(valor) })
  const linhas = [
    linha('Atendimentos', (t) => t.atendimentos, false, false),
    linha('Faturamento', (t) => t.faturamento),
    linha('Receitas', (t) => t.receitas),
    linha('Entrou', (t) => entrouSaiuSobrou(t).entrou, true),
    linha('Despesas da van', (t) => t.despesas_van),
    linha('Prestadores', (t) => t.prestadores),
    linha('Rateio', (t) => t.rateio),
    linha('Impostos', (t) => t.das),
    linha('Férias', (t) => t.reservas),
    linha('Saiu', (t) => entrouSaiuSobrou(t).saiu, true),
    linha('Sobrou', (t) => t.resultado, true),
  ]
  const c = ret?.confirmada
  if (c) {
    const parte = new Map(ret.vans.map((v) => [v.van_id, v.retirada ?? 0]))
    const vans = r.vans.map((v) => parte.get(v.van_id) ?? 0)
    linhas.push(
      { rotulo: 'Retirada do sócio', dinheiro: true, soma: false, total: c.valor, vans },
      { rotulo: 'Fica na empresa', dinheiro: true, soma: true, total: cent(r.total.resultado - c.valor), vans: r.vans.map((v, i) => cent(v.resultado - vans[i])) },
    )
  }
  return linhas
}

export function abasResultado(r: Relatorios['resultado'], ret?: Relatorios['retirada']): Aba[] {
  return [{
    nome: 'Resultado do mês', colunas: ['Item', 'Total', ...r.vans.map((v) => v.nome)],
    linhas: linhasResultado(r, ret).map((l) => [l.rotulo, ...[l.total, ...l.vans].map((v) => (l.dinheiro ? r$(v) : v))]),
  }]
}

export type DiaSemana = { dia: number; nome: string; pets: number; dias: number; faturamento: number; media: number | null }

/** Junta os pets (painel_negocio) e o faturamento (previsao_indicadores) por dia da semana; 1 = segunda. */
export function juntarDiasSemana(
  pets: { dia_semana: number; pets: number }[], fat: { dia_semana: number; dias: number; faturamento: number; media: number | null }[],
): DiaSemana[] {
  const p = new Map(pets.map((x) => [x.dia_semana, x.pets]))
  const f = new Map(fat.map((x) => [x.dia_semana, x]))
  return [1, 2, 3, 4, 5, 6, 7].filter((d) => p.has(d) || f.has(d)).map((d) => ({
    dia: d, nome: DIAS_SEMANA[d], pets: p.get(d) ?? 0, dias: f.get(d)?.dias ?? 0, faturamento: f.get(d)?.faturamento ?? 0, media: f.get(d)?.media ?? null,
  }))
}

export function abasDiasSemana(l: DiaSemana[]): Aba[] {
  return [{
    nome: 'Dias da semana', colunas: ['Dia da semana', 'Pets', 'Dias com atendimento', 'Faturamento', 'Média por dia'],
    linhas: l.map((d) => [d.nome, d.pets, d.dias, r$(d.faturamento), r$(d.media)]),
  }]
}

export function abasPrestadores(l: Relatorios['prestadores']): Aba[] {
  return [{
    nome: 'O que cada um fez',
    colunas: ['Prestador', 'Função', 'Dias', 'Atendimentos', 'Pets', 'Pets por dia', 'Intervalo entre finalizações (min)',
      'Tempo de serviço (min)', 'Com os dois toques', 'Tosas',
      'Recados', 'Recados de problema'],
    linhas: l.map((p) => [p.nome, p.funcao, p.dias, p.atendimentos, p.pets, p.pets_por_dia, p.intervalo_min,
      p.tempo_servico_min, p.tempo_servico_n, p.tosas, p.recados, p.problemas]),
  }]
}

/** "Angela + Rui" (profissional + motorista); quem faltou na escala aparece como "sem motorista"/"sem profissional". */
export function nomeDupla(d: Relatorios['duplas'][number]): string {
  return `${d.profissional ?? 'sem profissional'} + ${d.motorista ?? 'sem motorista'}`
}

export type ColunaDupla = 'dupla' | 'dias' | 'pets' | 'pets_por_dia' | 'intervalo_min' | 'tempo_servico_min' | 'tosas'
  | 'problemas' | 'avisos' | 'faturamento' | 'faturamento_por_dia'

/** Ordena as duplas por uma coluna; vazios sempre no fim; empate pelo nome da dupla. */
export function ordenarDuplas(linhas: Relatorios['duplas'], coluna: ColunaDupla, crescente: boolean): Relatorios['duplas'] {
  const nome = (a: Relatorios['duplas'][number], b: Relatorios['duplas'][number]) => nomeDupla(a).localeCompare(nomeDupla(b), 'pt-BR')
  return [...linhas].sort((a, b) => (coluna === 'dupla'
    ? (crescente ? 1 : -1) * nome(a, b)
    : compararNumeros(a[coluna], b[coluna], crescente) || nome(a, b)))
}

export function abasDuplas(l: Relatorios['duplas']): Aba[] {
  return [{
    nome: 'Duplas',
    colunas: ['Profissional', 'Motorista', 'Dias juntos', 'Atendimentos', 'Pets', 'Pets por dia', 'Intervalo entre finalizações (min)',
      'Tempo de serviço (min)', 'Com os dois toques', 'Tosas',
      'Recados', 'Recados de problema', `Avisar ${oResponsavel()}`, 'Faturamento', 'Faturamento por dia'],
    linhas: l.map((d) => [d.profissional ?? '', d.motorista ?? '', d.dias, d.atendimentos, d.pets, d.pets_por_dia, d.intervalo_min,
      d.tempo_servico_min, d.tempo_servico_n, d.tosas, d.recados, d.problemas, d.avisos,
      r$(d.faturamento), r$(d.faturamento_por_dia)]),
  }]
}

export const SITUACAO_MULTA: Record<Relatorios['multas'][number]['situacao'], string> = {
  paga: 'Paga', em_aberto: 'Em aberto', vencida: 'Vencida',
}

/** "10/11/2026 09:15" no horário de Brasília. */
export function dataHoraMulta(iso: string): string {
  return new Date(iso).toLocaleString('pt-BR', {
    timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
  }).replace(',', '')
}

/** "2026-12-20" → "20/12/2026". */
export function dataBr(d: string | null): string {
  return d ? d.split('-').reverse().join('/') : ''
}

export function abasMultas(l: Relatorios['multas']): Aba[] {
  return [{
    nome: 'Multas',
    colunas: ['Data e hora', 'Van', 'Local', 'Descrição', 'Valor', 'Vencimento', 'Situação', 'Pago em', 'Motorista', 'Profissional'],
    linhas: l.map((m) => [dataHoraMulta(m.data_hora), m.van, m.local ?? '', m.descricao ?? '', r$(m.valor), dataBr(m.vencimento),
      SITUACAO_MULTA[m.situacao], dataBr(m.pago_em), m.motorista, m.profissional]),
  }]
}

/** Linhas do fluxo de caixa: [rótulo, valor com sinal] na ordem da tela e da planilha. */
export function linhasFluxo(f: FluxoCaixa): [string, number][] {
  return [
    ['Recebido dos clientes (pela data do pagamento)', f.recebido],
    // só para quem tem parceiro que deposita para o sócio
    ...(f.parceiro_socio ? [['Clientes de parceiro, pagos direto ao sócio', f.parceiro_socio] as [string, number]] : []),
    ...(f.recebido_antes ? [['Recebido do mês anterior ao app', f.recebido_antes] as [string, number]] : []),
    ['Outras receitas', f.receitas_avulsas],
    ['Despesas do mês', -f.despesas],
    ['Gastos do caixa das vans', -f.gastos_caixa],
    ['Prestadores pagos (pelo dia do "Pago")', -f.prestadores],
    ['Vales', -f.vales],
    ['Retirada do sócio', -(f.retirada ?? 0)],
  ]
}

export function abasFluxo(f: FluxoCaixa): Aba[] {
  return [{
    nome: 'Entradas e saídas', colunas: ['Item', 'Valor'],
    linhas: [...linhasFluxo(f).map(([rot, v]) => [rot, { reais: v }]), ['Entradas', { reais: f.entradas }],
      ['Saídas', { reais: -f.saidas }], ['Saldo do mês', { reais: f.saldo }]],
  }]
}

/**
 * Texto da NF do mês de uma pessoa para mandar pelo WhatsApp (R87; curto, só o valor: D-122):
 * "Olá, José! Valor da nota de novembro: R$ …".
 */
export function textoNf(l: LinhaNf, rotuloDoMes: string): string {
  const mes = rotuloDoMes.toLowerCase().split(' ')[0]
  return `Olá, ${primeiroNome(l.nome)}! Valor da nota de ${mes}: ${formatarReais(l.total)}`
}

export function abasNf(n: NfMes): Aba[] {
  return [{
    nome: 'Nota Fiscal',
    colunas: ['Prestador', 'Semana', 'Comissões', 'Extra', 'Correções', 'Ajuste à mão', 'Férias', 'Vale adiantado', 'Vale já recebido', 'Contas da empresa', 'Total da NF', 'Semanas pagas'],
    linhas: n.pessoas.map((p) => [p.nome, { reais: p.semana }, { reais: p.comissoes }, { reais: p.extra }, { reais: p.correcoes },
      { reais: p.ajuste }, { reais: p.ferias ?? 0 }, { reais: p.vale_adiantado ?? 0 },
      { reais: 0 - (p.vale_anterior ?? 0) }, { reais: p.contas ?? 0 }, { reais: p.total }, p.semanas_pagas.length]),
  }]
}

const FORMAS: Record<string, string> = { pix: 'Pix', boleto: 'Boleto', cartao: 'Cartão', debito: 'Débito', dinheiro: 'Dinheiro' }
/** "pix" → "Pix"; textos montados no banco (ex.: "cartão (fatura 11/2026)") ficam como estão. */
export function rotuloForma(f: string | null): string {
  return f ? FORMAS[f] ?? f : ''
}

/** "12345678000190" → "12.345.678/0001-90"; CPF (11 dígitos) → "123.456.789-01". */
export function formatarCnpj(c: string | null): string {
  if (!c) return ''
  if (c.length === 14) return c.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5')
  if (c.length === 11) return c.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4')
  return c
}

export function abasPagamentos(p: PagamentosContador): Aba[] {
  return [{
    nome: 'Pagamentos do mês',
    colunas: ['Data', 'Fornecedor', 'CNPJ', 'Descrição', 'Categoria', 'Forma', 'Valor', 'NF', 'Valor da NF do prestador', 'Sem NF', 'Pago pelo sócio'],
    linhas: [
      ...p.linhas.map((l) => [dataBr(l.data), l.fornecedor ?? '', formatarCnpj(l.cnpj), l.descricao ?? '', l.categoria ?? '',
        rotuloForma(l.forma), r$(l.valor), l.nf ?? '', r$(l.valor_nf), l.sem_nf ? 'SEM NF' : '', l.pago_por_socio ?? '']),
      ['Total', '', '', '', '', '', r$(p.total), '', '', '', ''],
      ...(p.total_socio ? [
        ['Pago pelo sócio (já está nas retiradas do extrato)', '', '', '', '', '', r$(p.total_socio), '', '', '', ''],
        ['Pago pela conta da empresa', '', '', '', '', '', r$(Math.round((p.total - p.total_socio) * 100) / 100), '', '', '', ''],
      ] : []),
    ],
  }]
}

/** Linhas das notas do mês (U35): uma por cliente marcado e a nota sem tomador por último. */
export function linhasNotas(n: NotasFiscaisMes): { nota: string; tomador: string; documento: string; valor: number }[] {
  return [
    ...n.notas.map((x, i) => ({ nota: String(i + 1), tomador: x.nome, documento: x.sem_cpf ? 'sem CPF' : formatarCnpj(x.documento), valor: x.valor })),
    { nota: String(n.notas.length + 1), tomador: 'Sem tomador', documento: '', valor: n.sem_tomador },
  ]
}

export function abasNotasFiscais(n: NotasFiscaisMes): Aba[] {
  return [{
    nome: 'Notas fiscais do mês',
    colunas: ['Nota', 'Tomador', 'CPF/CNPJ', 'Valor'],
    linhas: [...linhasNotas(n).map((l) => [l.nota, l.tomador, l.documento, r$(l.valor)]), ['Total', '', '', r$(n.total)],
      ...(n.fora ?? []).map((f) => ['Fora da NF', `Clientes de ${f.parceiro}`, '', r$(f.valor)])],
  }]
}

/** Texto para colar (contadora ou portal da prefeitura): uma nota por linha e o total. */
export function textoNotasFiscais(n: NotasFiscaisMes, mes: string): string {
  const linhas = linhasNotas(n).map((l) => `${l.nota}. ${l.tomador}${l.documento ? ` (${l.documento})` : ''}: ${formatarReais(l.valor)}`)
  return [`Notas fiscais de ${mes}`, ...linhas, `Total: ${formatarReais(n.total)}`,
    ...(n.fora ?? []).map((f) => `Fora da NF: clientes de ${f.parceiro}, ${formatarReais(f.valor)}`)].join('\n')
}
