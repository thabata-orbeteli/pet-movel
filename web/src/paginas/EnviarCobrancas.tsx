import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import Botao from '../componentes/Botao'
import BotaoEmail from '../componentes/BotaoEmail'
import { useCarregar } from '../componentes/Carregavel'
import ListaBusca from '../componentes/ListaBusca'
import { listarClientes } from '../dados/clientes'
import { carregarCobranca, marcarEnviada, type DadosCobranca, type FaturaCobranca } from '../dados/cobranca'
import { filaDeEnvio, linkWhatsApp, primeiroNome, textoCobranca } from '../lib/cobranca'
import { linkDaFatura } from '../lib/fatura'
import { nomeEmpresa } from '../lib/empresa'
import { inicioMes, rotuloMes } from '../lib/fechamento'
import { detalheCliente } from '../lib/planejamento'
import { hojeSP } from '../lib/van'
import SeletorMes from '../componentes/SeletorMes'

const telefone = (w: string) => {
  const n = w.replace(/\D/g, '')
  return n.length >= 12 ? `+${n.slice(0, 2)} ${n.slice(2, 4)} ${n.slice(4, -4)}-${n.slice(-4)}` : w
}

/**
 * "Enviar cobranças" (T55; desde a U87, dentro de Cobrança, ?enviar=1): um por vez, texto editável, abre o WhatsApp e marca enviada.
 * Com `?cliente=<id>` (Thábata 19/12, "Cobrar agora" da ficha): só a cobrança desse cliente, mesmo que já
 * tenha sido enviada antes (envio pontual), com link para a lista de todos.
 */
export default function EnviarCobrancas() {
  const [params, setParams] = useSearchParams()
  const mesAtual = inicioMes(hojeSP())
  const pedido = params.get('mes') ?? ''
  // Thábata 19/12: abre sempre no mês vigente (antes abria no mês passado); troca de mês pelo campo "Mês"
  const mes = /^\d{4}-\d{2}$/.test(pedido) ? `${pedido}-01` : mesAtual
  const clienteId = params.get('cliente') || undefined
  const [dados, setDados] = useState<DadosCobranca | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [vistos, setVistos] = useState<string[]>([])   // enviados ou pulados nesta rodada
  const [enviadas, setEnviadas] = useState<string[]>([])
  const [texto, setTexto] = useState('')
  const [ocupado, setOcupado] = useState(false)
  /** cliente escolhido na busca: a cobrança dele passa na frente (Tata 23/12) */
  const [escolhida, setEscolhida] = useState<string | null>(null)
  const clientes = useCarregar(listarClientes)

  const carregar = useCallback(async () => {
    try { setDados(await carregarCobranca(mes, clienteId)); setErro(null) } catch (e) { setErro((e as Error).message) }
  }, [mes, clienteId])
  // outro mês ou outro cliente: recomeça (sem mostrar por engano a cobrança da lista de antes)
  useEffect(() => {
    setDados(null); setVistos([]); setEnviadas([]); setEscolhida(null)
    void carregar()
  }, [carregar])

  // um cliente só: a fatura já enviada também entra (dá para mandar de novo quando quiser)
  const { fila, pendencias, deParceiro } = useMemo(() => {
    const fs = dados?.faturas ?? []
    return filaDeEnvio(clienteId ? fs.map((f) => ({ ...f, enviada: false })) : fs)
  }, [dados, clienteId])
  const nomeCliente = clienteId ? dados?.faturas[0]?.cliente : undefined
  const jaEnviada = (id: string) => !!dados?.faturas.find((f) => f.id === id && f.enviada && !f.reenviar)
  const restantes = fila.filter((f) => !vistos.includes(f.id)) as FaturaCobranca[]
  const atual = restantes.find((f) => f.id === escolhida) ?? restantes[0] ?? null
  const posicao = fila.length - restantes.length + 1
  // a busca acha todos com cobrança no mês: os da fila e, com o motivo ao lado, os que estão fora dela
  const opcoes = useMemo(() => {
    const endereco = new Map((clientes.dados ?? []).map((c) => [c.id, detalheCliente(c)]))
    const pendente = new Set(pendencias.map((p) => p.fatura.id))
    const naFila = new Set(fila.map((f) => f.id))
    return (dados?.faturas ?? [])
      .filter((f) => naFila.has(f.id) || pendente.has(f.id) || (f.enviada && f.emAberto > 0 && !f.parceiro))
      .sort((a, b) => a.cliente.localeCompare(b.cliente, 'pt-BR'))
      .map((f) => ({
        valor: f.id, rotulo: f.cliente,
        detalhe: [endereco.get(f.clienteId), pendente.has(f.id) ? 'com pendência' : !naFila.has(f.id) || enviadas.includes(f.id) ? 'já enviada' : null]
          .filter(Boolean).join(' · ') || undefined,
      }))
  }, [dados, clientes.dados, fila, pendencias, enviadas])

  function escolher(id: string | null) {
    const f = dados?.faturas.find((x) => x.id === id)
    if (!f) return setEscolhida(null)
    if (fila.some((x) => x.id === f.id) && !enviadas.includes(f.id)) {
      setVistos((v) => v.filter((x) => x !== f.id))   // pulada nesta rodada: volta
      setEscolhida(f.id)
    } else {
      // já enviada ou com pendência: abre só a deste cliente, como no "Cobrar agora" da ficha
      setParams({ enviar: '1', mes: mes.slice(0, 7), cliente: f.clienteId })
    }
  }

  const textoPronto = useCallback((f: FaturaCobranca) => textoCobranca({
    nome: primeiroNome(f.pagador?.nome || f.cliente), mes: f.mes, dias: f.dias, ajustes: f.ajustes, saldoAnterior: f.saldoAnterior,
    emAberto: f.emAberto, chavePix: dados?.chavePix ?? '', link: linkDaFatura(f.token, window.location.origin),
  }), [dados])
  useEffect(() => { setTexto(atual ? textoPronto(atual) : '') }, [atual, textoPronto])

  async function enviei() {
    if (!atual) return
    setOcupado(true)
    try {
      await marcarEnviada(atual.id, atual.total, atual.saldoAnterior)
      setErro(null)
      setVistos((v) => [...v, atual.id])
      setEnviadas((v) => [...v, atual.id])
      setEscolhida(null)
    } catch (e) {
      setErro((e as Error).message)
    } finally {
      setOcupado(false)
    }
  }

  const nomeMes = rotuloMes(mes).split(' ')[0]
  return (
    <main className="p-4 flex flex-col gap-4 max-w-2xl w-full mx-auto">
      {clienteId
        ? <Link to={`/admin/clientes/${clienteId}`} className="underline min-h-11 inline-flex items-center">← Voltar para {nomeCliente ?? 'o cliente'}</Link>
        : <Link to={`/admin/cobrar?mes=${mes.slice(0, 7)}`} className="underline min-h-11 inline-flex items-center">← Cobrança · {rotuloMes(mes)}</Link>}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-titulo font-bold text-3xl uppercase">{clienteId ? 'Enviar cobrança' : 'Enviar cobranças'}</h1>
          {dados && atual && !clienteId && <p className="text-suave">{posicao} de {fila.length} · {nomeMes}</p>}
          {dados && clienteId && <p className="text-suave">{nomeCliente ? `${nomeCliente} · ` : ''}{nomeMes}</p>}
        </div>
        <SeletorMes mes={mes} max={mesAtual} onTrocar={(m) => {
          setParams({ enviar: '1', mes: m.slice(0, 7), ...(clienteId ? { cliente: clienteId } : {}) })
        }} />
      </div>
      {erro && <p role="alert" className="text-erro font-bold">{erro}</p>}
      {!dados && !erro && <p>Carregando…</p>}
      {dados && !clienteId && opcoes.length > 0 && (
        <ListaBusca rotulo="Escolher o cliente" semRotulo placeholder="Buscar cliente por nome ou endereço"
          opcoes={opcoes} valor={escolhida} onChange={escolher} />
      )}

      {dados && !atual && (
        <p role="status" className="rounded-xl bg-white border border-borda p-4 font-semibold">
          {clienteId
            ? fila.length === 0 ? `Nenhuma cobrança de ${nomeMes} para enviar a este cliente.` : 'Pronto: cobrança enviada.'
            : fila.length === 0 ? `Nenhuma cobrança de ${nomeMes} para enviar.` : 'Pronto: todas as cobranças desta lista foram vistas.'}
        </p>
      )}

      {atual && atual.pagador && (
        <section aria-label="Cobrança" className="rounded-2xl border border-borda bg-white p-4 flex flex-col gap-3">
          <div>
            <p className="font-bold text-lg">
              {atual.cliente}{atual.reenviar ? ' · reenviar (mudou depois de enviada)' : jaEnviada(atual.id) ? ' · já enviada antes' : ''}
            </p>
            <p className="text-sm text-suave">Para {atual.pagador.nome} · {telefone(atual.pagador.whatsapp)}{atual.pagador.email ? ` · ${atual.pagador.email}` : ''}</p>
          </div>
          <label className="flex flex-col gap-1">
            <span className="text-sm font-semibold">Texto (dá para mudar antes de abrir)</span>
            <textarea className="campo min-h-96 [field-sizing:content] font-texto" value={texto} onChange={(e) => setTexto(e.target.value)} />
          </label>
          <a className="botao-principal text-center" href={linkWhatsApp(atual.pagador.whatsapp, texto)} target="_blank" rel="noopener noreferrer">
            Abrir no WhatsApp
          </a>
          <BotaoEmail key={atual.id} para={atual.pagador.email} assunto={`Cobrança de ${rotuloMes(atual.mes)} · ${nomeEmpresa()}`}
            texto={texto} aoEnviar={enviei} />
          <div className="flex gap-2">
            <Botao className="flex-1" disabled={ocupado} onClick={() => void enviei()}>{clienteId ? 'Enviei' : 'Enviei · próxima'}</Botao>
            {!clienteId && <Botao variante="secundario" onClick={() => { setVistos((v) => [...v, atual.id]); setEscolhida(null) }}>Pular esta</Botao>}
          </div>
        </section>
      )}

      {clienteId && (
        <Link to={`/admin/cobrar?enviar=1&mes=${mes.slice(0, 7)}`} className="underline min-h-11 inline-flex items-center">
          Ver as cobranças de todos os clientes ({nomeMes})
        </Link>
      )}

      {deParceiro.length > 0 && (
        <section aria-label="Clientes de parceiros" className="rounded-xl bg-white border border-borda p-3 flex flex-col gap-1">
          <h2 className="font-bold">Fora da cobrança: o parceiro cobra</h2>
          <ul className="rolagem max-h-48">
            {deParceiro.map((f) => (
              <li key={f.id}>{f.cliente} · cliente {f.parceiro} (vai na lista Clientes {f.parceiro}, em <Link className="underline" to={`/admin/parceiros?mes=${mes.slice(0, 7)}`}>Equipe › Parceiros</Link>)</li>
            ))}
          </ul>
        </section>
      )}
      {pendencias.length > 0 && (
        <section aria-label="Pendências" className="rounded-xl bg-aviso p-3 flex flex-col gap-1">
          <h2 className="font-bold">Pendências</h2>
          <ul className="rolagem max-h-48">
            {pendencias.map((p) => (
              <li key={p.fatura.id}>
                <Link className="underline" to={p.link}>{p.fatura.cliente}</Link>: {p.motivo}
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  )
}
