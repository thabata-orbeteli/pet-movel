// Fatura do cartão (U24): sobe o .xlsx (Data, Descrição, Valor, C/D) ou o PDF do cartão (U81), confere linha a linha (fornecedor, CNPJ do
// novo, NF, categoria sugerida, van) e salva tudo de uma vez. O total D − C vira a conta "Fatura do cartão {mês}".
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { useNomePeloCnpj } from '../lib/consultaCnpj'
import Botao from '../componentes/Botao'
import CartoesEmpresa from '../componentes/CartoesEmpresa'
import CampoDinheiro from '../componentes/CampoDinheiro'
import { useCarregar } from '../componentes/Carregavel'
import ComprasFatura from '../componentes/ComprasFatura'
import ListaBusca, { type Opcao } from '../componentes/ListaBusca'
import { criarCategoriaGasto, listarCategoriasGasto, listarVans } from '../dados/cadastros'
import { baixarFaturasAno } from '../dados/contabilidade'
import { listarFornecedores } from '../dados/contasPagar'
import {
  apagarFaturaCartao, apagarRascunhoFatura, guardarRascunhoFatura, listarRascunhosFatura, historicoDespesas, importarFaturaCartao, listarCartoes,
  listarFaturasCartao, listarHistoricoParcelas, parcelasAnteriores, type LinhaEnvio,
} from '../dados/faturaCartao'
import { acharCategoria, separarGrupo, SEPARADOR } from '../lib/categorias'
import { mesDaAba } from '../lib/contadorAntes'
import { rotuloMes } from '../lib/fechamento'
import {
  acharParcelaAnterior, partesDaAnterior, problemaPartes, type Parte, lerFatura, lerParcela, lerVan, lerAbas, problemaVan, sugerir,
  totalFatura, VAN_POR_VALOR, VAN_TODAS, vanDaAnterior, vanParaEnvio, vencimentoSugerido, type EscolhaVan,
} from '../lib/faturaCartao'
import { formatarReais, normalizar } from '../lib/formatos'
import { useMesDaUrl } from '../lib/mesDaUrl'
import { diferencaTotal, gradeDaLeitura, montarLinhasPdf } from '../lib/faturaPdf'
import { lerPedacosPdf } from '../lib/lerPdf'

const NOVO = 'novo:'
const ddmm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`

async function carregar() {
  const [fornecedores, categorias, vans, historico, faturas, cartoes, parcelas, antigas, rascunhos] = await Promise.all([
    listarFornecedores(), listarCategoriasGasto(), listarVans(), historicoDespesas(), listarFaturasCartao(), listarCartoes(),
    parcelasAnteriores(), listarHistoricoParcelas(), listarRascunhosFatura(),
  ])
  return {
    fornecedores, historico, faturas, cartoes, parcelas, antigas: antigas ?? [], rascunhos: rascunhos ?? [],
    // nas listas, "Grupo › Nome" (D-162)
    categorias: categorias.filter((c) => c.ativa && c.uso !== 'van' && c.codigo !== 'das').map((c) => ({ ...c, nome: c.rotulo })),
    todasCategorias: categorias.map((c) => ({ ...c, nome: c.rotulo })),
    vans: vans.filter((v) => v.ativa),
    todasVans: vans,
  }
}
type Dados = Awaited<ReturnType<typeof carregar>>

type Linha = {
  data: string; descricao: string; valor: number; cd: 'C' | 'D'
  fornecedor: string | null // id ou "novo:Nome"
  nf: string; categoria: string | null
  /** "O que foi" (opcional, Thábata 12/12): ex. "óleo do gerador"; não vai para o contador */
  oQueFoi?: string
  /** compra dividida entre fornecedores (Mercado Livre, Thábata 12/12): cada parte vira uma linha ao salvar */
  partes?: Parte[]
  /** CNPJs da compra com vários vendedores, sem divisão de valor (planilha antiga ou parcela anterior) */
  cnpjsCompra?: string | null
  /** van: falta escolher (null) em compra nova; parcela seguinte vem com a van da anterior (D-158) */
} & EscolhaVan & {
  /** dados vieram da parcela anterior da mesma compra */
  daParcela: boolean
}

/** Linha que ainda falta completar: sem categoria, sem van (ou valor por van errado) ou divisão por fornecedor errada. */
const faltaNaLinha = (l: Linha) => !l.categoria || !!problemaVan(l, l.valor) || !!problemaPartes(l.partes, l.valor, l.van)

/** `aoConferir`: avisa a tela de fora quando há conferência ainda não guardada (sair da aba a perderia). */
export default function FaturaCartao({ aoConferir }: { aoConferir?: (naoGuardada: boolean) => void } = {}) {
  const { dados, erro, recarregar } = useCarregar(carregar)
  const [mes, setMes] = useMesDaUrl()   // o mesmo mês nas três abas de Cartão e banco
  const [vencDigitado, setVencimento] = useState<string | null>(null)
  const [cartaoEscolhido, setCartao] = useState<string | null>(null)
  const [linhas, setLinhas] = useState<Linha[] | null>(null)
  const [cnpjs, setCnpjs] = useState<Record<string, string>>({})
  // CNPJ digitado para fornecedor já cadastrado sem CNPJ (por id)
  const [cnpjForn, setCnpjForn] = useState<Record<string, string>>({})
  // como estava ao guardar: igual = nada a perder
  const [guardado, setGuardado] = useState<unknown[]>([])
  const naoGuardada = !!linhas && [linhas, cnpjs, cnpjForn].some((x, i) => x !== guardado[i])
  useEffect(() => { aoConferir?.(naoGuardada) }, [aoConferir, naoGuardada])
  useEffect(() => () => aoConferir?.(false), [aoConferir])
  /** troca de mês ou de cartão que espera a resposta, porque descarta a conferência */
  const [troca, setTroca] = useState<{ fazer: () => void } | null>(null)
  if (troca && !naoGuardada) setTroca(null)   // salvou, guardou ou cancelou: a pergunta não vale mais
  const trocar = (fazer: () => void) => {
    const mudar = () => { fazer(); setVencimento(null); setLinhas(null); setTroca(null) }
    if (naoGuardada) setTroca({ fazer: mudar })
    else mudar()
  }
  const [aviso, setAviso] = useState<string | null>(null)
  const [jaExiste, setJaExiste] = useState(false)
  const [confirmar, setConfirmar] = useState(false)
  const [aberta, setAberta] = useState<string | null>(null)   // fatura importada com as compras à mostra
  const [salvando, setSalvando] = useState(false)
  const [salva, setSalva] = useState<{ mes: string; total: number } | null>(null)
  const [apagando, setApagando] = useState<string | null>(null)
  const [motivo, setMotivo] = useState('')
  // categoria criada na conferência ("Grupo › Nome") entra na lista na hora (D-162)
  const [catsCriadas, setCatsCriadas] = useState<Opcao[]>([])
  const [msgRascunho, setMsgRascunho] = useState<string | null>(null)
  async function criarCategoria(texto: string, i: number) {
    const { grupo, nome } = separarGrupo(texto)
    if (!nome) return
    try {
      const id = await criarCategoriaGasto(nome, 999, 'mes', grupo)
      setCatsCriadas((x) => [...x, { valor: id, rotulo: grupo ? `${grupo}${SEPARADOR}${nome}` : nome }])
      setLinhas((ls) => ls && ls.map((l, k) => (k === i ? { ...l, categoria: id } : l)))
    } catch (e) {
      setAviso((e as Error).message)
    }
  }
  const mesIso = `${mes}-01`

  // U39: troca o nome de um fornecedor novo (pela sugestão do CNPJ) em todas as linhas e partes, levando o CNPJ junto
  function renomearNovo(de: string, para: string) {
    const troca = (f: string | null) => (f === NOVO + de ? NOVO + para : f)
    setLinhas((ls) => ls && ls.map((l) => ({ ...l, fornecedor: troca(l.fornecedor),
      partes: l.partes?.map((x) => ({ ...x, fornecedor: troca(x.fornecedor) })) })))
    setCnpjs((c) => { const { [de]: v, ...resto } = c; return { ...resto, [para]: v ?? '' } })
  }

  const novos = useMemo(() => [...new Set((linhas ?? []).flatMap((l) => [l.fornecedor, ...(l.partes ?? []).map((x) => x.fornecedor)])
    .filter((f): f is string => !!f && f.startsWith(NOVO)).map((f) => f.slice(NOVO.length)))], [linhas])

  const [cartoesAbertos, setCartoesAbertos] = useState(false)
  const [novoCartao, setNovoCartao] = useState<string | null>(null)
  const ativos = dados?.cartoes.filter((c) => c.ativo) ?? []
  const cartaoId = cartaoEscolhido ?? (ativos.length === 1 ? ativos[0].id : null)
  const cartao = ativos.find((c) => c.id === cartaoId) ?? null
  // vencimento: o dia do cartão no mês da fatura, até o Carlos digitar outro
  const vencimento = vencDigitado ?? (cartao ? vencimentoSugerido(mesIso, cartao.dia_vencimento) : '')
  const nomeCartao = (id: string | null) => dados?.cartoes.find((c) => c.id === id)?.nome ?? 'Cartão'

  if (!dados) {
    return <main className="p-4">{erro ? <p role="alert" className="text-erro font-semibold">{erro}</p> : <p>Carregando…</p>}</main>
  }
  const d: Dados = dados
  const opFornecedor: Opcao[] = [
    ...d.fornecedores.filter((f) => f.ativo).map((f) => ({ valor: f.id, rotulo: f.nome, detalhe: f.cnpj ?? undefined })),
    ...novos.map((n) => ({ valor: NOVO + n, rotulo: n, detalhe: 'novo' })),
  ]
  const opCategoria: Opcao[] = [...d.categorias.map((c) => ({ valor: c.id, rotulo: c.nome })), ...catsCriadas]
  const opVan: Opcao[] = [
    { valor: VAN_TODAS, rotulo: 'Todas as vans (dividir igual)' },
    ...d.vans.map((v) => ({ valor: v.id, rotulo: v.nome })),
    { valor: VAN_POR_VALOR, rotulo: 'Valor por van' },
  ]
  const semVan: EscolhaVan = { van: null, porVan: {} }
  // categoria que divide entre todas as vans (laços, tarifas do banco…): sem van escolhida, já vem "Todas" (Thábata 16/12)
  const dividirTodas = new Set(d.categorias.filter((c) => c.dividir_todas).map((c) => c.id))
  const comVanPadrao = (l: Linha): Linha => (!l.van && !l.partes && l.categoria && dividirTodas.has(l.categoria)
    ? { ...l, van: VAN_TODAS, porVan: {} } : l)

  /** Guarda a conferência pela metade para continuar depois (ela ou o Carlos). */
  async function guardar(): Promise<boolean> {
    if (!linhas) return false
    setAviso(null); setMsgRascunho(null)
    if (!cartaoId) { setAviso('Escolha o cartão'); return false }
    const faltam = linhas.filter(faltaNaLinha).length
    try {
      await guardarRascunhoFatura({ cartao_id: cartaoId, mes: mesIso, vencimento: vencimento || null, linhas: linhas.length, faltam,
        estado: { linhas, cnpjs, cnpjForn } })
      setMsgRascunho(faltam ? `Guardado. Ainda faltam ${faltam} de ${linhas.length} linhas.` : 'Guardado. Todas as linhas estão completas: já dá para salvar a fatura.')
      setGuardado([linhas, cnpjs, cnpjForn])
      recarregar()
      return true
    } catch (e) {
      setAviso((e as Error).message)
      return false
    }
  }

  function continuar(r: (typeof d.rascunhos)[number]) {
    const e = r.estado as { linhas?: Linha[]; cnpjs?: Record<string, string>; cnpjForn?: Record<string, string> }
    setAviso(null); setSalva(null); setMsgRascunho(null); setConfirmar(false)
    setCartao(r.cartao_id); setMes(r.mes.slice(0, 7)); setVencimento(r.vencimento)
    const guardadas = [(e.linhas ?? []).map(comVanPadrao), e.cnpjs ?? {}, e.cnpjForn ?? {}] as const
    setLinhas(guardadas[0]); setCnpjs(guardadas[1]); setCnpjForn(guardadas[2]); setGuardado([...guardadas])
    setJaExiste(d.faturas.some((f) => f.mes === r.mes && f.cartao_id === r.cartao_id))
  }

  async function ler(arquivo: File | undefined) {
    setAviso(null); setSalva(null); setLinhas(null); setConfirmar(false)
    if (!arquivo) return
    try {
      const bytes = new Uint8Array(await arquivo.arrayBuffer())
      // U81: PDF do cartão vira a mesma grade da planilha; a soma tem que bater com o total do PDF
      let avisoPdf: string | null = null
      let grade
      if (/\.pdf$/i.test(arquivo.name) || arquivo.type === 'application/pdf') {
        const leitura = montarLinhasPdf(await lerPedacosPdf(bytes))
        grade = gradeDaLeitura(leitura)
        const dif = diferencaTotal(leitura)
        const partes: string[] = []
        if (dif == null) partes.push('Não achei o "Valor total desta fatura" no PDF: confira a soma.')
        else if (Math.abs(dif) >= 0.005) partes.push(`A soma lida não bate com o total do PDF (${formatarReais(leitura.total!)}): diferença de ${formatarReais(dif)}. Confira as linhas.`)
        const incertas = leitura.linhas.filter((l) => l.conferir)
        if (incertas.length) partes.push(`Conferir: ${incertas.map((l) => `${l.descricao} (${l.conferir})`).join('; ')}.`)
        avisoPdf = partes.join(' ') || null
      } else {
        // o arquivo do contador tem uma aba por mês: vale a do mês escolhido; planilha comum, a primeira
        const abas = lerAbas(bytes)
        if (!abas.length) throw new Error('A planilha não tem nenhuma aba')
        grade = (abas.find((a) => mesDaAba(a.nome) === mesIso) ?? abas[0]).grade
      }
      const compras = lerFatura(grade, mesIso)
      const fornAtivo = new Set(d.fornecedores.filter((f) => f.ativo).map((f) => f.id))
      const catOk = new Set(d.categorias.map((c) => c.id))
      const vanOk = new Set(d.vans.map((v) => v.id))
      const novosCnpj: Record<string, string> = {}
      const porForn: Record<string, string> = {}
      setLinhas(compras.map((c): Linha => {
        const s = sugerir(c.descricao, d.historico, d.fornecedores, d.categorias)
        // 1º o que veio preenchido na planilha
        if (c.fornecedor || c.nf || c.categoria || c.van) {
          const f = c.fornecedor ? d.fornecedores.find((x) => x.ativo && normalizar(x.nome) === normalizar(c.fornecedor!)) : undefined
          const cat = acharCategoria(c.categoria, d.categorias)
          const a = acharParcelaAnterior(c, d.parcelas)
          let fornecedor = f?.id ?? (c.fornecedor ? NOVO + c.fornecedor : null)
          if (!fornecedor) fornecedor = a?.fornecedor_id && fornAtivo.has(a.fornecedor_id) ? a.fornecedor_id : s.fornecedor_id
          // mais de um CNPJ na célula: compra com vários vendedores (vai como CNPJs da compra)
          const varios = c.cnpj && c.cnpj.replace(/\D/g, '').length > 14 ? c.cnpj : null
          if (c.cnpj && !varios && c.fornecedor && !f) novosCnpj[c.fornecedor] = c.cnpj
          if (c.cnpj && !varios && f && !f.cnpj) porForn[f.id] = c.cnpj
          return {
            data: c.data, descricao: c.descricao, valor: c.valor, cd: c.cd, daParcela: false, fornecedor,
            categoria: cat?.id ?? s.categoria_id,
            // "Relatório" ou "Recibo" (fornecedor sem NF, ex.: a planilha do contador subida de volta) não é número de NF
            nf: (c.nf && !['recibo', 'relatorio'].includes(normalizar(c.nf)) ? c.nf : null) ?? a?.nf ?? '',
            cnpjsCompra: varios ?? a?.cnpjs ?? null,
            ...(lerVan(c.van, d.vans, c.valor) ?? (a ? vanDaAnterior(a, c.valor, vanOk) : semVan)),
          }
        }
        // parcela seguinte da mesma compra: fornecedor (com o CNPJ dele), NF, categoria e van da parcela anterior
        const a = acharParcelaAnterior(c, d.parcelas)
        const partes = partesDaAnterior(c, d.parcelas)
        if (a && partes) {
          return {
            data: c.data, descricao: c.descricao, valor: c.valor, cd: c.cd, daParcela: true, fornecedor: null,
            categoria: a.categoria_id && catOk.has(a.categoria_id) ? a.categoria_id : s.categoria_id, nf: '',
            partes: partes.map((x) => ({ ...x, fornecedor: x.fornecedor && fornAtivo.has(x.fornecedor) ? x.fornecedor : null,
              categoria: x.categoria && catOk.has(x.categoria) ? x.categoria : null })),
            ...vanDaAnterior(a, c.valor, vanOk),
          }
        }
        if (a) {
          return {
            data: c.data, descricao: c.descricao, valor: c.valor, cd: c.cd, daParcela: true,
            fornecedor: a.fornecedor_id && fornAtivo.has(a.fornecedor_id) ? a.fornecedor_id : s.fornecedor_id,
            categoria: a.categoria_id && catOk.has(a.categoria_id) ? a.categoria_id : s.categoria_id,
            nf: a.nf ?? '', cnpjsCompra: a.cnpjs ?? null, ...vanDaAnterior(a, c.valor, vanOk),
          }
        }
        // parcela de compra feita antes do sistema: NF, CNPJ e categoria da planilha antiga
        const h = acharParcelaAnterior(c, d.antigas)
        if (h) {
          let fornecedor = s.fornecedor_id
          const varios = h.cnpj && h.cnpj.includes(',') ? h.cnpj : null
          if (h.cnpj && !varios) {
            const f = d.fornecedores.find((x) => x.ativo && x.cnpj === h.cnpj)
            if (f) fornecedor = f.id
            else if (!fornecedor) {
              const nome = c.descricao.replace(/(?<!\d)\d{1,2}\s*(\/|DE)\s*\d{1,2}(?!\d)/i, ' ').replace(/\s+/g, ' ').trim().slice(0, 120)
              fornecedor = NOVO + nome
              novosCnpj[nome] = h.cnpj
            } else if (!d.fornecedores.find((x) => x.id === fornecedor)?.cnpj) porForn[fornecedor] = h.cnpj
          }
          const cat = acharCategoria(h.observacao, d.categorias)
          return {
            data: c.data, descricao: c.descricao, valor: c.valor, cd: c.cd, daParcela: true, fornecedor,
            categoria: cat?.id ?? s.categoria_id, nf: h.nf ?? '', cnpjsCompra: varios, ...semVan,
          }
        }
        return { data: c.data, descricao: c.descricao, valor: c.valor, cd: c.cd, fornecedor: s.fornecedor_id, categoria: s.categoria_id, nf: '', ...semVan, daParcela: false }
      }).map(comVanPadrao))
      setCnpjs(novosCnpj)
      setCnpjForn(porForn)
      setJaExiste(d.faturas.some((f) => f.mes === mesIso && f.cartao_id === cartaoId))
      setAviso(avisoPdf)
    } catch (e) {
      setAviso((e as Error).message)
    }
  }

  const mudar = (i: number, m: Partial<Linha>) => setLinhas((ls) => ls && ls.map((l, k) => (k === i ? { ...l, ...m } : l)))

  /** Compra dividida vira uma linha por parte (fornecedor, NF, valor e categoria dela). */
  function expandir(ls: Linha[]): Linha[] {
    return ls.flatMap((l) => (l.partes && l.partes.length >= 2
      ? l.partes.map((x) => ({ ...l, partes: undefined, cnpjsCompra: null, fornecedor: x.fornecedor, nf: x.nf, valor: x.valor ?? 0, categoria: x.categoria ?? l.categoria }))
      : [l]))
  }

  async function salvar() {
    if (!linhas) return
    setAviso(null)
    if (!cartaoId) { setAviso('Escolha o cartão'); return }
    if (!vencimento) { setAviso('Diga o vencimento da fatura'); return }
    const semCat = linhas.findIndex((l) => !l.categoria)
    if (semCat >= 0) { setAviso(`Escolha a categoria de "${linhas[semCat].descricao}"`); return }
    const partesRuim = linhas.find((l) => problemaPartes(l.partes, l.valor, l.van))
    if (partesRuim) { setAviso(`${problemaPartes(partesRuim.partes, partesRuim.valor, partesRuim.van)}: "${partesRuim.descricao}"`); return }
    const vanRuim = linhas.find((l) => problemaVan(l, l.valor))
    if (vanRuim) { setAviso(`${problemaVan(vanRuim, vanRuim.valor)}: "${vanRuim.descricao}"`); return }
    const cnpjRuim = novos.find((n) => { const c = (cnpjs[n] ?? '').replace(/\D/g, ''); return c !== '' && c.length !== 11 && c.length !== 14 })
    if (cnpjRuim) { setAviso(`CNPJ de ${cnpjRuim}: 14 números (ou CPF com 11)`); return }
    const fornRuim = Object.entries(cnpjForn).find(([, c]) => { const n = c.replace(/\D/g, ''); return n !== '' && n.length !== 11 && n.length !== 14 })
    if (fornRuim) { setAviso(`CNPJ de ${d.fornecedores.find((f) => f.id === fornRuim[0])?.nome ?? 'fornecedor'}: 14 números (ou CPF com 11)`); return }
    if (totalFatura(linhas) <= 0) { setAviso('O total da fatura (D − C) precisa ser maior que zero'); return }
    if (jaExiste && !confirmar) { setAviso(`A fatura do ${nomeCartao(cartaoId)} de ${rotuloMes(mesIso)} já foi importada: marque a confirmação para importar de novo`); return }
    const envio: LinhaEnvio[] = expandir(linhas).map((l) => {
      const novo = l.fornecedor?.startsWith(NOVO) ? l.fornecedor.slice(NOVO.length) : null
      return {
        data: l.data, descricao: l.descricao, valor: l.valor, cd: l.cd, categoria_id: l.categoria,
        fornecedor_id: novo ? null : l.fornecedor, fornecedor_nome: novo,
        fornecedor_cnpj: novo ? (cnpjs[novo] ?? '').replace(/\D/g, '') || null
          : l.fornecedor ? (cnpjForn[l.fornecedor] ?? '').replace(/\D/g, '') || null : null,
        nf: l.nf.trim() || null, o_que_foi: l.oQueFoi?.trim() || null, cnpjs: l.cnpjsCompra || null, ...vanParaEnvio(l),
      }
    })
    setSalvando(true)
    try {
      await importarFaturaCartao(mesIso, vencimento, envio, jaExiste && confirmar, cartaoId)
      try { await apagarRascunhoFatura(cartaoId, mesIso) } catch (e) { console.error('apagar rascunho falhou', e) }
      setMsgRascunho(null)
      setSalva({ mes: mesIso, total: totalFatura(linhas) })
      setLinhas(null); setCnpjs({}); setCnpjForn({}); setConfirmar(false)
      recarregar()
    } catch (e) {
      setAviso((e as Error).message)
    } finally {
      setSalvando(false)
    }
  }

  async function baixarAno(a: number) {
    setAviso(null)
    try {
      await baixarFaturasAno(a)
    } catch (e) {
      setAviso((e as Error).message)
    }
  }

  async function apagar(id: string) {
    try {
      await apagarFaturaCartao(id, motivo.trim() || 'Apagada pelo administrador')
      setApagando(null); setMotivo('')
      recarregar()
    } catch (e) {
      setAviso((e as Error).message)
    }
  }

  const totD = linhas ? totalFatura(linhas.filter((l) => l.cd === 'D')) : 0
  const totC = linhas ? -totalFatura(linhas.filter((l) => l.cd === 'C')) : 0

  return (
    <main className="p-4 flex flex-col gap-4">
      <h2 className="font-titulo font-bold text-2xl uppercase">Fatura do cartão</h2>
      <p className="text-sm text-suave">Suba a planilha da fatura. Cada compra vira despesa e o total vira conta a pagar em{' '}
        <Link className="underline" to="/admin/despesas?aba=a-pagar">Despesas › A pagar</Link>.</p>
      {aviso && <p role="alert" className="text-erro font-semibold">{aviso}</p>}

      {d.rascunhos.length > 0 && (
        <section aria-label="Faturas pela metade" className="p-3 rounded bg-aviso border border-amarelo flex flex-col gap-2">
          <h2 className="font-titulo font-bold text-xl uppercase">Faturas pela metade</h2>
          {d.rascunhos.map((r) => (
            <div key={r.id} className="flex flex-wrap items-center gap-3">
              <span className="font-semibold">{nomeCartao(r.cartao_id)} · {rotuloMes(r.mes)}:</span>
              <span>{r.faltam ? `faltam ${r.faltam} de ${r.linhas} linhas` : `${r.linhas} linhas completas, falta salvar`}</span>
              <span className="text-sm text-suave">guardada em {ddmm(r.updated_at.slice(0, 10))}</span>
              <Botao variante="secundario" onClick={() => continuar(r)}>Continuar</Botao>
            </div>
          ))}
        </section>
      )}

      {/* Tata 20/12 (opção A): a lista de cartões só abre por "Editar cartões" ou ao criar um cartão pela lista abaixo;
          sem nenhum cartão, aparece direto */}
      {(cartoesAbertos || novoCartao != null || d.cartoes.length === 0) && (
        <CartoesEmpresa key={novoCartao ?? 'lista'} cartoes={d.cartoes} aoSalvar={recarregar} novoNome={novoCartao}
          aoFechar={() => setNovoCartao(null)} />
      )}

      <section aria-label="Importar" className="flex flex-wrap items-end gap-3">
        <div className="w-64">
          <ListaBusca rotulo="Cartão" obrigatorio opcoes={ativos.map((c) => ({ valor: c.id, rotulo: c.nome, detalhe: c.final ? `final ${c.final}` : undefined }))}
            valor={cartaoId} onChange={(v) => trocar(() => setCartao(v))}
            onCriar={(nome) => { setNovoCartao(nome); setCartoesAbertos(false) }} />
          <button type="button" className="underline text-sm min-h-11" aria-expanded={cartoesAbertos}
            onClick={() => { setCartoesAbertos((x) => !x); setNovoCartao(null) }}>
            {cartoesAbertos ? 'Fechar cartões' : 'Editar cartões'}
          </button>
        </div>
        <label className="flex flex-col gap-1">
          <span className="font-semibold">Mês da fatura</span>
          <input type="month" className="campo" value={mes} onChange={(e) => { const novo = e.target.value; if (novo) trocar(() => setMes(novo)) }} />
        </label>
        <label className="flex flex-col gap-1">
          <span className="font-semibold">Vencimento</span>
          <input type="date" className="campo" value={vencimento} onChange={(e) => setVencimento(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1">
          <span className="font-semibold">Fatura (.xlsx ou .pdf)</span>
          <input type="file" accept=".xlsx,.pdf" className="campo" onChange={(e) => { void ler(e.target.files?.[0]); e.target.value = '' }} />
        </label>
      </section>

      {troca && (
        <div role="group" aria-label="Trocar com a conferência aberta" className="rounded-xl bg-aviso p-3 flex flex-wrap items-center gap-2">
          <p className="font-semibold">A conferência de {rotuloMes(mesIso)} não foi guardada. Trocar agora descarta o que você preencheu.</p>
          <div className="flex flex-wrap items-center gap-2">
            <Botao onClick={() => void guardar().then((ok) => { if (ok) troca.fazer() })}>Guardar e trocar</Botao>
            <Botao variante="secundario" onClick={troca.fazer}>Trocar sem guardar</Botao>
            <Botao variante="voltar" onClick={() => setTroca(null)}>Voltar</Botao>
          </div>
        </div>
      )}

      {salva && (
        <section aria-label="Fatura salva" className="p-3 bg-verde-fundo rounded flex flex-wrap items-center gap-3">
          <span className="font-semibold">Fatura de {rotuloMes(salva.mes)} salva: {formatarReais(salva.total)}.</span>
          <Botao variante="secundario" onClick={() => void baixarAno(Number(salva.mes.slice(0, 4)))}>
            Baixar para o contador (Faturas {salva.mes.slice(0, 4)})</Botao>
        </section>
      )}

      {linhas && (
        <section aria-label="Conferência" className="flex flex-col gap-3">
          <h2 className="font-titulo font-bold text-xl uppercase">Conferência · {rotuloMes(mesIso)} ({linhas.length} linhas)</h2>
          {linhas.some(faltaNaLinha) && (
            <p className="text-sm font-semibold text-erro">Faltam {linhas.filter(faltaNaLinha).length} linhas (categoria ou van). Dá para guardar e continuar depois.</p>
          )}
          <p className="font-semibold">Total D {formatarReais(totD)} − Total C {formatarReais(totC)} = {formatarReais(totalFatura(linhas))}</p>
          <ul className="flex flex-col divide-y">
            {linhas.map((l, i) => {
              const p = lerParcela(l.descricao)
              return (
                <li key={i} className="py-3 flex flex-col gap-2" aria-label={`Linha ${i + 1}: ${l.descricao}`}>
                  <div className={`flex flex-wrap gap-3 font-semibold ${l.cd === 'C' ? 'text-verde' : ''}`}>
                    <span className="w-14">{ddmm(l.data)}</span>
                    <span>{l.descricao}</span>
                    {p && <span className="text-sm bg-neutro-fundo px-2 rounded">parcela {p.numero}/{p.total}</span>}
                    {l.daParcela && <span className="text-sm bg-aviso px-2 rounded">dados da parcela anterior</span>}
                    {!l.van && <span className="text-sm text-erro">escolha a van</span>}
                    <span className="ml-auto">{l.cd === 'C' ? '− ' : ''}{formatarReais(l.valor)} {l.cd}</span>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-5">
                    {!l.partes && (
                      <ListaBusca rotulo="Fornecedor" opcoes={opFornecedor} valor={l.fornecedor}
                        onChange={(v) => mudar(i, { fornecedor: v })} onCriar={(t) => mudar(i, { fornecedor: NOVO + t.trim().slice(0, 120) })} />
                    )}
                    <ListaBusca rotulo="Categoria" obrigatorio opcoes={opCategoria} valor={l.categoria} onChange={(v) => mudar(i, comVanPadrao({ ...l, categoria: v }))}
                      onCriar={(t) => void criarCategoria(t, i)} />
                    <ListaBusca rotulo="Van" obrigatorio opcoes={opVan} valor={l.van}
                      onChange={(v) => mudar(i, { van: v, porVan: v === VAN_POR_VALOR ? l.porVan : {} })} />
                    {!l.partes && (
                      <label className="flex flex-col gap-1">
                        <span className="font-semibold">NF</span>
                        <input className="campo" maxLength={200} title="Mais de uma NF: separe por vírgula" value={l.nf} onChange={(e) => mudar(i, { nf: e.target.value })} />
                      </label>
                    )}
                    {!l.partes && (() => {
                      // fornecedor já cadastrado sem CNPJ: dá para digitar aqui (vai para o cadastro dele)
                      const f = l.fornecedor && !l.fornecedor.startsWith(NOVO) ? d.fornecedores.find((x) => x.id === l.fornecedor) : null
                      if (!f || f.cnpj) return f?.cnpj ? <p className="text-sm self-end pb-3">CNPJ {f.cnpj}</p> : null
                      return (
                        <label className="flex flex-col gap-1">
                          <span className="font-semibold">CNPJ</span>
                          <input className="campo" inputMode="numeric" maxLength={20} value={cnpjForn[f.id] ?? ''}
                            onChange={(e) => setCnpjForn((c) => ({ ...c, [f.id]: e.target.value }))} />
                        </label>
                      )
                    })()}
                  </div>
                  {l.partes ? (
                    <div className="flex flex-col gap-2 p-2 bg-neutro-fundo rounded" role="group" aria-label="Fornecedores da compra">
                      {l.partes.map((x, k) => {
                        const muda = (m: Partial<Parte>) => mudar(i, { partes: l.partes!.map((y, j) => (j === k ? { ...y, ...m } : y)) })
                        return (
                          <div key={k} className="grid gap-2 sm:grid-cols-5 items-end" aria-label={`Parte ${k + 1}`}>
                            <ListaBusca rotulo={`Fornecedor ${k + 1}`} obrigatorio opcoes={opFornecedor} valor={x.fornecedor}
                              onChange={(v) => muda({ fornecedor: v })} onCriar={(t) => muda({ fornecedor: NOVO + t.trim().slice(0, 120) })} />
                            <label className="flex flex-col gap-1">
                              <span className="font-semibold">NF {k + 1}</span>
                              <input className="campo" maxLength={200} value={x.nf} onChange={(e) => muda({ nf: e.target.value })} />
                            </label>
                            <CampoDinheiro rotulo={`Valor ${k + 1}`} valor={x.valor} onChange={(v) => muda({ valor: v })} />
                            <ListaBusca rotulo={`Categoria ${k + 1}`} opcoes={opCategoria} valor={x.categoria ?? l.categoria}
                              onChange={(v) => muda({ categoria: v })} onCriar={(t) => void criarCategoria(t, i)} />
                            <Botao variante="secundario" aria-label={`Tirar parte ${k + 1}`} onClick={() => {
                              const resto = l.partes!.filter((_, j) => j !== k)
                              mudar(i, resto.length < 2
                                ? { partes: undefined, fornecedor: resto[0]?.fornecedor ?? null, nf: resto[0]?.nf ?? '' }
                                : { partes: resto })
                            }}>Tirar</Botao>
                          </div>
                        )
                      })}
                      <div className="flex flex-wrap items-center gap-3">
                        <Botao variante="secundario" onClick={() => mudar(i, { partes: [...l.partes!, { fornecedor: null, nf: '', valor: null, categoria: null }] })}>
                          + outro fornecedor</Botao>
                        {problemaPartes(l.partes, l.valor, l.van) && <span className="text-sm text-erro">{problemaPartes(l.partes, l.valor, l.van)}</span>}
                      </div>
                    </div>
                  ) : l.cd === 'D' && (
                    <div className="flex flex-wrap items-center gap-3">
                      {l.cnpjsCompra && <span className="text-sm">CNPJs da compra: {l.cnpjsCompra}</span>}
                      <Botao variante="secundario" onClick={() => mudar(i, { partes: [
                        { fornecedor: l.fornecedor, nf: l.nf, valor: l.valor, categoria: null },
                        { fornecedor: null, nf: '', valor: null, categoria: null }] })}>
                        Dividir entre fornecedores</Botao>
                    </div>
                  )}
                  <label className="flex flex-col gap-1">
                    <span className="font-semibold">O que foi <span className="font-normal text-sm">(opcional)</span></span>
                    <input className="campo" maxLength={120} placeholder="Ex.: óleo do gerador" value={l.oQueFoi ?? ''}
                      onChange={(e) => mudar(i, { oQueFoi: e.target.value })} />
                  </label>
                  {l.van === VAN_POR_VALOR && (
                    <div className="grid gap-2 sm:grid-cols-4" aria-label="Valor por van">
                      {d.vans.map((v) => (
                        <CampoDinheiro key={v.id} rotulo={`Valor da ${v.nome}`} valor={l.porVan[v.id] ?? null}
                          onChange={(x) => mudar(i, { porVan: { ...l.porVan, [v.id]: x } })} />
                      ))}
                      {problemaVan(l, l.valor) && <p className="text-sm text-erro self-end pb-3">{problemaVan(l, l.valor)}</p>}
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
          {novos.length > 0 && (
            <div className="flex flex-col gap-2" aria-label="Fornecedores novos">
              <h3 className="font-semibold">Fornecedores novos (cadastrados ao salvar)</h3>
              {novos.map((n) => (
                <NovoFornecedor key={n} nome={n} cnpj={cnpjs[n] ?? ''} jaUsados={novos}
                  onCnpj={(v) => setCnpjs((c) => ({ ...c, [n]: v }))} onRenomear={(novo) => renomearNovo(n, novo)} />
              ))}
            </div>
          )}
          {jaExiste && (
            <label className="flex items-center gap-2 text-erro font-semibold">
              <input type="checkbox" checked={confirmar} onChange={(e) => setConfirmar(e.target.checked)} />
              A fatura do {nomeCartao(cartaoId)} de {rotuloMes(mesIso)} já foi importada. Importar de novo mesmo assim
            </label>
          )}
          {msgRascunho && <p role="status" className="font-semibold">{msgRascunho}</p>}
          <div className="flex flex-wrap gap-2">
            <Botao onClick={salvar} disabled={salvando}>Salvar fatura</Botao>
            <Botao variante="secundario" onClick={() => void guardar()} disabled={salvando}>Guardar e continuar depois</Botao>
            <Botao variante="voltar" onClick={() => setLinhas(null)}>Cancelar</Botao>
          </div>
        </section>
      )}

      <section aria-label="Faturas importadas" className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-titulo font-bold text-xl uppercase">Faturas importadas</h2>
          <Botao variante="secundario" onClick={() => void baixarAno(Number(mes.slice(0, 4)))}>Baixar para o contador (Faturas {mes.slice(0, 4)})</Botao>
        </div>
        {d.faturas.length === 0 ? <p className="text-sm text-suave">Nenhuma.</p> : (
          <ul className="flex flex-col divide-y">
            {d.faturas.map((f) => (
              <li key={f.id} className="py-2 flex flex-col gap-2">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="font-semibold">{nomeCartao(f.cartao_id)} · {rotuloMes(f.mes)}</span>
                  <span className="text-sm">vence {ddmm(f.vencimento)}</span>
                  <span className="text-sm">{f.pago_em ? `paga em ${ddmm(f.pago_em)}` : 'a pagar'}</span>
                  <span className="ml-auto font-semibold">{formatarReais(f.total)}</span>
                  <Botao variante="discreto" className="min-w-24" aria-expanded={aberta === f.id} aria-label={`${aberta === f.id ? 'Fechar' : 'Editar'} fatura de ${rotuloMes(f.mes)}`}
                    onClick={() => setAberta(aberta === f.id ? null : f.id)}>{aberta === f.id ? 'Fechar' : 'Editar'}</Botao>
                  {!f.pago_em && apagando !== f.id && <Botao variante="discreto" className="min-w-24" onClick={() => setApagando(f.id)}>Apagar</Botao>}
                </div>
                {aberta === f.id && <ComprasFatura fatura={f.id} mes={f.mes} aoMudar={recarregar} />}
                {apagando === f.id && (
                  <div className="flex flex-wrap items-end gap-2">
                    <label className="flex flex-col gap-1">
                      <span className="font-semibold">Motivo (opcional)</span>
                      <input className="campo" maxLength={300} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
                    </label>
                    <Botao variante="perigo" onClick={() => apagar(f.id)} aria-label="Apagar a fatura e as compras">Apagar</Botao>
                    <Botao variante="voltar" onClick={() => setApagando(null)}>Voltar</Botao>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  )
}

/** Fornecedor novo da fatura: CNPJ digitado sugere o nome da Receita (U39); a pessoa escolhe usar ou não. */
function NovoFornecedor({ nome, cnpj, jaUsados, onCnpj, onRenomear }: {
  nome: string; cnpj: string; jaUsados: string[]; onCnpj: (v: string) => void; onRenomear: (novo: string) => void
}) {
  const sugestao = useNomePeloCnpj(cnpj)
  const mostra = sugestao && sugestao !== nome && !jaUsados.includes(sugestao)
  return (
    <div className="flex flex-col gap-1">
      <label className="flex flex-col gap-1">
        <span>CNPJ de {nome}</span>
        <input className="campo" inputMode="numeric" value={cnpj} onChange={(e) => onCnpj(e.target.value)} />
      </label>
      {mostra && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span>Nome pelo CNPJ: <strong>{sugestao}</strong></span>
          <Botao variante="secundario" onClick={() => onRenomear(sugestao)}>Usar este nome</Botao>
        </div>
      )}
    </div>
  )
}
