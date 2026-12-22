import { Link } from 'react-router'
import { useCallback, useEffect, useState } from 'react'
import { carregarValores, listarAtendimentosCliente, type AtendimentoCliente } from '../dados/valores'
import { formatarReais } from '../lib/formatos'
import { descreverItens } from '../lib/planejamento'
import { formatarData } from '../lib/precos'
import { hojeISO, mudarMes } from '../lib/prestadores'
import { resumirValores, type ValorItem } from '../lib/valores'
import Botao from './Botao'
import ValoresAtendimento, { EtiquetasValor } from './ValoresAtendimento'

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
const SITUACAO: Record<string, string> = {
  agendado: 'agendado', em_andamento: 'em andamento', finalizado: 'finalizado', cancelado: 'cancelado',
}

/** Ficha do cliente: atendimentos do mês com o valor previsto ou gravado, ajuste e correção. Só o Carlos. */
export default function AtendimentosCliente({ clienteId }: { clienteId: string }) {
  const [mes, setMes] = useState(() => hojeISO().slice(0, 7))
  const [lista, setLista] = useState<AtendimentoCliente[] | null>(null)
  const [valores, setValores] = useState<Map<string, ValorItem[]>>(() => new Map())
  const [aberto, setAberto] = useState<string | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [versao, setVersao] = useState(0)
  const recarregar = useCallback(() => setVersao((v) => v + 1), [])

  useEffect(() => {
    let vivo = true
    ;(async () => {
      // U104 (Tata 22/12): só finalizado e agendado importam; cancelado não aparece
      const l = (await listarAtendimentosCliente(clienteId, mes)).filter((a) => a.situacao !== 'cancelado')
      const v = await carregarValores(l.map((a) => a.id))
      if (!vivo) return
      setLista(l)
      setValores(v ?? new Map())
      setErro(null)
    })().catch((e: Error) => vivo && setErro(e.message))
    return () => {
      vivo = false
    }
  }, [clienteId, mes, versao])

  const [ano, m] = mes.split('-').map(Number)
  const ir = (delta: number) => {
    const n = mudarMes(ano, m, delta)
    setLista(null)
    setAberto(null)
    setMes(`${n.ano}-${String(n.mes).padStart(2, '0')}`)
  }
  const ativos = (lista ?? []).filter((a) => a.situacao !== 'cancelado')
  const total = ativos.reduce((s, a) => s + (resumirValores(valores.get(a.id))?.total ?? 0), 0)
  const tudoGravado = ativos.every((a) => resumirValores(valores.get(a.id))?.gravado ?? true)

  return (
    <section className="bg-white rounded-2xl border border-borda p-4 flex flex-col gap-3 mt-4" aria-labelledby="titulo-atendimentos">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="titulo-atendimentos" className="text-xl font-bold">Atendimentos</h2>
        {/* Thábata 19/12: todos os meses de uma vez, no relatório por cliente */}
        <Link to={`/admin/relatorios?aba=cliente&cliente=${clienteId}`} className="underline min-h-11 flex items-center font-semibold">
          Ver todos, mês a mês
        </Link>
        <div className="flex items-center gap-1">
          <Botao variante="secundario" className="min-w-11 px-0" aria-label="Mês anterior" onClick={() => ir(-1)}>‹</Botao>
          <span className="font-semibold min-w-32 text-center">{MESES[m - 1]} de {ano}</span>
          <Botao variante="secundario" className="min-w-11 px-0" aria-label="Próximo mês" onClick={() => ir(1)}>›</Botao>
        </div>
      </div>
      {erro && <p role="alert" className="rounded-xl bg-aviso p-3 text-erro">{erro}</p>}
      {!lista && !erro && <p className="text-suave">Carregando…</p>}
      {lista && (
        <p className="text-sm">
          {ativos.length} {ativos.length === 1 ? 'atendimento' : 'atendimentos'}
          {ativos.length > 0 && <> · <span className="font-semibold">{tudoGravado ? '' : 'previsto '}{formatarReais(total)}</span></>}
          <span className="text-suave"> · a equipe não vê valores</span>
        </p>
      )}
      {lista && lista.length > 0 && (
        <ul className="list-none m-0 p-0 flex flex-col divide-y divide-borda">
          {lista.map((a) => (
            <li key={a.id} aria-label={`Atendimento de ${formatarData(a.data)}`} className="py-2 flex flex-col gap-1">
              <div className="flex flex-wrap items-center gap-1">
                <span className={`font-semibold ${a.situacao === 'cancelado' ? 'line-through' : ''}`}>{formatarData(a.data)}</span>
                <span className="text-sm text-suave">{a.van?.nome ?? ''} · {SITUACAO[a.situacao]}</span>
                {a.situacao !== 'cancelado' && <EtiquetasValor valores={valores.get(a.id)} />}
                {a.situacao !== 'cancelado' && (
                  <Botao variante="secundario" className="text-sm ml-auto" aria-expanded={aberto === a.id}
                    onClick={() => setAberto(aberto === a.id ? null : a.id)}>
                    {aberto === a.id ? 'Fechar' : 'Valores'}
                  </Botao>
                )}
              </div>
              {a.itens.length > 0 && <p className="text-sm text-suave">{descreverItens(a.itens)}</p>}
              {aberto === a.id && <ValoresAtendimento a={a} valores={valores.get(a.id)} onMudou={recarregar} />}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
