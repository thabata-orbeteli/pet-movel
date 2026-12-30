/**
 * Extrato da semana como imagem (R69), para todos os prestadores (Tata 24/12): horas ou diárias dia a dia, comissões
 * dia a dia por tipo, vales, resumo e "A receber". Modelo aprovado pela Thábata em 04/12: `docs/modelos/extrato-bispo.png`.
 * `montarModeloExtrato` é a conta (testada); `desenharExtrato` só desenha o modelo num canvas.
 */
import { formatarReais } from './formatos'
import { nomeEmpresa } from './empresa'
import { inicioExtrato } from './extrato'
import { aReceberNoExtrato, extrasDaLinha, reservaDaLinha, rotuloAjusteSemana, rotuloG, segundaDe, valesAdiadosDaLinha, valesDaLinha, type LinhaSemana } from './semana'
import { somarDiasData } from './pontoAdmin'

export type ComissaoExtrato = { prestador_id: string | null; data: string; tipo: string; valor: number; pendente: boolean; g: boolean }
export type PontoExtrato = { data: string; entrada: string | null; saida: string | null }

export type LinhaHoras = { dia: string; entrada: string; saida: string; horas: string }
export type LinhaComissoes = { dia: string; qtd: (number | null)[]; valor: number }
export type ValorRotulado = { rotulo: string; valor: number }

export type ModeloExtrato = {
  nome: string
  periodo: string
  horas: { linhas: LinhaHoras[]; total: string; valor: number; nota: string } | null
  diarias: { linhas: ValorRotulado[]; total: string; valor: number } | null
  comissoes: { tipos: string[]; linhas: LinhaComissoes[]; totais: number[]; valor: number; nota: string } | null
  /** reserva de férias usada na semana, uma linha por dia em que foi usada */
  reserva: { linhas: ValorRotulado[]; total: number } | null
  /** G, acertos de semanas pagas, ajuste e extra, nesta ordem */
  outros: ValorRotulado[]
  vales: { linhas: ValorRotulado[]; total: number } | null
  /** vales desta semana que só descontam na próxima: somam no resumo e no "A receber" */
  valesAdiados: ValorRotulado[]
  resumo: ValorRotulado[]
  aReceber: number
  aviso: string | null
}

const DIAS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']
const ddmm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`
const diaSemana = (d: string) => `${DIAS[new Date(`${d}T12:00:00Z`).getUTCDay()]} ${ddmm(d)}`
const centavos = (v: number) => Math.round(v * 100)
const reais = (v: number) => formatarReais(v)

/** "7h45", "44h00" */
export function horasCurtas(min: number): string {
  return `${Math.floor(min / 60)}h${String(min % 60).padStart(2, '0')}`
}

/** Hora "HH:MM" de Brasília de um horário do banco (ISO). */
export function horaBrasilia(iso: string | null): string {
  if (!iso) return '–'
  const d = new Date(new Date(iso).getTime() - 3 * 3_600_000) // Brasília, sem horário de verão desde 2019
  return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`
}

/**
 * Valor da hora em centavos, se for o mesmo em toda a semana. O banco calcula pela semana (D-119): o valor de cada
 * dia é a diferença dos acumulados, então cada acumulado tem de dar `round(minutos acumulados × valor / 60)`.
 * Nulo = valores diferentes na semana.
 */
function valorDaHora(dias: { data: string; minutos: number; valor_horas: number }[]): number | null {
  if (!dias.length) return null
  const ordem = [...dias].sort((a, b) => a.data.localeCompare(b.data))
  const min = ordem.reduce((s, d) => s + d.minutos, 0)
  const total = ordem.reduce((s, d) => s + centavos(d.valor_horas), 0)
  const candidato = Math.round((total * 60) / min)
  for (const c of [candidato, candidato - 1, candidato + 1]) {
    let m = 0
    let v = 0
    if (c > 0 && ordem.every((d) => { m += d.minutos; v += centavos(d.valor_horas); return Math.round((c * m) / 60) === v })) return c
  }
  return null
}

/** Cabeçalho curto da coluna: "Trimming/Stripping" → "Trimming". */
const curto = (tipo: string) => tipo.split('/')[0].trim()

/**
 * Monta o extrato de uma pessoa a partir da linha de `resumo_semana` (valores do banco), das comissões da semana
 * (para contar por tipo e por dia) e do ponto (entrada e saída). `de` = domingo, `ate` = sábado.
 */
export function montarModeloExtrato(l: LinhaSemana, comissoes: ComissaoExtrato[], ponto: PontoExtrato[], de: string, ate: string): ModeloExtrato {
  const periodo = `Semana de ${ddmm(inicioExtrato(l, de))} a ${ddmm(ate)}/${ate.slice(0, 4)}`

  // horas
  let horas: ModeloExtrato['horas'] = null
  const diasHora = l.dias.filter((d) => d.minutos || d.valor_horas || d.ponto_pendente)
  if (diasHora.length || l.valor_horas) {
    const pontoDe = new Map(ponto.map((p) => [p.data, p]))
    const linhas = diasHora.map((d) => {
      const p = pontoDe.get(d.data)
      return {
        dia: diaSemana(d.data), entrada: horaBrasilia(p?.entrada ?? null), saida: horaBrasilia(p?.saida ?? null),
        horas: d.ponto_pendente ? 'pendente' : horasCurtas(d.minutos),
      }
    })
    // valor da hora: o mesmo em toda a semana (horas da semana × valor; D-119); senão mostra só as horas
    const taxa = valorDaHora(diasHora.filter((d) => d.minutos > 0))
    const notas = ['Horas já sem o almoço.']
    if (diasHora.some((d) => d.ponto_pendente)) notas.push('Dia pendente fica fora até o ponto ser corrigido.')
    horas = {
      linhas,
      total: `Total · ${horasCurtas(l.minutos)}${taxa !== null ? ` × ${reais(taxa / 100)}` : ''}`,
      valor: l.valor_horas,
      nota: notas.join(' '),
    }
  }

  // diárias, uma linha por dia (o total é o do banco)
  const diasDiaria = l.dias.filter((d) => d.diaria)
  const qtdDiarias = diasDiaria.length || l.diarias
  const diarias: ModeloExtrato['diarias'] = diasDiaria.length || l.valor_diarias
    ? {
        linhas: diasDiaria.map((d) => ({ rotulo: diaSemana(d.data), valor: d.diaria })),
        total: `Total · ${qtdDiarias} ${qtdDiarias === 1 ? 'diária' : 'diárias'}`,
        valor: l.valor_diarias,
      }
    : null

  // comissões da semana, dia a dia por tipo. Desde 30/11/2026 o G entra junto, no dia em que foi feito
  // (Thábata 18/12); antes, o G do mês ia numa linha própria (R65).
  const gNoDia = segundaDe(ate) >= '2026-11-30'
  const minhas = comissoes.filter((c) => c.prestador_id === l.prestador_id && !c.pendente && (!c.g || gNoDia) && c.valor > 0
    && c.data >= de && c.data <= ate)
  const valorComissoes = gNoDia ? (centavos(l.comissoes) + centavos(l.comissoes_g ?? 0)) / 100 : l.comissoes
  let blocoComissoes: ModeloExtrato['comissoes'] = null
  if (minhas.length) {
    const qtdTipo = new Map<string, number>()
    for (const c of minhas) qtdTipo.set(c.tipo, (qtdTipo.get(c.tipo) ?? 0) + 1)
    const tipos = [...qtdTipo.keys()].sort((a, b) => qtdTipo.get(b)! - qtdTipo.get(a)! || a.localeCompare(b, 'pt-BR'))
    const datas = [...new Set(minhas.map((c) => c.data))].sort()
    const linhas = datas.map((d) => {
      const doDia = minhas.filter((c) => c.data === d)
      return {
        dia: diaSemana(d),
        qtd: tipos.map((t) => doDia.filter((c) => c.tipo === t).length || null),
        valor: doDia.reduce((s, c) => s + centavos(c.valor), 0) / 100,
      }
    })
    const nota = tipos.map((t) => {
      const valores = new Set(minhas.filter((c) => c.tipo === t).map((c) => centavos(c.valor)))
      return valores.size === 1 ? `${t} ${reais([...valores][0] / 100)}` : t
    }).join(' · ')
    blocoComissoes = {
      tipos: tipos.map(curto), linhas, totais: tipos.map((t) => qtdTipo.get(t)!),
      // o valor é o do banco (`resumo_semana`); o dia a dia é só para conferir
      valor: valorComissoes, nota,
    }
  } else if (valorComissoes) {
    blocoComissoes = { tipos: [], linhas: [], totais: [], valor: valorComissoes, nota: '' }
  }

  const outros: ValorRotulado[] = []
  if (!gNoDia && l.g && l.comissoes_g) outros.push({ rotulo: rotuloG(l.g, reais).replace(/ = .*$/, ''), valor: l.comissoes_g })
  for (const a of l.ajuste_semanas.filter((x) => x.valor !== 0)) {
    outros.push({ rotulo: rotuloAjusteSemana(a, ddmm(somarDiasData(a.semana, -1))).replace('Correção da semana paga', 'Acerto da semana'), valor: a.valor })
  }
  if (l.ajuste) outros.push({ rotulo: `Ajuste${l.motivo_ajuste ? ` (${l.motivo_ajuste})` : ''}`, valor: l.ajuste })
  for (const e of extrasDaLinha(l)) outros.push({ rotulo: `Extra${e.motivo ? ` (${e.motivo})` : ''}`, valor: e.valor })

  const diasVale = valesDaLinha(l)
  const vales = diasVale.length || l.vales
    ? { linhas: diasVale.map((d) => ({ rotulo: `${ddmm(d.data)}${d.anterior ? ' (semana anterior)' : ''}`, valor: -d.valor })), total: -l.vales }
    : null

  const usos = l.reservas ?? []
  const reserva = usos.length
    ? { linhas: usos.map((r) => ({ rotulo: diaSemana(r.data), valor: r.valor })), total: reservaDaLinha(l) }
    : null

  const semana = (centavos(l.valor_horas) + centavos(l.valor_diarias)) / 100
  const totalComissoes = (centavos(l.comissoes) + centavos(l.comissoes_g ?? 0)) / 100
  const resumo: ValorRotulado[] = [{ rotulo: 'Semana', valor: semana }, { rotulo: 'Comissões', valor: totalComissoes }]
  for (const o of outros) if (!o.rotulo.startsWith('G:')) resumo.push(o)
  if (reserva) resumo.push({ rotulo: 'Reserva de férias', valor: reserva.total })
  const adiado = valesAdiadosDaLinha(l)
  if (adiado) resumo.push({ rotulo: 'Vale para a próxima semana', valor: adiado })
  if (l.vales || !adiado) resumo.push({ rotulo: 'Vales', valor: -l.vales || 0 })

  return {
    nome: l.nome, periodo, horas, diarias, comissoes: blocoComissoes, outros, reserva, vales, resumo,
    valesAdiados: (l.vales_adiados ?? []).map((v) => ({ rotulo: diaSemana(v.data), valor: v.valor })), aReceber: aReceberNoExtrato(l),
    aviso: l.saldo_seguinte
      ? `Ficou ${l.saldo_seguinte < 0 ? '− ' : ''}${reais(Math.abs(l.saldo_seguinte))} (descontos maiores que o ganho): desconto na próxima semana.`
      : null,
  }
}

/** Valor com sinal para a imagem: "− R$ 100,00". */
export const reaisComSinal = (v: number) => (v < 0 ? `− ${reais(-v)}` : reais(v))

/** O mínimo do CanvasRenderingContext2D que o desenho usa (o teste passa um gravador). */
export type Pincel = {
  font: string
  fillStyle: string | CanvasGradient | CanvasPattern
  textAlign: CanvasTextAlign
  textBaseline: CanvasTextBaseline
  fillText(texto: string, x: number, y: number): void
  fillRect(x: number, y: number, w: number, h: number): void
  beginPath?(): void
  roundRect?(x: number, y: number, w: number, h: number, r: number): void
  fill?(): void
}

/** Cor do tema (U42): a mesma variável do `@theme` de index.css (--color-…). Sem CSS carregado (testes) volta vazio. */
function corTema(nome: string): string {
  if (typeof document === 'undefined') return ''
  return getComputedStyle(document.documentElement).getPropertyValue(`--color-${nome}`).trim()
}
const cores = () => ({
  escuro: corTema('escuro'), amarelo: corTema('amarelo'), claro: corTema('claro'), linha: corTema('borda'),
  suave: corTema('suave'), erro: corTema('erro'), branco: corTema('branco'),
})
const TITULO = "'Barlow Condensed', system-ui, sans-serif"
const TEXTO = "'Source Sans 3', system-ui, sans-serif"
export const LARGURA_EXTRATO = 800
const M = 40 // margem
const D = LARGURA_EXTRATO - M // borda direita

/**
 * Desenha o modelo de cima para baixo e devolve a altura usada. Sem pincel só mede (para dar a altura ao canvas).
 */
export function desenharExtrato(m: ModeloExtrato, p: Pincel | null): number {
  const COR = cores()
  const nada = () => {}
  const texto = (t: string, x: number, y: number, font: string, cor: string, alinhar: CanvasTextAlign = 'left') => {
    if (!p) return
    p.font = font; p.fillStyle = cor; p.textAlign = alinhar; p.textBaseline = 'alphabetic'
    p.fillText(t, x, y)
  }
  const ret = p ? (x: number, y: number, w: number, h: number, cor: string) => { p.fillStyle = cor; p.fillRect(x, y, w, h) } : nada

  let y = 0
  // cabeçalho escuro com faixa amarela
  ret(0, 0, LARGURA_EXTRATO, 210, COR.escuro)
  ret(0, 210, LARGURA_EXTRATO, 10, COR.amarelo)
  texto('PAGAMENTO DA PRESTAÇÃO DE SERVIÇO', M, 60, `600 26px ${TITULO}`, COR.amarelo)
  texto(m.nome, M, 120, `700 56px ${TITULO}`, COR.branco)
  texto(m.periodo, M, 168, `400 26px ${TEXTO}`, COR.claro)
  y = 220

  const secao = (titulo: string, colunas: { t: string; x: number; a: CanvasTextAlign }[]) => {
    y += 70
    texto(titulo.toUpperCase(), M, y, `700 36px ${TITULO}`, COR.escuro)
    y += 50
    for (const c of colunas) texto(c.t.toUpperCase(), c.x, y, `600 19px ${TEXTO}`, COR.suave, c.a)
    y += 14
    ret(M, y, D - M, 3, COR.escuro)
  }
  const linha = (cels: { t: string; x: number; a: CanvasTextAlign; cor?: string; negrito?: boolean }[], ultima = false) => {
    y += 44
    for (const c of cels) texto(c.t, c.x, y, `${c.negrito ? 700 : 400} 26px ${TEXTO}`, c.cor ?? COR.escuro, c.a)
    y += 20
    if (!ultima) ret(M, y, D - M, 1, COR.linha)
  }
  const nota = (t: string) => { if (!t) return; y += 34; texto(t, M, y, `400 20px ${TEXTO}`, COR.suave) }

  if (m.horas) {
    const cols = [{ t: 'Dia', x: M, a: 'left' as const }, { t: 'Entrada', x: 535, a: 'right' as const },
      { t: 'Saída', x: 643, a: 'right' as const }, { t: 'Horas', x: D, a: 'right' as const }]
    secao('Horas', cols)
    for (const h of m.horas.linhas) {
      linha([{ t: h.dia, x: M, a: 'left' }, { t: h.entrada, x: 535, a: 'right' }, { t: h.saida, x: 643, a: 'right' },
        { t: h.horas, x: D, a: 'right', cor: h.horas === 'pendente' ? COR.erro : undefined }])
    }
    linha([{ t: m.horas.total, x: M, a: 'left', negrito: true }, { t: reais(m.horas.valor), x: D, a: 'right', negrito: true }], true)
    nota(m.horas.nota)
  }

  if (m.diarias) {
    secao('Diárias', [{ t: 'Dia', x: M, a: 'left' }, { t: 'Valor', x: D, a: 'right' }])
    for (const d of m.diarias.linhas) linha([{ t: d.rotulo, x: M, a: 'left' }, { t: reais(d.valor), x: D, a: 'right' }])
    linha([{ t: m.diarias.total, x: M, a: 'left', negrito: true }, { t: reais(m.diarias.valor), x: D, a: 'right', negrito: true }], true)
  }

  if (m.comissoes && m.comissoes.tipos.length) {
    const n = m.comissoes.tipos.length
    // colunas de quantidade entre o dia e o valor
    const xs = m.comissoes.tipos.map((_, i) => (n === 1 ? 520 : 350 + (i * 240) / (n - 1)))
    const cols = [{ t: 'Dia', x: M, a: 'left' as const }, ...m.comissoes.tipos.map((t, i) => ({ t, x: xs[i], a: 'right' as const })),
      { t: 'Valor', x: D, a: 'right' as const }]
    secao(m.comissoes.tipos.includes('Tosa') ? 'Tosas' : 'Comissões', cols)
    for (const c of m.comissoes.linhas) {
      linha([{ t: c.dia, x: M, a: 'left' }, ...c.qtd.map((q, i) => ({ t: q === null ? '–' : String(q), x: xs[i], a: 'right' as const })),
        { t: reais(c.valor), x: D, a: 'right' }])
    }
    linha([{ t: 'Total', x: M, a: 'left', negrito: true },
      ...m.comissoes.totais.map((q, i) => ({ t: String(q), x: xs[i], a: 'right' as const, negrito: true })),
      { t: reais(m.comissoes.valor), x: D, a: 'right', negrito: true }], true)
    nota(m.comissoes.nota)
  }

  if (m.outros.length) {
    y += 30
    for (const o of m.outros) linha([{ t: o.rotulo, x: M, a: 'left' }, { t: reaisComSinal(o.valor), x: D, a: 'right', cor: o.valor < 0 ? COR.erro : undefined }])
  }

  if (m.reserva) {
    secao('Reserva de férias', [{ t: 'Usada em', x: M, a: 'left' }, { t: 'Valor', x: D, a: 'right' }])
    for (const r of m.reserva.linhas) linha([{ t: r.rotulo, x: M, a: 'left' }, { t: reais(r.valor), x: D, a: 'right' }])
    linha([{ t: 'Total', x: M, a: 'left', negrito: true }, { t: reais(m.reserva.total), x: D, a: 'right', negrito: true }], true)
  }

  if (m.vales) {
    secao('Vales', [{ t: 'Dia', x: M, a: 'left' }, { t: 'Valor', x: D, a: 'right' }])
    for (const v of m.vales.linhas) linha([{ t: v.rotulo, x: M, a: 'left' }, { t: reaisComSinal(v.valor), x: D, a: 'right', cor: COR.erro }])
    linha([{ t: 'Total', x: M, a: 'left', negrito: true }, { t: reaisComSinal(m.vales.total), x: D, a: 'right', cor: COR.erro, negrito: true }], true)
  }

  if (m.valesAdiados.length) {
    secao('Vale para a próxima semana', [{ t: 'Dia', x: M, a: 'left' }, { t: 'Valor', x: D, a: 'right' }])
    m.valesAdiados.forEach((v, i) => linha([{ t: v.rotulo, x: M, a: 'left' }, { t: reais(v.valor), x: D, a: 'right' }], i === m.valesAdiados.length - 1))
    nota('Será descontado no pagamento da próxima semana.')
  }

  // resumo
  y += 50
  ret(M, y, D - M, 3, COR.escuro)
  y += 12
  for (const r of m.resumo) {
    y += 44
    texto(r.rotulo, M, y, `400 28px ${TEXTO}`, COR.escuro)
    texto(reaisComSinal(r.valor), D, y, `400 28px ${TEXTO}`, r.valor < 0 ? COR.erro : COR.escuro, 'right')
  }
  y += 30
  if (p) {
    p.fillStyle = COR.amarelo
    if (p.beginPath && p.roundRect && p.fill) { p.beginPath(); p.roundRect(M, y, D - M, 120, 16); p.fill() } else p.fillRect(M, y, D - M, 120)
  }
  texto('A RECEBER', M + 32, y + 76, `700 36px ${TITULO}`, COR.escuro)
  texto(reaisComSinal(m.aReceber), D - 32, y + 82, `700 64px ${TITULO}`, COR.escuro, 'right')
  y += 120
  if (m.aviso) { y += 40; texto(m.aviso, M, y, `400 20px ${TEXTO}`, COR.erro) }
  y += 60
  texto(nomeEmpresa().toUpperCase(), M, y, `700 26px ${TITULO}`, COR.suave)
  return y + 40
}

/** Gera o PNG do extrato no navegador (espera as fontes da identidade). */
export async function gerarPngExtrato(m: ModeloExtrato): Promise<Blob> {
  if (typeof document !== 'undefined' && document.fonts) {
    await Promise.all([`700 56px ${TITULO}`, `600 26px ${TITULO}`, `400 26px ${TEXTO}`, `600 19px ${TEXTO}`, `700 26px ${TEXTO}`]
      .map((f) => document.fonts.load(f).catch(() => null)))
  }
  const altura = desenharExtrato(m, null)
  const canvas = document.createElement('canvas')
  canvas.width = LARGURA_EXTRATO
  canvas.height = altura
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Este navegador não consegue gerar a imagem do extrato.')
  ctx.fillStyle = cores().branco
  ctx.fillRect(0, 0, LARGURA_EXTRATO, altura)
  desenharExtrato(m, ctx)
  return new Promise((ok, falha) => canvas.toBlob((b) => (b ? ok(b) : falha(new Error('Não deu para gerar a imagem do extrato.'))), 'image/png'))
}

/** Nome do arquivo: "extrato-jose-bispo-2026-11-07.png" */
export function nomeArquivoExtrato(nome: string, ate: string): string {
  const slug = nome.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
  return `extrato-${slug}-${ate}.png`
}
