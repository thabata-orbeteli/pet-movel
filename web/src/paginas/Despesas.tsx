import { Fragment, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import SeletorMes from '../componentes/SeletorMes'
import Abas from '../componentes/Abas'
import { Link, Navigate, useSearchParams } from 'react-router'
import { SecaoContasFixas } from '../componentes/CadastrosContas'
import ContasPagar from './ContasPagar'
import Botao from '../componentes/Botao'
import BotaoFlutuante from '../componentes/BotaoFlutuante'
import BotaoPlanilha from '../componentes/BotaoPlanilha'
import EditarCompraCartao from '../componentes/EditarCompraCartao'
import { ApagarLancamento, NovoLancamento } from '../componentes/FormLancamento'
import { carregarDespesas, type DespesasDoMes, type GastoCaixa, type Lancamento } from '../dados/despesas'
import { primeiroNome, rotuloAcerto } from '../lib/acerto'
import { abasDespesas, parcelaDoLancamento } from '../lib/despesas'
import { inicioMes, rotuloMes } from '../lib/fechamento'
import { formatarReais, normalizar } from '../lib/formatos'
import { hojeSP } from '../lib/van'
import { listarContasAPagar } from '../dados/contasPagar'
import { notaGastoCaixa } from '../dados/caixa'
import { Icone } from '../componentes/IconesEmail'
import { listarFaturasAPagar, listarParcelasFuturas } from '../dados/faturaCartao'
import { semFixasDistantes, textoSemNf, type ParcelaFutura } from '../lib/contasPagar'
import { useCarregar } from '../componentes/Carregavel'

const diaMes = (data: string) => `${data.slice(8, 10)}/${data.slice(5, 7)}`

/** NF de um gasto do caixa da van: o Carlos completa depois (vale mesmo com o caixa ou o mês fechado; não mexe no saldo). */
function NotaGasto({ g, aoSalvar, aoVoltar }: { g: GastoCaixa; aoSalvar: () => void; aoVoltar: () => void }) {
  const [nf, setNf] = useState(g.nf ?? '')
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  async function salvar() {
    setSalvando(true)
    try {
      await notaGastoCaixa(g.id, nf.trim())
      aoSalvar()
    } catch (e) {
      setErro((e as Error).message)
    } finally {
      setSalvando(false)
    }
  }
  return (
    <div className="flex flex-col gap-2 p-2 bg-neutro-fundo" role="group" aria-label={`NF de ${g.descricao ?? 'gasto do caixa'}`}>
      <label className="flex flex-col gap-1 max-w-md">
        <span className="text-sm font-semibold">Número da NF</span>
        <input className="campo" value={nf} maxLength={200} title="Mais de uma NF: separe por vírgula" onChange={(e) => setNf(e.target.value)} />
      </label>
      <p className="text-sm text-suave">Com NF ou foto do cupom, vai para o contador.</p>
      {erro && <p role="alert" className="text-erro font-semibold">{erro}</p>}
      <div className="flex gap-2">
        <Botao onClick={salvar} disabled={salvando}>Salvar NF</Botao>
        <Botao variante="voltar" onClick={aoVoltar}>Voltar</Botao>
      </div>
    </div>
  )
}

/** O que aparece na coluna NF de uma despesa: o número, o texto do fornecedor que não emite NF, ou "sem NF" se já foi paga (a que vai na nota de um prestador não pede). */
function celulaNf(l: Lancamento, d: DespesasDoMes) {
  if (l.fatura_cartao_id) return l.nf ?? ''
  if (l.nf) return l.nf
  const fo = d.fornecedores.find((x) => x.id === l.fornecedor_id)
  if (fo?.usa_recibo) return <span className="text-suave">{textoSemNf(fo)}</span>
  return l.pago_em && !l.prestador_nota_id ? <span className="bg-aviso px-2 rounded">sem NF</span> : ''
}

/** Tabelas no estilo dos Relatórios (Tata 20/12): cabeçalho e linhas com borda, py-2 e espaço entre as colunas. */
// no celular cada linha vira um cartão, com o valor sempre à vista (.tabela-lista, index.css)
const TABELA = 'tabela-lista w-full text-sm [&_th]:py-2 [&_th]:pr-3 [&_th]:whitespace-nowrap [&_td]:py-2 [&_td]:pr-3 [&_td]:align-top'

/** Cada bloco rola por dentro, com o cabeçalho parado no alto (Tata 30/12); o fundo do cabeçalho é o da página. */
const ROLAGEM = 'rolagem [&_thead_th]:bg-fundo max-md:[&_thead_th]:static'

/** Ao abrir Editar, Apagar ou NF numa linha do fim do bloco, a rolagem leva até o quadro que abriu. */
const irPara = (el: HTMLElement | null) => el?.scrollIntoView?.({ block: 'nearest' })

const totalDe = (lista: Lancamento[]) => lista.reduce((t, l) => t + Math.round(l.valor * 100), 0) / 100

/** Título de um bloco com o total; durante a busca, mostra quantas linhas achou e a soma só delas. */
function TituloBloco({ titulo, total, achadas }: { titulo: string; total: number; achadas?: string }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-4">
      <h2 className="font-titulo font-bold text-xl uppercase">{titulo}</h2>
      <p className="font-bold">{achadas && <span className="mr-2 font-normal text-sm text-suave">{achadas}</span>}{formatarReais(total)}</p>
    </div>
  )
}

function DespesasDoMes({ abas }: { abas?: ReactNode }) {
  const [params, setParams] = useSearchParams()
  const mesAtual = inicioMes(hojeSP())
  const pedido = params.get('mes') ?? ''
  const mes = /^\d{4}-\d{2}$/.test(pedido) ? `${pedido}-01` : mesAtual
  const [d, setD] = useState<DespesasDoMes | null>(null)
  const [parcelas, setParcelas] = useState<ParcelaFutura[]>([])
  const [erro, setErro] = useState<string | null>(null)
  const [novo, setNovo] = useState(false)
  const [apagando, setApagando] = useState<string | null>(null)
  const [editando, setEditando] = useState<string | null>(null)
  const [notaDe, setNotaDe] = useState<string | null>(null)
  const [foiPara, setFoiPara] = useState<string | null>(null)

  const carregar = useCallback(async () => {
    try {
      const tudo = await carregarDespesas(mes)
      // as receitas têm tela própria: Financeiro › Outras receitas (Tata 23/12)
      setD({ ...tudo, lancamentos: tudo.lancamentos.filter((l) => l.tipo === 'despesa') })
      setErro(null)
    } catch (e) {
      setErro((e as Error).message)
    }
  }, [mes])
  useEffect(() => {
    setD(null); setNovo(false); setApagando(null); setEditando(null); setNotaDe(null); setFoiPara(null); void carregar()
  }, [carregar])

  // Tata 30/12: as parcelas que o app já conhece aparecem nos próximos meses, só para consulta (nada é gravado: quando a
  // fatura do mês é importada, as compras dela tomam o lugar). Se falhar, a tela abre sem elas.
  useEffect(() => {
    listarParcelasFuturas().then((l) => setParcelas(l ?? []))
      .catch((e: unknown) => console.error('parcelas futuras do cartão', e))
  }, [])

  const nomeCategoria = useMemo(() => new Map((d?.categorias ?? []).map((c) => [c.id, c.nome])), [d])
  const nomeFornecedor = useMemo(() => new Map((d?.fornecedores ?? []).map((f) => [f.id, f.nome])), [d])
  // a origem está no dado: compra importada da fatura tem fatura_cartao_id; o resto foi cadastrado no app (Tata 30/12)
  const doCartao = (d?.lancamentos ?? []).filter((l) => l.fatura_cartao_id)
  // conta do sócio que a empresa paga (convênio): bloco próprio, fora do total e dos relatórios (Tata 30/12)
  const cadastradas = (d?.lancamentos ?? []).filter((l) => !l.fatura_cartao_id && !l.acerto)
  // conta da empresa que o sócio paga (financiamento): bloco próprio, mas continua nos relatórios (Tata 30/12)
  const socioPaga = (d?.lancamentos ?? []).filter((l) => l.acerto === 'socio_paga')
  const doSocio = (d?.lancamentos ?? []).filter((l) => l.acerto === 'do_socio')
  const nomePrestador = (id: string | null | undefined) => d?.prestadores?.find((p) => p.id === id)?.nome ?? 'prestador'
  const nomeSocio = (id: string | null | undefined) => d?.socios?.find((s) => s.id === id)?.nome
  // Tata 30/12: uma busca só, que filtra os três blocos enquanto digita
  const [busca, setBusca] = useState('')
  const buscando = normalizar(busca) !== ''
  const acha = (data: string, categoria: string | null, valor: number, ...textos: (string | null | undefined)[]) => {
    const reais = formatarReais(valor)
    return normalizar([diaMes(data), nomeCategoria.get(categoria ?? ''), reais, reais.replace(/\./g, ''), ...textos].join(' ')).includes(normalizar(busca))
  }
  const filtrar = (lista: Lancamento[]) => !buscando ? lista : lista.filter((l) =>
    acha(l.data, l.categoria_id, l.valor, l.descricao, l.nf, nomeFornecedor.get(l.fornecedor_id ?? ''), parcelaDoLancamento(l), rotuloAcerto(l.acerto, nomeSocio(l.acerto_socio_id)), l.prestador_nota_id ? nomePrestador(l.prestador_nota_id) : null))
  const boletoVisivel = filtrar(cadastradas)
  const cartaoVisivel = filtrar(doCartao)
  const socioPagaVisivel = filtrar(socioPaga)
  const socioVisivel = filtrar(doSocio)
  const nomesSocios = (lista: Lancamento[]) => [...new Set(lista.map((l) => primeiroNome(nomeSocio(l.acerto_socio_id) ?? 'Sócio')))].join(' e ')
  const caixaVisivel = (d?.gastosCaixa ?? []).filter((g) => !buscando
    || acha(g.data, g.categoria_id, g.valor, g.descricao, g.nf, d?.vans.find((v) => v.id === g.van_id)?.nome))
  const previstas = d?.fechado ? [] : parcelas.filter((p) => p.mes === mes)
  const previstasVisiveis = previstas.filter((p) => !buscando
    || acha(p.compra?.data ?? p.vencimento, p.compra?.categoria_id ?? null, p.valor, p.compra?.descricao ?? p.descricao, p.compra?.nf,
      nomeFornecedor.get(p.fornecedor_id ?? ''), p.parcela, 'prevista'))
  const totalPrevisto = previstasVisiveis.reduce((t, p) => t + Math.round(p.valor * 100), 0) / 100
  const achadas = (n: number, de: number) => (buscando ? `${n} de ${de}` : undefined)
  const vansColunas = useMemo(() => {
    if (!d) return []
    const usadas = new Set([...d.lancamentos.flatMap((l) => l.rateio.map((r) => r.van_id)), ...d.gastosCaixa.map((g) => g.van_id)])
    return d.vans.filter((v) => v.ativa || usadas.has(v.id))
  }, [d])

  /** Tabela de lançamentos: a mesma para as cadastradas no app e para as compras do cartão. */
  const tabela = (d: DespesasDoMes, lista: Lancamento[], comPlanilha: boolean, previstas: ParcelaFutura[] = []) => (
    // Tata 20/12: tabela no estilo dos Relatórios (linhas com borda, espaço entre as colunas)
    <table className={TABELA}>
      <thead>
        <tr className="text-left border-b border-borda">
          <th>Data</th><th>Categoria</th><th>Descrição</th><th className="text-center">Parcela</th><th>NF</th>
          <th className="text-right">Valor</th>
          {vansColunas.map((v) => <th key={v.id} className="text-right whitespace-nowrap">{v.nome}</th>)}
          <th className="text-right">{comPlanilha && <BotaoPlanilha relatorio="Despesas" mes={rotuloMes(mes)} abas={() => abasDespesas(d)} />}</th>
        </tr>
      </thead>
      <tbody>
        {lista.length + previstas.length === 0 && <tr><td colSpan={7 + vansColunas.length}>Nada encontrado neste bloco.</td></tr>}
        {lista.map((l) => (
          <Fragment key={l.id}>
            <tr className="border-b border-borda">
              <td className="c-data whitespace-nowrap">{diaMes(l.data)}</td>
              <td className="c-cat">{nomeCategoria.get(l.categoria_id ?? '') ?? '—'}</td>
              <td className="c-desc">{l.descricao ?? ''}{l.prestador_nota_id && (
                <span className="block text-sm text-suave">Na nota de {nomePrestador(l.prestador_nota_id)}</span>
              )}{!l.pago_em && l.vencimento && (
                <span className="ml-1 text-sm font-semibold text-erro">a pagar · vence {diaMes(l.vencimento)}</span>)}
                {l.fornecedor_id && nomeFornecedor.get(l.fornecedor_id) && (
                  <span className="block text-suave">{nomeFornecedor.get(l.fornecedor_id)}</span>)}</td>
              <td className="c-parcela text-center whitespace-nowrap">{parcelaDoLancamento(l)}</td>
              <td className="c-nf min-w-24" data-nf={l.nf ? '' : undefined}>{celulaNf(l, d)}</td>
              <td className="c-valor text-right whitespace-nowrap">{formatarReais(l.valor)}</td>
              {vansColunas.map((v) => {
                const r = l.rateio.find((x) => x.van_id === v.id)
                return <td key={v.id} className="c-van text-right whitespace-nowrap">{r && r.valor > 0 ? formatarReais(r.valor) : ''}</td>
              })}
              <td className="c-acoes text-right">
                {l.fatura_cartao_id ? (
                  // compra do cartão: edita fornecedor, categoria, NF e van, ou divide (Thábata 20/12)
                  editando !== l.id && (
                    <div className="flex gap-2 justify-end">
                      <Botao variante="discreto" aria-label={`Editar ${l.descricao ?? 'compra'} ${diaMes(l.data)}`}
                        onClick={() => { setEditando(l.id); setApagando(null); setNovo(false) }}>Editar</Botao>
                    </div>
                  )
                ) : !d.fechado && apagando !== l.id && editando !== l.id && (
                  <div className="flex gap-2 justify-end">
                    <Botao variante="discreto" aria-label={`Editar ${l.descricao ?? 'lançamento'} ${diaMes(l.data)}`}
                      onClick={() => { setEditando(l.id); setApagando(null); setNovo(false) }}>Editar</Botao>
                    <Botao variante="discreto" aria-label={`Apagar ${l.descricao ?? 'lançamento'} ${diaMes(l.data)}`}
                      onClick={() => { setApagando(l.id); setEditando(null) }}>Apagar</Botao>
                  </div>
                )}
              </td>
            </tr>
            {apagando === l.id && (
              <tr ref={irPara}><td colSpan={7 + vansColunas.length}>
                <ApagarLancamento l={l} aoVoltar={() => setApagando(null)} aoApagar={() => { setApagando(null); void carregar() }} />
              </td></tr>
            )}
            {editando === l.id && l.fatura_cartao_id && (
              <tr ref={irPara}><td colSpan={7 + vansColunas.length} className="py-2">
                <EditarCompraCartao l={l} fornecedores={d.fornecedores} categorias={d.categorias} vans={d.vans}
                  aoVoltar={() => setEditando(null)} aoSalvar={() => { setEditando(null); void carregar() }} />
              </td></tr>
            )}
            {editando === l.id && !l.fatura_cartao_id && (
              <tr ref={irPara}><td colSpan={7 + vansColunas.length} className="py-2">
                <NovoLancamento tipo="despesa" mes={mes} d={d} editando={l} aoVoltar={() => setEditando(null)}
                  aoSalvar={(para) => { setEditando(null); setFoiPara(para); void carregar() }} />
              </td></tr>
            )}
          </Fragment>
        ))}
        {previstas.map((p, i) => (
          <tr key={`prevista-${i}`} className="border-b border-borda text-suave">
            <td className="c-data whitespace-nowrap">{diaMes(p.compra?.data ?? p.vencimento)}</td>
            <td className="c-cat">{nomeCategoria.get(p.compra?.categoria_id ?? '') ?? '—'}</td>
            <td className="c-desc">{p.compra?.descricao ?? p.descricao}
              {nomeFornecedor.get(p.fornecedor_id ?? '') && <span className="block">{nomeFornecedor.get(p.fornecedor_id ?? '')}</span>}</td>
            <td className="c-parcela text-center whitespace-nowrap">{p.parcela}</td>
            <td className="c-nf min-w-24" data-nf={p.compra?.nf ? '' : undefined}>{p.compra?.nf ?? ''}</td>
            <td className="c-valor text-right whitespace-nowrap">{formatarReais(p.valor)}</td>
            {vansColunas.map((v) => {
              const r = p.compra?.rateio?.find((x) => x.van_id === v.id)
              return <td key={v.id} className="c-van text-right whitespace-nowrap">{r && r.valor > 0 ? formatarReais(r.valor) : ''}</td>
            })}
            <td className="c-acoes text-right"><span className="text-sm">prevista</span></td>
          </tr>
        ))}
      </tbody>
    </table>
  )

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-4 justify-between">
        <div>
          <p className="text-sm text-suave">Mês de referência</p>
          <h1 className="font-titulo font-bold text-3xl uppercase">Despesas de {rotuloMes(mes)}</h1>
        </div>
        {/* Tata 20/12: "+ Despesa" no alto, ao lado do mês (notebook e tablet); no celular ele flutua no canto */}
        <div className="flex flex-wrap items-end gap-2">
          {d && !d.fechado && !novo && <Botao className="hidden md:inline-flex" onClick={() => setNovo(true)}>+ Nova despesa</Botao>}
          <SeletorMes mes={mes} onTrocar={(m) => setParams({ mes: m.slice(0, 7) })} />
        </div>
      </div>
      {abas}
      {/* Thábata 19/12: os avisos de contas a pagar ficam só no Painel (Avisos) e na própria aba A pagar */}

      {erro && <p role="alert" className="text-erro font-semibold">{erro}</p>}
      {!d && !erro && <p>Carregando…</p>}
      {d && (
        <>
          {d.fechado && (
            <p className="border-2 border-amarelo rounded p-3 font-semibold">Mês fechado: só leitura. Para alterar algo, reabra o mês em Cobrança.</p>
          )}
          {/* Tata 20/12: "Baixar planilha" no cabeçalho da tabela, depois da última van; sem lançamentos, fica aqui */}
          {d.lancamentos.length === 0 && <BotaoPlanilha relatorio="Despesas" mes={rotuloMes(mes)} abas={() => abasDespesas(d)} />}
          {!d.fechado && !novo && (
            <BotaoFlutuante aria-label="+ Nova despesa (celular)" onClick={() => { setNovo(true); window.scrollTo({ top: 0, behavior: 'smooth' }) }}>+ Nova despesa</BotaoFlutuante>
          )}
          {!d.fechado && novo && (
            <NovoLancamento tipo="despesa" mes={mes} d={d} aoVoltar={() => setNovo(false)}
              aoSalvar={(para) => { setNovo(false); setFoiPara(para); void carregar() }} />
          )}
          {foiPara && (
            <p role="status" className="border-2 border-amarelo rounded p-3 font-semibold">
              Lançada em {rotuloMes(foiPara)}: a conta entra no mês do vencimento (ou no mês do pagamento, se for paga antes).{' '}
              <Link className="underline" to={`?mes=${foiPara.slice(0, 7)}`}>Ver {rotuloMes(foiPara)}</Link>
            </p>
          )}
          {d.lancamentos.length + d.gastosCaixa.length + previstas.length > 0 && (
            <div role="search" className="flex items-center gap-2 px-4 rounded-full bg-white border border-borda focus-within:border-escuro w-full md:max-w-md">
              <Icone nome="buscar" className="size-5 text-suave" />
              <input type="search" className="flex-1 min-w-0 min-h-11 bg-transparent outline-none" aria-label="Buscar despesa"
                placeholder="Buscar fornecedor, categoria, NF ou valor" value={busca} onChange={(e) => setBusca(e.target.value)} />
            </div>
          )}
          {d.lancamentos.length + previstas.length === 0 ? <p>Nenhum lançamento neste mês.</p> : (
            <>
              <section aria-label="Boleto">
                <TituloBloco titulo="Boleto" total={totalDe(boletoVisivel)} achadas={achadas(boletoVisivel.length, cadastradas.length)} />
                <p className="text-sm text-suave">O que vocês lançaram, mais as contas fixas do mês.</p>
                {cadastradas.length === 0 ? <p>Nenhum lançamento neste bloco neste mês.</p> : <div className={ROLAGEM}>{tabela(d, boletoVisivel, true)}</div>}
              </section>
              {socioPaga.length > 0 && (
                <section aria-label="O sócio paga" className="rounded-2xl border-2 border-borda bg-white p-3">
                  <TituloBloco titulo={`${nomesSocios(socioPaga)} ${new Set(socioPaga.map((l) => l.acerto_socio_id)).size > 1 ? 'pagam' : 'paga'}`}
                    total={totalDe(socioPagaVisivel)} achadas={achadas(socioPagaVisivel.length, socioPaga.length)} />
                  <p className="text-sm">Conta da empresa paga na conta pessoal: continua nos relatórios e entra no que falta pegar
                    em <Link className="underline" to={`/admin/retirada?mes=${mes.slice(0, 7)}`}>Sócios</Link>.</p>
                  <div className="rolagem [&_thead_th]:static [&_thead_th]:bg-transparent [&_thead]:bg-transparent">{tabela(d, socioPagaVisivel, cadastradas.length === 0)}</div>
                </section>
              )}
              {doSocio.length > 0 && (
                <section aria-label="Contas do sócio" className="rounded-2xl border-2 border-amarelo bg-aviso/40 p-3">
                  <TituloBloco titulo={`Contas de ${nomesSocios(doSocio)}`}
                    total={totalDe(socioVisivel)} achadas={achadas(socioVisivel.length, doSocio.length)} />
                  <p className="text-sm">A empresa paga e vai para o contador, mas não é despesa da empresa: fica fora dos relatórios e desconta
                    da <Link className="underline" to={`/admin/retirada?mes=${mes.slice(0, 7)}`}>retirada do sócio</Link>.</p>
                  <div className="rolagem [&_thead_th]:static [&_thead_th]:bg-transparent [&_thead]:bg-transparent">{tabela(d, socioVisivel, cadastradas.length + socioPaga.length === 0)}</div>
                </section>
              )}
              <section aria-label="Do cartão">
                <TituloBloco titulo="Do cartão" total={Math.round((totalDe(cartaoVisivel) + totalPrevisto) * 100) / 100}
                  achadas={[achadas(cartaoVisivel.length + previstasVisiveis.length, doCartao.length + previstas.length),
                    totalPrevisto > 0 && (cartaoVisivel.length === 0 ? 'previsto' : `inclui ${formatarReais(totalPrevisto)} previsto`)]
                    .filter(Boolean).join(' · ') || undefined} />
                <p className="text-sm text-suave">Compras da fatura do cartão (entram ao subir a fatura).{' '}
                  <Link className="underline" to="/admin/contabilidade">Ver Cartão e banco</Link></p>
                {previstas.length > 0 && <p className="text-sm text-suave">Previstas: parcelas de compras que já vieram numa fatura. Só para consulta, até a fatura deste mês subir.</p>}
                {doCartao.length + previstas.length === 0 ? <p>Nenhuma compra do cartão neste mês.</p> : <div className={ROLAGEM}>{tabela(d, cartaoVisivel, cadastradas.length + socioPaga.length + doSocio.length === 0 && d.lancamentos.length > 0, previstasVisiveis)}</div>}
              </section>
            </>
          )}

          <section aria-label="Do caixa das vans">
            <h2 className="font-titulo font-bold text-xl uppercase">Do caixa das vans</h2>
            <p className="text-sm text-suave">Gastos do caixa das vans (entram sozinhos).{' '}
              <Link className="underline" to="/admin/caixas">Ver Caixa das vans</Link></p>
            {d.gastosCaixa.length === 0 ? <p>Nenhum gasto no caixa neste mês.</p> : (
              <div className={ROLAGEM}><table className={TABELA}>
                <thead><tr className="text-left border-b border-borda"><th>Data</th><th>Van</th><th>Categoria</th><th>Descrição</th><th>NF</th><th className="text-right">Valor</th><th /></tr></thead>
                <tbody>
                  {caixaVisivel.length === 0 && <tr><td colSpan={7}>Nada encontrado neste bloco.</td></tr>}
                  {caixaVisivel.map((g) => (
                    <Fragment key={g.id}>
                      <tr className="border-b border-borda">
                        <td className="c-data whitespace-nowrap">{diaMes(g.data)}</td>
                        <td className="c-parcela">{d.vans.find((v) => v.id === g.van_id)?.nome ?? ''}</td>
                        <td className="c-cat">{nomeCategoria.get(g.categoria_id ?? '') ?? ''}</td>
                        <td className="c-desc">{g.descricao ?? ''}</td>
                        <td className="c-nf" data-nf={g.nf ? '' : undefined}>{g.nf ?? ''}</td>
                        <td className="c-valor text-right whitespace-nowrap">{formatarReais(g.valor)}</td>
                        <td className="c-acoes text-right">
                          {notaDe !== g.id && (
                            <Botao variante="discreto" aria-label={`${g.nf ? 'Editar' : 'Incluir'} NF de ${g.descricao ?? 'gasto'} ${diaMes(g.data)}`}
                              onClick={() => setNotaDe(g.id)}>{g.nf ? 'Editar NF' : 'Incluir NF'}</Botao>
                          )}
                        </td>
                      </tr>
                      {notaDe === g.id && (
                        <tr ref={irPara}><td colSpan={7}>
                          <NotaGasto g={g} aoVoltar={() => setNotaDe(null)} aoSalvar={() => { setNotaDe(null); void carregar() }} />
                        </td></tr>
                      )}
                    </Fragment>
                  ))}
                </tbody>
              </table></div>
            )}
          </section>

          {/* U86: os totais por van viraram um lugar só, o Resultado do mês */}
          <p className="text-sm">
            O total de cada van fica em <Link className="underline" to={`/admin/relatorios?mes=${mes.slice(0, 7)}&aba=resultados`}>Relatórios › Resultado</Link>.
          </p>
        </>
      )}
    </div>
  )
}

// Contas fixas saíram de Configurações › Empresa (Tata 31/12): o cadastro do que se repete todo mês fica ao lado do que se paga
const ABAS_DESPESAS = ['a-pagar', 'lancadas', 'contas-fixas'] as const
type AbaDespesas = (typeof ABAS_DESPESAS)[number]

/**
 * Item 14 (Thábata 16/12): Despesas e Contas a pagar numa tela só, em duas abas, sem juntar as listas.
 * "Lançadas" = lançamentos do mês; "A pagar" = contas por vencimento, com o pagar várias de uma vez.
 * A aba fica no endereço (?aba=a-pagar), e /admin/contas-a-pagar leva direto para ela. "A pagar" vem primeiro (Thábata 19/12).
 */
export default function Despesas() {
  const [params, setParams] = useSearchParams()
  const aba: AbaDespesas = ABAS_DESPESAS.find((a) => a === params.get('aba')) ?? 'lancadas'
  const aPagar = aba === 'a-pagar'
  const receitaAntiga = params.get('receita')
  function trocar(para: AbaDespesas) {
    const p: Record<string, string> = {}
    const mes = params.get('mes')
    if (mes) p.mes = mes
    if (para !== 'lancadas') p.aba = para
    setParams(p)
  }
  // Tata 20/12 (opção A): abas sublinhadas logo embaixo do título, coladas na tabela; "A pagar" com o número de
  // contas em aberto (vermelho se alguma venceu). Erro na contagem não derruba a tela: a aba fica sem número.
  // Tata 30/12: o número é o do mês escolhido (com "Todas em aberto", o de todas), com a fatura do cartão que vence nele.
  const { dados: todasAbertas, recarregar: recontar } = useCarregar(async () => {
    const [contas, faturas] = await Promise.all([listarContasAPagar(), listarFaturasAPagar()])
    return [...(contas ?? []).map((c) => ({ mes: c.mes, vencimento: c.vencimento, conta_fixa_id: c.conta_fixa_id })),
      ...(faturas ?? []).map((f) => ({ mes: `${f.vencimento.slice(0, 7)}-01`, vencimento: f.vencimento, conta_fixa_id: null }))]
  })
  const pedido = params.get('mes') ?? ''
  const mesDaAba = /^\d{4}-\d{2}$/.test(pedido) ? pedido : hojeSP().slice(0, 7)
  const abertas = aPagar && pedido === 'todas' ? todasAbertas && semFixasDistantes(todasAbertas, hojeSP()) : todasAbertas?.filter((c) => c.mes.slice(0, 7) === mesDaAba)
  const hoje = hojeSP()
  const vencidas = (abertas ?? []).filter((c) => c.vencimento < hoje).length
  const rotuloAPagar = (
    <>
      A pagar
      {abertas && abertas.length > 0 && (
        <span aria-label={vencidas ? `(${abertas.length}, ${vencidas} vencida${vencidas === 1 ? '' : 's'})` : `(${abertas.length})`}
          className={`rounded-full px-2 text-xs text-white ${vencidas ? 'bg-erro' : 'bg-escuro'}`}>{abertas.length}</span>
      )}
    </>
  )
  const abas = (
    <Abas rotulo="Abas das despesas" abas={[['a-pagar', rotuloAPagar], ['lancadas', 'Lançadas'], ['contas-fixas', 'Contas fixas']] as const}
      atual={aba} onTrocar={trocar} />
  )
  // endereço antigo de "Lançar comissão" (até 23/12)
  if (receitaAntiga) return <Navigate to={`/admin/receitas?${params.toString()}`} replace />
  return (
    <main className="p-4 flex flex-col gap-4 max-w-6xl">
      {aPagar ? <ContasPagar embutida abas={abas} aoMudar={recontar} /> : aba === 'lancadas' ? <DespesasDoMes abas={abas} /> : (
        <>
          <h1 className="font-titulo font-bold text-3xl uppercase">Despesas</h1>
          {abas}
          <SecaoContasFixas />
        </>
      )}
    </main>
  )
}
