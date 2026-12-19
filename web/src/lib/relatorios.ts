/** Contas da tela Relatórios (T77). */
import { primeiroNome } from './cobranca'
import { formatarReais } from './formatos'
import type { FluxoCaixa, LinhaNf, LinhaPrestador, NfMes, NotasFiscaisMes, PagamentosContador, Relatorios } from '../dados/relatorios'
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

export type ColunaPrestador = 'nome' | 'dias' | 'pets' | 'pets_por_dia' | 'intervalo_min' | 'espera_entregar_min'
  | 'espera_buscar_min' | 'tempo_servico_min' | 'tosas' | 'problemas'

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

/** Ordena por uma coluna; vazios sempre no fim; empate pelo nome. Por "pets por dia", poucos dias sempre no fim. */
export function ordenarPrestadores(linhas: LinhaPrestador[], coluna: ColunaPrestador, crescente: boolean): LinhaPrestador[] {
  return [...linhas].sort((a, b) => {
    if (coluna === 'pets_por_dia' && poucosDias(a) !== poucosDias(b)) return poucosDias(a) ? 1 : -1
    if (coluna === 'nome') return (crescente ? 1 : -1) * a.nome.localeCompare(b.nome, 'pt-BR')
    const x = a[coluna]
    const y = b[coluna]
    if (x === null && y === null) return a.nome.localeCompare(b.nome, 'pt-BR')
    if (x === null) return 1
    if (y === null) return -1
    return (crescente ? x - y : y - x) || a.nome.localeCompare(b.nome, 'pt-BR')
  })
}

/** "48 min" / "—" */
export const minutos = (m: number | null | undefined) => (m === null || m === undefined ? '—' : `${m} min`)

const r$ = (v: number | null | undefined) => (v === null || v === undefined ? null : { reais: v })

/** Abas de cada relatório para baixar em .xlsx (T78): uma planilha por bloco da tela. */
export function abasNumeros(g: Relatorios['geral'], nomeAtual: string, nomeAnterior: string): Aba[] {
  const itens: [string, keyof Relatorios['geral']['atual'], boolean][] = [
    ['Faturamento', 'faturamento', true], ['Visitas', 'visitas', false], ['Atendimentos', 'atendimentos', false],
    ['Pets atendidos', 'pets_atendidos', false], ['Clientes ativos', 'clientes_ativos', false],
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
    nome: 'Procedimentos', colunas: ['Serviço', 'Quantidade', 'Porte P', 'Porte M', 'Porte G', ...vans],
    linhas: lista.map((p) => [p.servico, p.quantidade, p.por_porte.P, p.por_porte.M, p.por_porte.G,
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
    { nome: 'Condomínios', colunas: ['Complexo', 'Condomínio', 'Clientes'],
      linhas: c.condominios.flatMap((x) => x.condominios.map((cd) => [x.complexo ?? '', cd.nome, cd.clientes])) },
    { nome: 'Maiores faturas', colunas: ['Cliente', 'Total'], linhas: c.maiores_faturas.map((x) => [x.nome, r$(x.total)]) },
    { nome: 'Espera para entregar', colunas: ['Cliente', 'Minutos (média)', 'Atendimentos'],
      linhas: c.esperam_entregar.map((x) => [x.nome, x.minutos, x.n]) },
    { nome: 'Espera para buscar', colunas: ['Cliente', 'Minutos (média)', 'Atendimentos'],
      linhas: c.esperam_buscar.map((x) => [x.nome, x.minutos, x.n]) },
  ]
}

export function abasResultado(r: Relatorios['resultado'], ret?: Relatorios['retirada']): Aba[] {
  const cols: [keyof Relatorios['resultado']['total'], string][] = [
    ['visitas', 'Visitas'], ['atendimentos', 'Atendimentos'], ['faturamento', 'Faturamento'], ['despesas_van', 'Despesas da van'],
    ['prestadores', 'Prestadores'], ['margem', 'Margem da van'], ['receitas', 'Receitas'], ['rateio', 'Rateio'], ['das', 'DAS'],
    ['reservas', 'Reserva de férias'], ['resultado', 'Resultado'],
  ]
  const comRetirada = !!ret?.confirmada
  const parte = new Map((ret?.vans ?? []).map((v) => [v.van_id, v]))
  const linha = (nome: string, v: Relatorios['resultado']['total'], van?: string) => {
    const base = [nome, ...cols.map(([k]) => (k === 'visitas' || k === 'atendimentos' ? v[k] : r$(v[k])))]
    if (!comRetirada) return base
    const ret_ = van ? parte.get(van)?.retirada ?? 0 : ret!.confirmada!.valor
    return [...base, r$(ret_), r$(v.resultado - ret_)]
  }
  return [{
    nome: 'Resultado por van',
    colunas: ['Van', ...cols.map(([, rot]) => rot), ...(comRetirada ? ['Retirada do sócio', 'Fica na empresa'] : [])],
    linhas: [...r.vans.map((v) => linha(v.nome, v, v.van_id)), linha('Total', r.total)],
  }]
}

export function abasPrestadores(l: Relatorios['prestadores']): Aba[] {
  return [{
    nome: 'Prestadores',
    colunas: ['Prestador', 'Função', 'Dias', 'Atendimentos', 'Pets', 'Pets por dia', 'Intervalo entre finalizações (min)',
      'Espera para entregar (min)', 'Espera para buscar (min)', 'Tempo de serviço (min)', 'Com os dois toques', 'Tosas',
      'Recados', 'Recados de problema'],
    linhas: l.map((p) => [p.nome, p.funcao, p.dias, p.atendimentos, p.pets, p.pets_por_dia, p.intervalo_min,
      p.espera_entregar_min, p.espera_buscar_min, p.tempo_servico_min, p.tempo_servico_n, p.tosas, p.recados, p.problemas]),
  }]
}

/** "Angela + Rui" (profissional + motorista); quem faltou na escala aparece como "sem motorista"/"sem profissional". */
export function nomeDupla(d: Relatorios['duplas'][number]): string {
  return `${d.profissional ?? 'sem profissional'} + ${d.motorista ?? 'sem motorista'}`
}

export function abasDuplas(l: Relatorios['duplas']): Aba[] {
  return [{
    nome: 'Duplas',
    colunas: ['Profissional', 'Motorista', 'Dias juntos', 'Atendimentos', 'Pets', 'Pets por dia', 'Intervalo entre finalizações (min)',
      'Espera para entregar (min)', 'Espera para buscar (min)', 'Tempo de serviço (min)', 'Com os dois toques', 'Tosas',
      'Recados', 'Recados de problema', `Avisar ${oResponsavel()}`, 'Faturamento', 'Faturamento por dia'],
    linhas: l.map((d) => [d.profissional ?? '', d.motorista ?? '', d.dias, d.atendimentos, d.pets, d.pets_por_dia, d.intervalo_min,
      d.espera_entregar_min, d.espera_buscar_min, d.tempo_servico_min, d.tempo_servico_n, d.tosas, d.recados, d.problemas, d.avisos,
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
    ['Receitas avulsas', f.receitas_avulsas],
    ['Despesas do mês', -f.despesas],
    ['Gastos do caixa das vans', -f.gastos_caixa],
    ['Prestadores pagos (pelo dia do "Pago")', -f.prestadores],
    ['Vales', -f.vales],
    ['Retirada do sócio', -(f.retirada ?? 0)],
  ]
}

export function abasFluxo(f: FluxoCaixa): Aba[] {
  return [{
    nome: 'Fluxo de caixa', colunas: ['Item', 'Valor'],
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
    nome: 'NF do mês',
    colunas: ['Prestador', 'Semana', 'Comissões', 'Extra', 'Correções', 'Ajuste à mão', 'Total da NF', 'Semanas pagas'],
    linhas: n.pessoas.map((p) => [p.nome, { reais: p.semana }, { reais: p.comissoes }, { reais: p.extra }, { reais: p.correcoes },
      { reais: p.ajuste }, { reais: p.total }, p.semanas_pagas.length]),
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
    colunas: ['Data', 'Fornecedor', 'CNPJ', 'Descrição', 'Categoria', 'Forma', 'Valor', 'NF', 'Valor da NF do prestador', 'Sem NF'],
    linhas: [
      ...p.linhas.map((l) => [dataBr(l.data), l.fornecedor ?? '', formatarCnpj(l.cnpj), l.descricao ?? '', l.categoria ?? '',
        rotuloForma(l.forma), r$(l.valor), l.nf ?? '', r$(l.valor_nf), l.sem_nf ? 'SEM NF' : '']),
      ['Total', '', '', '', '', '', r$(p.total), '', '', ''],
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
    linhas: [...linhasNotas(n).map((l) => [l.nota, l.tomador, l.documento, r$(l.valor)]), ['Total', '', '', r$(n.total)]],
  }]
}

/** Texto para colar (contadora ou portal da prefeitura): uma nota por linha e o total. */
export function textoNotasFiscais(n: NotasFiscaisMes, mes: string): string {
  const linhas = linhasNotas(n).map((l) => `${l.nota}. ${l.tomador}${l.documento ? ` (${l.documento})` : ''}: ${formatarReais(l.valor)}`)
  return [`Notas fiscais de ${mes}`, ...linhas, `Total: ${formatarReais(n.total)}`].join('\n')
}
