import { Fragment, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import SeletorMes from '../componentes/SeletorMes'
import Abas, { Filtros } from '../componentes/Abas'
import { Link, Navigate, useSearchParams } from 'react-router'
import ContasPagar from './ContasPagar'
import Botao from '../componentes/Botao'
import BotaoFlutuante from '../componentes/BotaoFlutuante'
import BotaoPlanilha from '../componentes/BotaoPlanilha'
import EditarCompraCartao from '../componentes/EditarCompraCartao'
import { ApagarLancamento, NovoLancamento } from '../componentes/FormLancamento'
import { carregarDespesas, type DespesasDoMes, type GastoCaixa, type Lancamento } from '../dados/despesas'
import { abasDespesas, parcelaDoLancamento } from '../lib/despesas'
import { inicioMes, rotuloMes } from '../lib/fechamento'
import { formatarReais } from '../lib/formatos'
import { hojeSP } from '../lib/van'
import { listarContasAPagar } from '../dados/contasPagar'
import { notaGastoCaixa } from '../dados/caixa'
import { textoSemNf } from '../lib/contasPagar'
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

/** O que aparece na coluna NF de uma despesa: o número, o texto do fornecedor que não emite NF, ou "sem NF" se já foi paga. */
function celulaNf(l: Lancamento, d: DespesasDoMes) {
  if (l.fatura_cartao_id) return l.nf ?? ''
  if (l.nf) return l.nf
  const fo = d.fornecedores.find((x) => x.id === l.fornecedor_id)
  if (fo?.usa_recibo) return <span className="text-suave">{textoSemNf(fo)}</span>
  return l.pago_em ? <span className="bg-aviso px-2 rounded">sem NF</span> : ''
}

/** Tabelas no estilo dos Relatórios (Tata 20/12): cabeçalho e linhas com borda, py-2 e espaço entre as colunas. */
// no celular cada linha vira um cartão, com o valor sempre à vista (.tabela-lista, index.css)
const TABELA = 'tabela-lista w-full text-sm [&_th]:py-2 [&_th]:pr-3 [&_th]:whitespace-nowrap [&_td]:py-2 [&_td]:pr-3 [&_td]:align-top'

const totalDe = (lista: Lancamento[]) => lista.reduce((t, l) => t + Math.round(l.valor * 100), 0) / 100

function TituloBloco({ titulo, total }: { titulo: string; total: number }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-4">
      <h2 className="font-titulo font-bold text-xl uppercase">{titulo}</h2>
      <p className="font-bold">{formatarReais(total)}</p>
    </div>
  )
}

function DespesasDoMes({ abas }: { abas?: ReactNode }) {
  const [params, setParams] = useSearchParams()
  const mesAtual = inicioMes(hojeSP())
  const pedido = params.get('mes') ?? ''
  const mes = /^\d{4}-\d{2}$/.test(pedido) ? `${pedido}-01` : mesAtual
  const [d, setD] = useState<DespesasDoMes | null>(null)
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

  const nomeCategoria = useMemo(() => new Map((d?.categorias ?? []).map((c) => [c.id, c.nome])), [d])
  const nomeFornecedor = useMemo(() => new Map((d?.fornecedores ?? []).map((f) => [f.id, f.nome])), [d])
  // a origem está no dado: compra importada da fatura tem fatura_cartao_id; o resto foi cadastrado no app (Tata 30/12)
  const doCartao = (d?.lancamentos ?? []).filter((l) => l.fatura_cartao_id)
  const cadastradas = (d?.lancamentos ?? []).filter((l) => !l.fatura_cartao_id)
  // PRÉVIA: ?opcao=filtro mostra a segunda opção; sai do código depois da escolha
  const porFiltro = params.get('opcao') === 'filtro'
  const [mostrar, setMostrar] = useState<'todas' | 'cadastradas' | 'cartao'>('todas')
  const listaFiltrada = mostrar === 'cartao' ? doCartao : mostrar === 'cadastradas' ? cadastradas : d?.lancamentos ?? []
  const vansColunas = useMemo(() => {
    if (!d) return []
    const usadas = new Set([...d.lancamentos.flatMap((l) => l.rateio.map((r) => r.van_id)), ...d.gastosCaixa.map((g) => g.van_id)])
    return d.vans.filter((v) => v.ativa || usadas.has(v.id))
  }, [d])

  /** Tabela de lançamentos: a mesma para as cadastradas no app e para as compras do cartão. */
  const tabela = (d: DespesasDoMes, lista: Lancamento[], comPlanilha: boolean) => (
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
        {lista.map((l) => (
          <Fragment key={l.id}>
            <tr className="border-b border-borda">
              <td className="c-data whitespace-nowrap">{diaMes(l.data)}</td>
              <td className="c-cat">{nomeCategoria.get(l.categoria_id ?? '') ?? '—'}</td>
              <td className="c-desc">{l.descricao ?? ''}{!l.pago_em && l.vencimento && (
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
              <tr><td colSpan={7 + vansColunas.length}>
                <ApagarLancamento l={l} aoVoltar={() => setApagando(null)} aoApagar={() => { setApagando(null); void carregar() }} />
              </td></tr>
            )}
            {editando === l.id && l.fatura_cartao_id && (
              <tr><td colSpan={7 + vansColunas.length} className="py-2">
                <EditarCompraCartao l={l} fornecedores={d.fornecedores} categorias={d.categorias} vans={d.vans}
                  aoVoltar={() => setEditando(null)} aoSalvar={() => { setEditando(null); void carregar() }} />
              </td></tr>
            )}
            {editando === l.id && !l.fatura_cartao_id && (
              <tr><td colSpan={7 + vansColunas.length} className="py-2">
                <NovoLancamento tipo="despesa" mes={mes} d={d} editando={l} aoVoltar={() => setEditando(null)}
                  aoSalvar={(para) => { setEditando(null); setFoiPara(para); void carregar() }} />
              </td></tr>
            )}
          </Fragment>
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
          {d.lancamentos.length === 0 ? <p>Nenhum lançamento neste mês.</p> : porFiltro ? (
            <section aria-label="Lançamentos" className="flex flex-col gap-2 overflow-x-auto">
              <Filtros rotulo="Mostrar" atual={mostrar} onTrocar={setMostrar} opcoes={([
                ['todas', `Todas (${d.lancamentos.length})`],
                ['cadastradas', `Cadastradas (${cadastradas.length})`],
                ['cartao', `Cartão (${doCartao.length})`],
              ] as const).filter(([v]) => v === 'todas' || (v === 'cartao' ? doCartao : cadastradas).length > 0)} />
              <p className="text-sm">Total: <strong>{formatarReais(totalDe(listaFiltrada))}</strong></p>
              {tabela(d, listaFiltrada, true)}
            </section>
          ) : (
            <>
              <section aria-label="Cadastradas no app" className="overflow-x-auto">
                <TituloBloco titulo="Cadastradas no app" total={totalDe(cadastradas)} />
                <p className="text-sm text-suave">O que vocês lançaram, mais as contas fixas do mês.</p>
                {cadastradas.length === 0 ? <p>Nenhuma despesa cadastrada neste mês.</p> : tabela(d, cadastradas, true)}
              </section>
              <section aria-label="Do cartão" className="overflow-x-auto">
                <TituloBloco titulo="Do cartão" total={totalDe(doCartao)} />
                <p className="text-sm text-suave">Compras da fatura do cartão (entram ao subir a fatura).{' '}
                  <Link className="underline" to="/admin/contabilidade">Ver Cartão e banco</Link></p>
                {doCartao.length === 0 ? <p>Nenhuma compra do cartão neste mês.</p> : tabela(d, doCartao, cadastradas.length === 0)}
              </section>
            </>
          )}

          <section aria-label="Do caixa das vans" className="overflow-x-auto">
            <h2 className="font-titulo font-bold text-xl uppercase">Do caixa das vans</h2>
            <p className="text-sm text-suave">Gastos do caixa das vans (entram sozinhos).{' '}
              <Link className="underline" to="/admin/caixas">Ver Caixa das vans</Link></p>
            {d.gastosCaixa.length === 0 ? <p>Nenhum gasto no caixa neste mês.</p> : (
              <table className={TABELA}>
                <thead><tr className="text-left border-b border-borda"><th>Data</th><th>Van</th><th>Categoria</th><th>Descrição</th><th>NF</th><th className="text-right">Valor</th><th /></tr></thead>
                <tbody>
                  {d.gastosCaixa.map((g) => (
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
                        <tr><td colSpan={7}>
                          <NotaGasto g={g} aoVoltar={() => setNotaDe(null)} aoSalvar={() => { setNotaDe(null); void carregar() }} />
                        </td></tr>
                      )}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            )}
          </section>

          {/* U86: os totais por van viraram um lugar só, o Resultado do mês */}
          <p className="text-sm">
            O total de cada van fica em <Link className="underline" to={`/admin/relatorios?mes=${mes.slice(0, 7)}&aba=resultados`}>Relatórios › Resultado do mês</Link>.
          </p>
        </>
      )}
    </div>
  )
}

/**
 * Item 14 (Thábata 16/12): Despesas e Contas a pagar numa tela só, em duas abas, sem juntar as listas.
 * "Lançadas" = lançamentos do mês; "A pagar" = contas por vencimento, com o pagar várias de uma vez.
 * A aba fica no endereço (?aba=a-pagar), e /admin/contas-a-pagar leva direto para ela. "A pagar" vem primeiro (Thábata 19/12).
 */
export default function Despesas() {
  const [params, setParams] = useSearchParams()
  const aPagar = params.get('aba') === 'a-pagar'
  const receitaAntiga = params.get('receita')
  function trocar(paraAPagar: boolean) {
    const p: Record<string, string> = {}
    const mes = params.get('mes')
    if (mes) p.mes = mes
    if (paraAPagar) p.aba = 'a-pagar'
    setParams(p)
  }
  // Tata 20/12 (opção A): abas sublinhadas logo embaixo do título, coladas na tabela; "A pagar" com o número de
  // contas em aberto (vermelho se alguma venceu). Erro na contagem não derruba a tela: a aba fica sem número.
  const { dados: abertas } = useCarregar(async () => (await listarContasAPagar()) ?? [])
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
    <Abas rotulo="Abas das despesas" abas={[['a-pagar', rotuloAPagar], ['lancadas', 'Lançadas']] as const}
      atual={aPagar ? 'a-pagar' : 'lancadas'} onTrocar={(v) => trocar(v === 'a-pagar')} />
  )
  // endereço antigo de "Lançar comissão" (até 23/12)
  if (receitaAntiga) return <Navigate to={`/admin/receitas?${params.toString()}`} replace />
  return (
    <main className="p-4 flex flex-col gap-4 max-w-6xl">
      {aPagar ? <ContasPagar embutida abas={abas} /> : <DespesasDoMes abas={abas} />}
    </main>
  )
}
