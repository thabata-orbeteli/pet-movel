import { Fragment, useCallback, useEffect, useMemo, useState } from 'react'
import { separarGrupo, SEPARADOR } from '../lib/categorias'
import { criarCategoriaGasto } from '../dados/cadastros'
import { Link, useSearchParams } from 'react-router'
import ContasPagar from './ContasPagar'
import Botao from '../componentes/Botao'
import BotaoPlanilha from '../componentes/BotaoPlanilha'
import CampoDinheiro from '../componentes/CampoDinheiro'
import ListaBusca from '../componentes/ListaBusca'
import {
  apagarLancamento, carregarDespesas, definirFaturamentoReferencia, salvarLancamento, type DespesasDoMes, type Lancamento,
} from '../dados/despesas'
import {
  abasDespesas, mesDaDespesa, montarEnvio, PEDE_REFERENCIA, ROTULO_DIVISAO, rotuloParcela, somarPorVan, type Divisao, type FormLancamento,
} from '../lib/despesas'
import { inicioMes, rotuloMes, somarMeses } from '../lib/fechamento'
import { formatarReais } from '../lib/formatos'
import { hojeSP } from '../lib/van'
import { definirPagamento } from '../dados/contasPagar'
import { FORMAS, type FormaPagamento } from '../lib/contasPagar'
import { useCarregar } from '../componentes/Carregavel'
import { criarParceiro, definirReceitaParceria, listarParceiros } from '../dados/parcerias'

type Pagamento = { vencimento: string; pagoEm: string; forma: FormaPagamento | null; fornecedor: string | null; nf: string }
const pagamentoVazio: Pagamento = { vencimento: '', pagoEm: '', forma: null, fornecedor: null, nf: '' }

const diaMes = (data: string) => `${data.slice(8, 10)}/${data.slice(5, 7)}`

function formVazio(mes: string): FormLancamento {
  const hoje = hojeSP()
  return {
    tipo: 'despesa', data: inicioMes(hoje) === mes ? hoje : mes, categoria: null, descricao: '', valor: null,
    divisao: 'todas', vans: [null, null], valoresPorVan: {}, parcelas: 1,
  }
}

function NovoLancamento({ mes, d, aoSalvar, aoVoltar }: {
  mes: string; d: DespesasDoMes; aoSalvar: (foiPara: string | null) => void; aoVoltar: () => void
}) {
  const [f, setF] = useState<FormLancamento>(() => formVazio(mes))
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  const [referencia, setReferencia] = useState<Record<string, number | null> | null>(null)
  const [pg, setPg] = useState<Pagamento>(pagamentoVazio)
  // receita de parceria (ex.: comissão da Petlove): parceiro e NF emitida para ele (Thábata 18/12)
  const [parceria, setParceria] = useState<{ parceiro: string | null; nf: string }>({ parceiro: null, nf: '' })
  const [versaoParceiros, setVersaoParceiros] = useState(0)
  const { dados: parceiros } = useCarregar(listarParceiros, versaoParceiros)
  async function novoParceiro(nome: string) {
    if (!nome.trim()) return
    try {
      const id = await criarParceiro(nome)
      setParceria((x) => ({ ...x, parceiro: id }))
      setVersaoParceiros((v) => v + 1)
    } catch (e) {
      setErro((e as Error).message)
    }
  }
  const ativas = d.vans.filter((v) => v.ativa)
  const opcoesVan = ativas.map((v) => ({ valor: v.id, rotulo: v.nome }))
  // categoria criada aqui mesmo ("Grupo › Nome"; sem grupo, fica sem grupo) entra na lista na hora (D-162)
  const [criadas, setCriadas] = useState<{ valor: string; rotulo: string }[]>([])
  const opcoesCategoria = [...d.categorias.filter((c) => c.ativa && c.uso !== 'van').map((c) => ({ valor: c.id, rotulo: c.nome })), ...criadas]
  async function criarCategoria(texto: string) {
    const { grupo, nome } = separarGrupo(texto)
    if (!nome) return
    try {
      const id = await criarCategoriaGasto(nome, 999, 'mes', grupo)
      setCriadas((x) => [...x, { valor: id, rotulo: grupo ? `${grupo}${SEPARADOR}${nome}` : nome }])
      setF((x) => ({ ...x, categoria: id }))
    } catch (e) {
      setErro((e as Error).message)
    }
  }
  const ehDas = d.categorias.find((c) => c.id === f.categoria)?.codigo === 'das'

  async function salvar() {
    // o DAS é dividido pelo banco (faturamento do mês anterior) e não se parcela
    const envio = montarEnvio(ehDas ? { ...f, divisao: 'todas', parcelas: 1 } : f, mes)
    if ('erro' in envio) { setErro(envio.erro); return }
    setErro(null)
    setSalvando(true)
    try {
      if (referencia) {
        for (const v of ativas) {
          const valor = referencia[v.id]
          if (valor == null || Number.isNaN(valor)) throw new Error(`Diga o faturamento de referência da ${v.nome}`)
          await definirFaturamentoReferencia(mes, v.id, valor)
        }
      }
      const id = await salvarLancamento(envio)
      if (f.tipo === 'receita' && (parceria.parceiro || parceria.nf.trim())) {
        await definirReceitaParceria(id, parceria.parceiro, parceria.nf.trim() || null)
      }
      // vencimento, paga em, forma, fornecedor e NF (U23); sem nada disso, a despesa fica paga na data
      if (f.tipo === 'despesa' && (pg.vencimento || pg.pagoEm || pg.forma || pg.fornecedor || pg.nf.trim())) {
        await definirPagamento(id, {
          vencimento: pg.vencimento || null, pagoEm: pg.pagoEm || (pg.vencimento ? null : f.data), forma: pg.forma,
          fornecedor: pg.fornecedor, nf: pg.nf.trim() || null,
        })
      }
      // a despesa conta no mês do vencimento, ou no do pagamento se for paga antes (o banco aplica a regra;
      // aqui só avisa quando ela não fica no mês da tela). Mês de destino fechado: o banco a deixa neste mês.
      const foiPara = f.tipo === 'despesa' ? mesDaDespesa(f.data, pg.vencimento || null, pg.pagoEm || null) : mes
      aoSalvar(foiPara !== mes ? foiPara : null)
    } catch (e) {
      const msg = (e as Error).message
      if (msg === PEDE_REFERENCIA && !referencia) setReferencia({})
      setErro(msg)
    } finally {
      setSalvando(false)
    }
  }

  const escolherVan = (i: number, v: string | null) => setF({ ...f, vans: f.vans.map((x, k) => (k === i ? v : x)) })

  return (
    <fieldset className="border rounded p-4 flex flex-col gap-3" aria-label="Novo lançamento">
      <ListaBusca rotulo="Tipo" valor={f.tipo} obrigatorio
        opcoes={[{ valor: 'despesa', rotulo: 'Despesa' }, { valor: 'receita', rotulo: 'Receita avulsa' }]}
        onChange={(v) => { if (v) setF({ ...f, tipo: v as typeof f.tipo, parcelas: 1 }) }} />
      <label className="flex flex-col gap-1">
        <span className="font-semibold">Data</span>
        <input type="date" className="campo" value={f.data} onChange={(e) => setF({ ...f, data: e.target.value })} />
      </label>
      {f.tipo === 'receita' && (
        <div className="grid gap-3 sm:grid-cols-2" role="group" aria-label="Parceria">
          <ListaBusca rotulo="Parceiro (opcional)" valor={parceria.parceiro} placeholder="Ex.: Petlove"
            opcoes={(parceiros ?? []).filter((x) => x.ativo).map((x) => ({ valor: x.id, rotulo: x.nome }))}
            onChange={(v) => setParceria({ ...parceria, parceiro: v })} onCriar={(t) => void novoParceiro(t)} />
          <label className="flex flex-col gap-1">
            <span className="font-semibold">NF emitida (opcional)</span>
            <input className="campo" value={parceria.nf} maxLength={60} onChange={(e) => setParceria({ ...parceria, nf: e.target.value })} />
            <span className="text-sm text-suave">Vazia: lance depois em Relatórios › Receitas de parcerias</span>
          </label>
        </div>
      )}
      {f.tipo === 'despesa' && (
        <ListaBusca rotulo="Fornecedor (opcional)" valor={pg.fornecedor}
          opcoes={d.fornecedores.filter((x) => x.ativo).map((x) => ({ valor: x.id, rotulo: x.nome }))}
          onChange={(v) => {
            setPg({ ...pg, fornecedor: v })
            const padrao = d.fornecedores.find((x) => x.id === v)?.categoria_id
            if (padrao && opcoesCategoria.some((c) => c.valor === padrao)) { setF({ ...f, categoria: padrao }); setReferencia(null) }
          }} />
      )}
      <ListaBusca rotulo={f.tipo === 'despesa' ? 'Categoria' : 'Categoria (opcional)'} opcoes={opcoesCategoria} valor={f.categoria}
        onChange={(v) => { setF({ ...f, categoria: v }); setReferencia(null) }} obrigatorio={f.tipo === 'despesa'}
        onCriar={(t) => void criarCategoria(t)} />
      <p className="text-sm text-suave -mt-2">Categoria nova: digite "Grupo › Nome" (ex.: Vans › Pneus) e toque em criar.</p>
      <label className="flex flex-col gap-1">
        <span className="font-semibold">Descrição</span>
        <input className="campo" value={f.descricao} maxLength={300} placeholder="Fornecedor, o que foi"
          onChange={(e) => setF({ ...f, descricao: e.target.value })} />
      </label>
      <CampoDinheiro rotulo="Valor" valor={f.valor} onChange={(v) => setF({ ...f, valor: v })} />

      {ehDas ? (
        <p className="text-sm">O DAS é dividido entre as vans pelo faturamento de cada uma no mês anterior.</p>
      ) : (
        <>
          <ListaBusca rotulo="Divisão" valor={f.divisao} obrigatorio
            opcoes={(Object.keys(ROTULO_DIVISAO) as Divisao[]).map((dv) => ({
              valor: dv, rotulo: dv === 'todas' ? `${ROTULO_DIVISAO.todas} (${ativas.length})` : ROTULO_DIVISAO[dv] }))}
            onChange={(v) => { if (v) setF({ ...f, divisao: v as Divisao }) }} />
          {(f.divisao === 'uma' || f.divisao === 'duas') && (
            <div className="grid gap-3 sm:grid-cols-2">
              <ListaBusca rotulo={f.divisao === 'uma' ? 'Van' : 'Primeira van'} opcoes={opcoesVan} valor={f.vans[0]}
                onChange={(v) => escolherVan(0, v)} obrigatorio />
              {f.divisao === 'duas' && (
                <ListaBusca rotulo="Segunda van" opcoes={opcoesVan} valor={f.vans[1]} onChange={(v) => escolherVan(1, v)} obrigatorio />
              )}
            </div>
          )}
          {f.divisao === 'por_van' && (
            <div className="grid gap-3 sm:grid-cols-3">
              {ativas.map((v) => (
                <CampoDinheiro key={v.id} rotulo={`Valor da ${v.nome}`} valor={f.valoresPorVan[v.id] ?? null}
                  onChange={(x) => setF({ ...f, valoresPorVan: { ...f.valoresPorVan, [v.id]: x } })} />
              ))}
            </div>
          )}
          {f.tipo === 'despesa' && (
            <label className="flex flex-col gap-1 max-w-40">
              <span className="font-semibold">Parcelas</span>
              <input type="number" className="campo" min={1} max={24} value={f.parcelas}
                onChange={(e) => setF({ ...f, parcelas: parseInt(e.target.value, 10) || 0 })} />
            </label>
          )}
        </>
      )}

      {f.tipo === 'despesa' && (
        <div className="grid gap-3 sm:grid-cols-2" role="group" aria-label="Pagamento">
          <label className="flex flex-col gap-1">
            <span className="font-semibold">Vencimento (opcional)</span>
            <input type="date" className="campo" value={pg.vencimento} onChange={(e) => setPg({ ...pg, vencimento: e.target.value })} />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-semibold">Paga em</span>
            <input type="date" className="campo" value={pg.pagoEm} onChange={(e) => setPg({ ...pg, pagoEm: e.target.value })} />
            <span className="text-sm text-suave">{pg.vencimento && !pg.pagoEm ? 'Vazio: fica em Contas a pagar' : 'Vazio: paga na data'}</span>
          </label>
          <ListaBusca rotulo="Forma de pagamento (opcional)" valor={pg.forma} opcoes={FORMAS}
            onChange={(v) => setPg({ ...pg, forma: v as FormaPagamento | null })} />
          <label className="flex flex-col gap-1">
            <span className="font-semibold">Número da NF (opcional)</span>
            <input className="campo" value={pg.nf} maxLength={200} title="Mais de uma NF: separe por vírgula" onChange={(e) => setPg({ ...pg, nf: e.target.value })} />
          </label>
          <p className="text-sm text-suave sm:col-span-2">A conta entra no mês do vencimento; se for paga antes, no mês do pagamento.</p>
        </div>
      )}

      {referencia && (
        <div className="border-2 border-amarelo rounded p-3 flex flex-col gap-2" role="group" aria-label="Faturamento de referência">
          <p className="font-semibold">O mês anterior não tem faturamento no sistema. Digite o faturamento de referência de cada van
            ({rotuloMes(somarMeses(mes, -1))}); ele divide o DAS.</p>
          <div className="grid gap-3 sm:grid-cols-3">
            {ativas.map((v) => (
              <CampoDinheiro key={v.id} rotulo={`Faturamento da ${v.nome}`} valor={referencia[v.id] ?? null}
                onChange={(x) => setReferencia({ ...referencia, [v.id]: x })} />
            ))}
          </div>
        </div>
      )}

      {erro && <p role="alert" className="text-red-700 font-semibold">{erro}</p>}
      <div className="flex gap-2">
        <Botao onClick={salvar} disabled={salvando}>{referencia ? 'Salvar referência e lançar' : 'Salvar'}</Botao>
        <Botao variante="secundario" onClick={aoVoltar}>Voltar</Botao>
      </div>
    </fieldset>
  )
}

function Apagar({ l, aoApagar, aoVoltar }: { l: Lancamento; aoApagar: () => void; aoVoltar: () => void }) {
  const [motivo, setMotivo] = useState('')
  const [seguintes, setSeguintes] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  async function apagar() {
    try {
      await apagarLancamento(l.id, motivo.trim() || 'Apagado pelo administrador', seguintes)
      aoApagar()
    } catch (e) {
      setErro((e as Error).message)
    }
  }
  return (
    <div className="flex flex-col gap-2 p-2 bg-gray-50" role="group" aria-label={`Apagar ${l.descricao ?? 'lançamento'}`}>
      <label className="flex flex-col gap-1">
        <span className="text-sm font-semibold">Motivo (opcional)</span>
        <input className="campo" value={motivo} maxLength={300} onChange={(e) => setMotivo(e.target.value)} />
      </label>
      {l.parcela_total && (
        <label className="flex items-center gap-2 min-h-11">
          <input type="checkbox" checked={seguintes} onChange={(e) => setSeguintes(e.target.checked)} />
          Apagar esta e as seguintes
        </label>
      )}
      {erro && <p role="alert" className="text-red-700 font-semibold">{erro}</p>}
      <div className="flex gap-2">
        <Botao onClick={apagar}>Confirmar</Botao>
        <Botao variante="secundario" onClick={aoVoltar}>Voltar</Botao>
      </div>
    </div>
  )
}

function DespesasDoMes() {
  const [params, setParams] = useSearchParams()
  const mesAtual = inicioMes(hojeSP())
  const pedido = params.get('mes') ?? ''
  const mes = /^\d{4}-\d{2}$/.test(pedido) ? `${pedido}-01` : mesAtual
  const [d, setD] = useState<DespesasDoMes | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [novo, setNovo] = useState(false)
  const [apagando, setApagando] = useState<string | null>(null)
  const [foiPara, setFoiPara] = useState<string | null>(null)

  const carregar = useCallback(async () => {
    try {
      setD(await carregarDespesas(mes))
      setErro(null)
    } catch (e) {
      setErro((e as Error).message)
    }
  }, [mes])
  useEffect(() => { setD(null); setNovo(false); setApagando(null); setFoiPara(null); void carregar() }, [carregar])

  const nomeCategoria = useMemo(() => new Map((d?.categorias ?? []).map((c) => [c.id, c.nome])), [d])
  const vansColunas = useMemo(() => {
    if (!d) return []
    const usadas = new Set([...d.lancamentos.flatMap((l) => l.rateio.map((r) => r.van_id)), ...d.gastosCaixa.map((g) => g.van_id)])
    return d.vans.filter((v) => v.ativa || usadas.has(v.id))
  }, [d])

  const totais = useMemo(() => {
    if (!d) return null
    const despesas = somarPorVan(d.lancamentos.filter((l) => l.tipo === 'despesa').flatMap((l) => l.rateio))
    const caixa = somarPorVan(d.gastosCaixa)
    const receitas = somarPorVan(d.lancamentos.filter((l) => l.tipo === 'receita').flatMap((l) => l.rateio))
    return { despesas, caixa, receitas }
  }, [d])

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-4 justify-between">
        <div>
          <p className="text-sm text-suave">Mês de referência</p>
          <h1 className="font-titulo font-bold text-3xl uppercase">Despesas de {rotuloMes(mes)}</h1>
        </div>
        <label className="flex flex-col gap-1">
          <span className="text-sm font-semibold">Mês</span>
          <input type="month" className="campo" value={mes.slice(0, 7)}
            onChange={(e) => { if (e.target.value) setParams({ mes: e.target.value }) }} />
        </label>
      </div>

      {erro && <p role="alert" className="text-red-700 font-semibold">{erro}</p>}
      {!d && !erro && <p>Carregando…</p>}
      {d && (
        <>
          {d.fechado ? (
            <p className="border-2 border-amarelo rounded p-3 font-semibold">Mês fechado: só leitura. Para alterar algo, reabra o mês no Fechamento.</p>
          ) : novo ? (
            <NovoLancamento mes={mes} d={d} aoVoltar={() => setNovo(false)} aoSalvar={(para) => { setNovo(false); setFoiPara(para); void carregar() }} />
          ) : (
            <div><Botao onClick={() => setNovo(true)}>+ Despesa</Botao></div>
          )}
          {foiPara && (
            <p role="status" className="border-2 border-amarelo rounded p-3 font-semibold">
              Lançada em {rotuloMes(foiPara)}: a conta entra no mês do vencimento (ou no mês do pagamento, se for paga antes).{' '}
              <Link className="underline" to={`?mes=${foiPara.slice(0, 7)}`}>Ver {rotuloMes(foiPara)}</Link>
            </p>
          )}
          <BotaoPlanilha relatorio="Despesas" mes={rotuloMes(mes)} abas={() => abasDespesas(d)} />

          <section aria-label="Lançamentos" className="overflow-x-auto">
            <h2 className="font-titulo font-bold text-xl uppercase">Lançamentos</h2>
            {d.lancamentos.length === 0 ? <p>Nenhum lançamento neste mês.</p> : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left">
                    <th>Data</th><th>Categoria</th><th>Descrição</th><th>Parcela</th><th className="text-right">Valor</th>
                    {vansColunas.map((v) => <th key={v.id} className="text-right">{v.nome}</th>)}
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {d.lancamentos.map((l) => (
                    <Fragment key={l.id}>
                      <tr className="border-t">
                        <td>{diaMes(l.data)}</td>
                        <td>{l.tipo === 'receita' ? 'Receita avulsa' : nomeCategoria.get(l.categoria_id ?? '') ?? '—'}</td>
                        <td>{l.descricao ?? ''}{l.tipo === 'despesa' && !l.pago_em && l.vencimento && (
                          <span className="ml-1 text-sm font-semibold text-red-700">a pagar · vence {diaMes(l.vencimento)}</span>)}</td>
                        <td>{rotuloParcela(l.parcela_numero, l.parcela_total)}</td>
                        <td className="text-right">{l.tipo === 'receita' ? '+ ' : ''}{formatarReais(l.valor)}</td>
                        {vansColunas.map((v) => {
                          const r = l.rateio.find((x) => x.van_id === v.id)
                          return <td key={v.id} className="text-right">{r && r.valor > 0 ? formatarReais(r.valor) : ''}</td>
                        })}
                        <td>
                          {!d.fechado && apagando !== l.id && (
                            <Botao variante="secundario" aria-label={`Apagar ${l.descricao ?? 'lançamento'} ${diaMes(l.data)}`}
                              onClick={() => setApagando(l.id)}>Apagar</Botao>
                          )}
                        </td>
                      </tr>
                      {apagando === l.id && (
                        <tr><td colSpan={6 + vansColunas.length}>
                          <Apagar l={l} aoVoltar={() => setApagando(null)} aoApagar={() => { setApagando(null); void carregar() }} />
                        </td></tr>
                      )}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            )}
          </section>

          <section aria-label="Do caixa das vans" className="overflow-x-auto">
            <h2 className="font-titulo font-bold text-xl uppercase">Do caixa das vans</h2>
            <p className="text-sm text-suave">Gastos lançados pela equipe no caixa; entram sozinhos como despesa da van.{' '}
              <Link className="underline" to="/admin/caixas">Ver Caixas do dia</Link></p>
            {d.gastosCaixa.length === 0 ? <p>Nenhum gasto no caixa neste mês.</p> : (
              <table className="w-full text-sm">
                <thead><tr className="text-left"><th>Data</th><th>Van</th><th>Categoria</th><th>Descrição</th><th className="text-right">Valor</th></tr></thead>
                <tbody>
                  {d.gastosCaixa.map((g) => (
                    <tr key={g.id} className="border-t">
                      <td>{diaMes(g.data)}</td>
                      <td>{d.vans.find((v) => v.id === g.van_id)?.nome ?? ''}</td>
                      <td>{nomeCategoria.get(g.categoria_id ?? '') ?? ''}</td>
                      <td>{g.descricao ?? ''}</td>
                      <td className="text-right">{formatarReais(g.valor)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>

          {totais && (
            <section aria-label="Totais por van" className="overflow-x-auto">
              <h2 className="font-titulo font-bold text-xl uppercase">Totais por van</h2>
              <table className="w-full text-sm">
                <thead><tr className="text-left"><th />{vansColunas.map((v) => <th key={v.id} className="text-right">{v.nome}</th>)}</tr></thead>
                <tbody>
                  {([['Despesas lançadas', totais.despesas], ['Do caixa', totais.caixa]] as const).map(([rotulo, t]) => (
                    <tr key={rotulo} className="border-t"><td>{rotulo}</td>
                      {vansColunas.map((v) => <td key={v.id} className="text-right">{formatarReais(t[v.id] ?? 0)}</td>)}</tr>
                  ))}
                  <tr className="border-t font-bold"><td>Total de despesas</td>
                    {vansColunas.map((v) => (
                      <td key={v.id} className="text-right">{formatarReais(Math.round((totais.despesas[v.id] ?? 0) * 100 + (totais.caixa[v.id] ?? 0) * 100) / 100)}</td>
                    ))}</tr>
                  <tr className="border-t"><td>Receitas avulsas</td>
                    {vansColunas.map((v) => <td key={v.id} className="text-right">{formatarReais(totais.receitas[v.id] ?? 0)}</td>)}</tr>
                </tbody>
              </table>
            </section>
          )}
        </>
      )}
    </div>
  )
}

/**
 * Item 14 (Thábata 16/12): Despesas e Contas a pagar numa tela só, em duas abas, sem juntar as listas.
 * "Do mês" = lançamentos e totais do mês; "A pagar" = contas por vencimento, com o pagar várias de uma vez.
 * A aba fica no endereço (?aba=a-pagar), e /admin/contas-a-pagar leva direto para ela.
 */
export default function Despesas() {
  const [params, setParams] = useSearchParams()
  const aPagar = params.get('aba') === 'a-pagar'
  function trocar(paraAPagar: boolean) {
    const p: Record<string, string> = {}
    const mes = params.get('mes')
    if (mes) p.mes = mes
    if (paraAPagar) p.aba = 'a-pagar'
    setParams(p)
  }
  return (
    <main className="p-4 flex flex-col gap-4 max-w-6xl">
      <div role="tablist" aria-label="Abas das despesas" className="flex gap-2">
        {([['Do mês', false], ['A pagar', true]] as const).map(([rotulo, ehAPagar]) => (
          <button key={rotulo} type="button" role="tab" aria-selected={aPagar === ehAPagar}
            className={`min-h-11 px-4 rounded-xl border-2 font-semibold ${aPagar === ehAPagar ? 'border-escuro bg-amarelo' : 'border-borda bg-white'}`}
            onClick={() => trocar(ehAPagar)}>
            {rotulo}
          </button>
        ))}
      </div>
      {aPagar ? <ContasPagar embutida /> : <DespesasDoMes />}
    </main>
  )
}
