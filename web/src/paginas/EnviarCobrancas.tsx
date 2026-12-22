import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import Botao from '../componentes/Botao'
import BotaoEmail from '../componentes/BotaoEmail'
import { carregarCobranca, marcarEnviada, type DadosCobranca, type FaturaCobranca } from '../dados/cobranca'
import { filaDeEnvio, linkWhatsApp, primeiroNome, textoCobranca } from '../lib/cobranca'
import { linkDaFatura } from '../lib/fatura'
import { nomeEmpresa } from '../lib/empresa'
import { inicioMes, rotuloMes } from '../lib/fechamento'
import { hojeSP } from '../lib/van'
import AvisosDoAssunto from '../componentes/AvisosDoAssunto'

const telefone = (w: string) => {
  const n = w.replace(/\D/g, '')
  return n.length >= 12 ? `+${n.slice(0, 2)} ${n.slice(2, 4)} ${n.slice(4, -4)}-${n.slice(-4)}` : w
}

/**
 * "Enviar cobranças" (T55): um por vez, texto editável, abre o WhatsApp e marca enviada.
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
  const [texto, setTexto] = useState('')
  const [ocupado, setOcupado] = useState(false)

  const carregar = useCallback(async () => {
    try { setDados(await carregarCobranca(mes, clienteId)); setErro(null) } catch (e) { setErro((e as Error).message) }
  }, [mes, clienteId])
  useEffect(() => { void carregar() }, [carregar])

  // um cliente só: a fatura já enviada também entra (dá para mandar de novo quando quiser)
  const { fila, pendencias, deParceiro } = useMemo(() => {
    const fs = dados?.faturas ?? []
    return filaDeEnvio(clienteId ? fs.map((f) => ({ ...f, enviada: false })) : fs)
  }, [dados, clienteId])
  const nomeCliente = clienteId ? dados?.faturas[0]?.cliente : undefined
  const jaEnviada = (id: string) => !!dados?.faturas.find((f) => f.id === id && f.enviada && !f.reenviar)
  const restantes = fila.filter((f) => !vistos.includes(f.id)) as FaturaCobranca[]
  const atual = restantes[0] ?? null
  const posicao = fila.length - restantes.length + 1

  const textoPronto = useCallback((f: FaturaCobranca) => textoCobranca({
    nome: f.tratamento?.trim() || primeiroNome(f.pagador?.nome ?? ''), mes: f.mes, dias: f.dias, ajustes: f.ajustes, saldoAnterior: f.saldoAnterior,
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
        : <Link to={`/admin/fechamento?mes=${mes.slice(0, 7)}`} className="underline min-h-11 inline-flex items-center">← Fechamento de {rotuloMes(mes)}</Link>}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-titulo font-bold text-3xl uppercase">{clienteId ? 'Enviar cobrança' : 'Cobranças'}</h1>
          {dados && atual && !clienteId && <p className="text-suave">{posicao} de {fila.length} · {nomeMes}</p>}
          {dados && clienteId && <p className="text-suave">{nomeCliente ? `${nomeCliente} · ` : ''}{nomeMes}</p>}
        </div>
        <label className="flex flex-col gap-1">
          <span className="text-sm font-semibold">Mês</span>
          <input type="month" className="campo" value={mes.slice(0, 7)} max={mesAtual.slice(0, 7)}
            onChange={(e) => {
              if (!e.target.value) return
              setVistos([])
              setParams(clienteId ? { mes: e.target.value, cliente: clienteId } : { mes: e.target.value })
            }} />
        </label>
      </div>
      {!clienteId && <AvisosDoAssunto assunto="envio" />}
      {erro && <p role="alert" className="text-erro font-bold">{erro}</p>}
      {!dados && !erro && <p>Carregando…</p>}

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
            {!clienteId && <Botao variante="secundario" onClick={() => setVistos((v) => [...v, atual.id])}>Pular esta</Botao>}
          </div>
        </section>
      )}

      {clienteId && (
        <Link to={`/admin/cobrancas?mes=${mes.slice(0, 7)}`} className="underline min-h-11 inline-flex items-center">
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
