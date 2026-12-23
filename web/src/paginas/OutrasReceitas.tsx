import { Fragment, useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import Botao from '../componentes/Botao'
import BotaoPlanilha from '../componentes/BotaoPlanilha'
import { useCarregar } from '../componentes/Carregavel'
import { ApagarLancamento, NovoLancamento } from '../componentes/FormLancamento'
import SeletorMes from '../componentes/SeletorMes'
import { carregarDespesas, type DespesasDoMes } from '../dados/despesas'
import { listarParceiros } from '../dados/parcerias'
import { abaReceitas } from '../lib/despesas'
import { inicioMes, rotuloMes } from '../lib/fechamento'
import { formatarReais } from '../lib/formatos'
import { hojeSP } from '../lib/van'

const diaMes = (data: string) => `${data.slice(8, 10)}/${data.slice(5, 7)}`
const TABELA = 'w-full text-sm [&_th]:py-2 [&_th]:pr-3 [&_th]:whitespace-nowrap [&_td]:py-2 [&_td]:pr-3 [&_td]:align-top'

/**
 * Financeiro › Outras receitas (Tata 23/12): o dinheiro que entra sem ser banho de cliente (comissão de parceiro,
 * reembolso, venda). Antes ficava escondido em Despesas, como "Receita avulsa". Os dados são os mesmos
 * (lancamento_financeiro com tipo 'receita'); só a tela mudou.
 */
export default function OutrasReceitas() {
  const [params, setParams] = useSearchParams()
  const pedido = params.get('mes') ?? ''
  const mes = /^\d{4}-\d{2}$/.test(pedido) ? `${pedido}-01` : inicioMes(hojeSP())
  // ?receita=<parceiro> (Equipe › Parceiros › Lançar comissão) abre o formulário já como receita do parceiro
  const receitaDe = params.get('receita')
  const { dados: parceiros, erro: erroParceiros } = useCarregar(listarParceiros)
  const comissaoDe = receitaDe ? (parceiros ?? []).find((x) => x.id === receitaDe) ?? null : null
  const esperando = !!receitaDe && !parceiros && !erroParceiros
  const [d, setD] = useState<DespesasDoMes | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [novo, setNovo] = useState(!!receitaDe)
  const [apagando, setApagando] = useState<string | null>(null)
  const [editando, setEditando] = useState<string | null>(null)

  const carregar = useCallback(async () => {
    try {
      setD(await carregarDespesas(mes))
      setErro(null)
    } catch (e) {
      setErro((e as Error).message)
    }
  }, [mes])
  useEffect(() => {
    setD(null); setNovo((x) => x && !!receitaDe); setApagando(null); setEditando(null); void carregar()
  }, [carregar, receitaDe])

  const receitas = useMemo(() => (d?.lancamentos ?? []).filter((l) => l.tipo === 'receita'), [d])
  const vans = useMemo(() => {
    const usadas = new Set(receitas.flatMap((l) => l.rateio.map((r) => r.van_id)))
    return (d?.vans ?? []).filter((v) => v.ativa || usadas.has(v.id))
  }, [d, receitas])
  const total = receitas.reduce((s, l) => s + Math.round(l.valor * 100), 0) / 100

  function fecharNovo() {
    setNovo(false)
    if (receitaDe) setParams({ mes: mes.slice(0, 7) })
  }

  return (
    <main className="p-4 flex flex-col gap-4 max-w-6xl">
      <div className="flex flex-wrap items-end gap-4 justify-between">
        <h1 className="font-titulo font-bold text-3xl uppercase">Outras receitas de {rotuloMes(mes)}</h1>
        <div className="flex flex-wrap items-end gap-2">
          {d && !d.fechado && !novo && <Botao onClick={() => { setNovo(true); setEditando(null); setApagando(null) }}>+ Nova receita</Botao>}
          <SeletorMes mes={mes} onTrocar={(m) => setParams({ mes: m.slice(0, 7) })} />
        </div>
      </div>
      <p className="text-sm text-suave">
        Dinheiro que entrou sem ser banho de cliente: comissão de parceiro, reembolso, venda. O que o cliente paga fica
        em <Link className="underline" to="/admin/cobrar">Cobrar clientes</Link>.
      </p>

      {erro && <p role="alert" className="text-erro font-semibold">{erro}</p>}
      {!d && !erro && <p>Carregando…</p>}
      {d && (
        <>
          {d.fechado && (
            <p className="border-2 border-amarelo rounded p-3 font-semibold">Mês fechado: só leitura. Para alterar algo, reabra o mês em Cobrar clientes.</p>
          )}
          {!d.fechado && novo && (esperando ? <p>Carregando…</p> : (
            <NovoLancamento key={comissaoDe?.id ?? 'novo'} tipo="receita" mes={mes} d={d} comissaoDe={comissaoDe}
              aoVoltar={fecharNovo} aoSalvar={() => { fecharNovo(); void carregar() }} />
          ))}
          <section aria-label="Receitas do mês" className="overflow-x-auto">
            {receitas.length === 0 ? <p>Nenhuma outra receita neste mês.</p> : (
              <table className={TABELA}>
                <thead>
                  <tr className="text-left border-b border-borda">
                    <th>Data</th><th>Descrição</th><th>NF</th><th className="text-right">Valor</th>
                    {vans.map((v) => <th key={v.id} className="text-right">{v.nome}</th>)}
                    <th className="text-right">
                      <BotaoPlanilha relatorio="Outras receitas" mes={rotuloMes(mes)} abas={() => [abaReceitas({ vans, lancamentos: receitas })]} />
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {receitas.map((l) => (
                    <Fragment key={l.id}>
                      <tr className="border-b border-borda">
                        <td className="whitespace-nowrap">{diaMes(l.data)}</td>
                        <td>{l.descricao ?? '—'}</td>
                        <td>{l.nf ?? ''}</td>
                        <td className="text-right whitespace-nowrap">{formatarReais(l.valor)}</td>
                        {vans.map((v) => {
                          const r = l.rateio.find((x) => x.van_id === v.id)
                          return <td key={v.id} className="text-right whitespace-nowrap">{r && r.valor > 0 ? formatarReais(r.valor) : ''}</td>
                        })}
                        <td className="text-right">
                          {!d.fechado && apagando !== l.id && editando !== l.id && (
                            <div className="flex gap-2 justify-end">
                              <Botao variante="discreto" aria-label={`Editar ${l.descricao ?? 'receita'} ${diaMes(l.data)}`}
                                onClick={() => { setEditando(l.id); setApagando(null); setNovo(false) }}>Editar</Botao>
                              <Botao variante="discreto" aria-label={`Apagar ${l.descricao ?? 'receita'} ${diaMes(l.data)}`}
                                onClick={() => { setApagando(l.id); setEditando(null) }}>Apagar</Botao>
                            </div>
                          )}
                        </td>
                      </tr>
                      {(apagando === l.id || editando === l.id) && (
                        <tr><td colSpan={5 + vans.length}>
                          {apagando === l.id
                            ? <ApagarLancamento l={l} aoVoltar={() => setApagando(null)} aoApagar={() => { setApagando(null); void carregar() }} />
                            : <NovoLancamento tipo="receita" mes={mes} d={d} editando={l} aoVoltar={() => setEditando(null)}
                                aoSalvar={() => { setEditando(null); void carregar() }} />}
                        </td></tr>
                      )}
                    </Fragment>
                  ))}
                  <tr className="font-bold">
                    <th scope="row" colSpan={3} className="text-left">Total do mês</th>
                    <td className="text-right whitespace-nowrap">{formatarReais(total)}</td>
                    <td colSpan={vans.length + 1} />
                  </tr>
                </tbody>
              </table>
            )}
          </section>
          <p className="text-sm text-suave">
            Entra no resultado da van escolhida, em <Link className="underline" to={`/admin/relatorios?mes=${mes.slice(0, 7)}&aba=resultados`}>Relatórios › Resultados</Link>.
          </p>
        </>
      )}
    </main>
  )
}
