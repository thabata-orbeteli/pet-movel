/** Contas da tela Relatórios (T77). */
import { primeiroNome } from './cobranca'
import { formatarReais } from './formatos'
import type { FluxoCaixa, LinhaNf, LinhaPrestador, NfMes, Relatorios } from '../dados/relatorios'
import type { Aba } from './planilha'

export type Variacao = { texto: string; sinal: 1 | 0 | -1 }

/**
 * Diferença para o mês anterior, com sinal: "+ R$ 235,00", "− 3", "igual". Nulo quando um dos dois meses não tem o
 * número (ex.: em aberto de mês sem faturas).
 */
export function variacao(atual: number | null, anterior: number | null, reais: boolean): Variacao | null {
  if (atual === null || anterior === null) return null
  const dif = Math.round((atual - anterior) * 100) / 100
  if (dif === 0) return { texto: 'igual', sinal: 0 }
  const abs = Math.abs(dif)
  const valor = reais ? formatarReais(abs) : abs.toLocaleString('pt-BR')
  return { texto: `${dif > 0 ? '+' : '−'} ${valor}`, sinal: dif > 0 ? 1 : -1 }
}

export type ColunaPrestador = 'nome' | 'dias' | 'pets' | 'pets_por_dia' | 'intervalo_min' | 'espera_entregar_min'
  | 'espera_buscar_min' | 'tempo_servico_min' | 'tosas' | 'problemas'

/** Ordena por uma coluna; vazios sempre no fim; empate pelo nome. */
export function ordenarPrestadores(linhas: LinhaPrestador[], coluna: ColunaPrestador, crescente: boolean): LinhaPrestador[] {
  return [...linhas].sort((a, b) => {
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
    { nome: 'Condomínios', colunas: ['Condomínio', 'Clientes'], linhas: c.condominios.map((x) => [x.nome, x.clientes]) },
    { nome: 'Maiores faturas', colunas: ['Cliente', 'Total'], linhas: c.maiores_faturas.map((x) => [x.nome, r$(x.total)]) },
    { nome: 'Espera para entregar', colunas: ['Cliente', 'Minutos (média)', 'Atendimentos'],
      linhas: c.esperam_entregar.map((x) => [x.nome, x.minutos, x.n]) },
    { nome: 'Espera para buscar', colunas: ['Cliente', 'Minutos (média)', 'Atendimentos'],
      linhas: c.esperam_buscar.map((x) => [x.nome, x.minutos, x.n]) },
  ]
}

export function abasResultado(r: Relatorios['resultado']): Aba[] {
  const cols: [keyof Relatorios['resultado']['total'], string][] = [
    ['visitas', 'Visitas'], ['atendimentos', 'Atendimentos'], ['faturamento', 'Faturamento'], ['despesas_van', 'Despesas da van'],
    ['prestadores', 'Prestadores'], ['margem', 'Margem da van'], ['receitas', 'Receitas'], ['rateio', 'Rateio'], ['das', 'DAS'],
    ['reservas', 'Reserva de férias'], ['resultado', 'Resultado'],
  ]
  const linha = (nome: string, v: Relatorios['resultado']['total']) =>
    [nome, ...cols.map(([k]) => (k === 'visitas' || k === 'atendimentos' ? v[k] : r$(v[k])))]
  return [{
    nome: 'Resultado por van', colunas: ['Van', ...cols.map(([, rot]) => rot)],
    linhas: [...r.vans.map((v) => linha(v.nome, v)), linha('Total', r.total)],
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

/** Linhas do fluxo de caixa: [rótulo, valor com sinal] na ordem da tela e da planilha. */
export function linhasFluxo(f: FluxoCaixa): [string, number][] {
  return [
    ['Recebido dos clientes (pela data do pagamento)', f.recebido],
    ['Receitas avulsas', f.receitas_avulsas],
    ['Despesas do mês', -f.despesas],
    ['Gastos do caixa das vans', -f.gastos_caixa],
    ['Prestadores pagos (pelo dia do "Pago")', -f.prestadores],
    ['Vales', -f.vales],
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
 * Texto da NF do mês de uma pessoa para mandar pelo WhatsApp (R87):
 * "Olá, José!" / "*Nota fiscal de novembro de 2026*" / "Semana: …" / "Comissões: …" / "Extra: …" / "Valor da nota: …".
 */
export function textoNf(l: LinhaNf, rotuloDoMes: string): string {
  const r = (v: number) => formatarReais(v)
  const linhas = [
    `Olá, ${primeiroNome(l.nome)}!`,
    `*Nota fiscal de ${rotuloDoMes.toLowerCase()}*`,
    '',
    `Semana: ${r(l.semana)}`,
    `Comissões: ${r(l.comissoes)}`,
    ...(l.extra ? [`Extra: ${r(l.extra)}`] : []),
    ...(l.correcoes ? [`Correções de semanas anteriores: ${l.correcoes < 0 ? '− ' : ''}${r(Math.abs(l.correcoes))}`] : []),
    `*Valor da nota: ${r(l.total)}*`,
    '',
    '*Studio Pet Móvel*',
  ]
  return linhas.join('\n')
}

export function abasNf(n: NfMes): Aba[] {
  return [{
    nome: 'NF do mês',
    colunas: ['Prestador', 'Semana', 'Comissões', 'Extra', 'Correções', 'Total da NF', 'Ajuste à mão (fora do total)', 'Semanas pagas'],
    linhas: n.pessoas.map((p) => [p.nome, { reais: p.semana }, { reais: p.comissoes }, { reais: p.extra }, { reais: p.correcoes },
      { reais: p.total }, { reais: p.ajuste }, p.semanas_pagas.length]),
  }]
}
