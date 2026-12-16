import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import Botao from '../componentes/Botao'
import BotaoEmail from '../componentes/BotaoEmail'
import { carregarCobranca, marcarEnviada, type DadosCobranca, type FaturaCobranca } from '../dados/cobranca'
import { filaDeEnvio, linkWhatsApp, primeiroNome, textoCobranca } from '../lib/cobranca'
import { linkDaFatura } from '../lib/fatura'
import { nomeEmpresa } from '../lib/empresa'
import { inicioMes, rotuloMes, somarMeses } from '../lib/fechamento'
import { hojeSP } from '../lib/van'

const telefone = (w: string) => {
  const n = w.replace(/\D/g, '')
  return n.length >= 12 ? `+${n.slice(0, 2)} ${n.slice(2, 4)} ${n.slice(4, -4)}-${n.slice(-4)}` : w
}

/** "Enviar cobranças" (T55): um por vez, texto editável, abre o WhatsApp e marca enviada. */
export default function EnviarCobrancas() {
  const [params] = useSearchParams()
  const pedido = params.get('mes') ?? ''
  const mes = /^\d{4}-\d{2}$/.test(pedido) ? `${pedido}-01` : somarMeses(inicioMes(hojeSP()), -1)
  const [dados, setDados] = useState<DadosCobranca | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [vistos, setVistos] = useState<string[]>([])   // enviados ou pulados nesta rodada
  const [texto, setTexto] = useState('')
  const [ocupado, setOcupado] = useState(false)

  const carregar = useCallback(async () => {
    try { setDados(await carregarCobranca(mes)); setErro(null) } catch (e) { setErro((e as Error).message) }
  }, [mes])
  useEffect(() => { void carregar() }, [carregar])

  const { fila, pendencias } = useMemo(() => filaDeEnvio(dados?.faturas ?? []), [dados])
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
      <Link to={`/admin/fechamento?mes=${mes.slice(0, 7)}`} className="underline min-h-11 inline-flex items-center">← Fechamento de {rotuloMes(mes)}</Link>
      <div>
        <h1 className="font-titulo font-bold text-3xl uppercase">Enviar cobranças</h1>
        {dados && atual && <p className="text-suave">{posicao} de {fila.length} · {nomeMes}</p>}
      </div>
      {erro && <p role="alert" className="text-erro font-bold">{erro}</p>}
      {!dados && !erro && <p>Carregando…</p>}

      {dados && !atual && (
        <p role="status" className="rounded-xl bg-white border border-borda p-4 font-semibold">
          {fila.length === 0 ? `Nenhuma cobrança de ${nomeMes} para enviar.` : 'Pronto: todas as cobranças desta lista foram vistas.'}
        </p>
      )}

      {atual && atual.pagador && (
        <section aria-label="Cobrança" className="rounded-2xl border border-borda bg-white p-4 flex flex-col gap-3">
          <div>
            <p className="font-bold text-lg">{atual.cliente}{atual.reenviar ? ' · reenviar (mudou depois de enviada)' : ''}</p>
            <p className="text-sm text-suave">Para {atual.pagador.nome} · {telefone(atual.pagador.whatsapp)}{atual.pagador.email ? ` · ${atual.pagador.email}` : ''}</p>
          </div>
          <label className="flex flex-col gap-1">
            <span className="text-sm font-semibold">Texto (dá para mudar antes de abrir)</span>
            <textarea className="campo min-h-72 font-texto" value={texto} onChange={(e) => setTexto(e.target.value)} />
          </label>
          <a className="botao-principal text-center" href={linkWhatsApp(atual.pagador.whatsapp, texto)} target="_blank" rel="noopener noreferrer">
            Abrir no WhatsApp
          </a>
          <BotaoEmail key={atual.id} para={atual.pagador.email} assunto={`Cobrança de ${rotuloMes(atual.mes)} · ${nomeEmpresa()}`}
            texto={texto} aoEnviar={enviei} />
          <div className="flex gap-2">
            <Botao className="flex-1" disabled={ocupado} onClick={() => void enviei()}>Enviei · próxima</Botao>
            <Botao variante="secundario" onClick={() => setVistos((v) => [...v, atual.id])}>Pular esta</Botao>
          </div>
        </section>
      )}

      {pendencias.length > 0 && (
        <section aria-label="Pendências" className="rounded-xl bg-aviso p-3 flex flex-col gap-1">
          <h2 className="font-bold">Pendências</h2>
          <ul>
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
