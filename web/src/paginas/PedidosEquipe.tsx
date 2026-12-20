import { useCallback, useEffect, useState } from 'react'
import Botao from '../componentes/Botao'
import BotaoPlanilha from '../componentes/BotaoPlanilha'
import { carregarPedidosAdmin, resolverPedido, type DadosPedidosAdmin } from '../dados/pedidosEquipe'
import { hojeSP } from '../lib/van'
import {
  ABAS_PEDIDO, COLUNAS_RELATORIO, diaMes, linhasRelatorio, textoVezes, type AbaPedido, type Pedido,
} from '../lib/pedidosEquipe'
import AvisosDoAssunto from '../componentes/AvisosDoAssunto'

const ehPedidoDaEquipe = (tipo: string) => tipo.startsWith('pedido_equipe')

/**
 * U47: o Carlos vê os pedidos abertos da equipe (Reposição e Reparos), agrupados por van, e dá "OK, resolvido"
 * com comentário opcional. Embaixo, o relatório por período com download em Excel.
 */
export default function PedidosEquipe() {
  const [aba, setAba] = useState<AbaPedido>('reposicao')
  const [dados, setDados] = useState<DadosPedidosAdmin | null>(null)
  const [erro, setErro] = useState<string | null>(null)

  const carregar = useCallback(async () => {
    try {
      setDados(await carregarPedidosAdmin())
      setErro(null)
    } catch (e) {
      setErro((e as Error).message)
    }
  }, [])
  useEffect(() => { void carregar() }, [carregar])

  const abertos = (dados?.pedidos ?? []).filter((p) => p.aba === aba)
  const porVan = new Map<string, Pedido[]>()
  for (const p of abertos) porVan.set(p.vanId, [...(porVan.get(p.vanId) ?? []), p])
  const vans = [...porVan.keys()].sort((a, b) => (dados?.vans[a] ?? '').localeCompare(dados?.vans[b] ?? '', 'pt-BR'))

  return (
    <main className="p-4 flex flex-col gap-4 max-w-4xl w-full mx-auto">
      <h1 className="font-titulo font-bold text-2xl uppercase">Pedidos da equipe</h1>
      {/* Tata 19/12: o aviso do pedido não repete aqui (o pedido já está na lista e some do Painel ao resolver);
          reposição e rotina, que não estão na lista, continuam aparecendo */}
      <AvisosDoAssunto assunto="pedidos" ignorar={ehPedidoDaEquipe} />
      <div role="tablist" aria-label="Abas de pedidos" className="flex gap-2">
        {ABAS_PEDIDO.map((a) => {
          const n = (dados?.pedidos ?? []).filter((p) => p.aba === a.valor).length
          return (
            <button key={a.valor} type="button" role="tab" aria-selected={aba === a.valor}
              className={`min-h-11 px-4 rounded-lg font-bold ${aba === a.valor ? 'bg-amarelo' : 'bg-white border border-escuro'}`}
              onClick={() => setAba(a.valor)}>
              {a.rotulo} ({n})
            </button>
          )
        })}
      </div>
      {erro && <p role="alert" className="text-erro font-bold">{erro}</p>}
      {dados && abertos.length === 0 && <p className="text-suave">Nenhum pedido aberto nesta aba.</p>}
      {vans.map((v) => (
        <section key={v} aria-label={dados?.vans[v] ?? 'Van'} className="flex flex-col gap-2">
          <h2 className="font-titulo font-bold text-xl uppercase">{dados?.vans[v]}</h2>
          <ul className="flex flex-col gap-2">
            {porVan.get(v)!.map((p) => <Aberto key={p.id} pedido={p} aoResolver={carregar} />)}
          </ul>
        </section>
      ))}
      <Relatorio />
    </main>
  )
}

function Aberto({ pedido: p, aoResolver }: { pedido: Pedido; aoResolver: () => Promise<void> }) {
  const [comentario, setComentario] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const vezes = textoVezes(p)
  async function resolver() {
    setOcupado(true)
    try {
      await resolverPedido(p.id, comentario)
      await aoResolver()
    } catch (e) {
      setErro((e as Error).message)
    } finally {
      setOcupado(false)
    }
  }
  return (
    <li aria-label={`Pedido ${p.texto}`} className="rounded-xl border border-borda bg-white p-3 flex flex-col gap-2">
      <p className="font-semibold">{p.texto}</p>
      <p className="text-sm text-suave">{p.quemNome} · {diaMes(p.hora)}</p>
      {vezes && <p className="text-sm font-bold">{vezes}</p>}
      <div className="flex flex-wrap gap-2 items-end">
        <label className="flex flex-col gap-1 flex-1 min-w-48">
          <span className="text-sm">Comentário (opcional)</span>
          <input className="rounded-lg border border-borda p-2 min-h-11" maxLength={300} value={comentario}
            onChange={(e) => setComentario(e.target.value)} />
        </label>
        <Botao disabled={ocupado} onClick={() => void resolver()}>OK, resolvido</Botao>
      </div>
      {erro && <p role="alert" className="text-erro font-bold">{erro}</p>}
    </li>
  )
}

function Relatorio() {
  const hoje = hojeSP()
  const [de, setDe] = useState(`${hoje.slice(0, 8)}01`)
  const [ate, setAte] = useState(hoje)
  const [dados, setDados] = useState<DadosPedidosAdmin | null>(null)
  const [erro, setErro] = useState<string | null>(null)

  async function ver() {
    if (!de || !ate || de > ate) { setErro('Escolha um período válido.'); return }
    try {
      setDados(await carregarPedidosAdmin({ de, ate }))
      setErro(null)
    } catch (e) {
      setErro((e as Error).message)
    }
  }

  const linhas = dados ? linhasRelatorio(dados.pedidos, dados.vans) : []
  return (
    <section aria-label="Relatório de pedidos" className="rounded-xl border border-borda bg-white p-4 flex flex-col gap-3">
      <h2 className="font-titulo font-bold text-xl uppercase">Relatório por período</h2>
      <div className="flex flex-wrap gap-2 items-end">
        <label className="flex flex-col gap-1"><span className="text-sm">De</span>
          <input type="date" className="rounded-lg border border-borda p-2 min-h-11" value={de} onChange={(e) => setDe(e.target.value)} /></label>
        <label className="flex flex-col gap-1"><span className="text-sm">Até</span>
          <input type="date" className="rounded-lg border border-borda p-2 min-h-11" value={ate} onChange={(e) => setAte(e.target.value)} /></label>
        <Botao variante="secundario" onClick={() => void ver()}>Ver</Botao>
        {dados && linhas.length > 0 && (
          <BotaoPlanilha relatorio="Pedidos da equipe" mes={`${de} a ${ate}`}
            abas={() => [{ nome: 'Pedidos', colunas: COLUNAS_RELATORIO, linhas }]} />
        )}
      </div>
      {erro && <p role="alert" className="text-erro font-bold">{erro}</p>}
      {dados && linhas.length === 0 && <p className="text-suave">Nenhum pedido no período.</p>}
      {linhas.length > 0 && (
        <div className="overflow-x-auto rolagem">
          <table className="text-sm w-full">
            <thead><tr>{COLUNAS_RELATORIO.map((c) => <th key={c} className="text-left p-1">{c}</th>)}</tr></thead>
            <tbody>
              {linhas.map((l, i) => (
                <tr key={i} className="border-t border-borda">{l.map((c, j) => <td key={j} className="p-1">{c == null ? '' : String(c)}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
