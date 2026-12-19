import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import ListaBusca, { type Opcao } from './ListaBusca'
import Secao from './SecaoRelatorio'
import { useCarregar } from './Carregavel'
import { listarClientes } from '../dados/clientes'
import { carregarValores, listarAtendimentosClientePeriodo } from '../dados/valores'
import { somarMeses } from '../lib/fechamento'
import { formatarReais } from '../lib/formatos'
import { abasCliente, agruparPorMes, type MesCliente } from '../lib/relatorioCliente'
import ObservacoesEquipe from './ObservacoesEquipe'

const dataCurta = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`
const ultimoDia = (mes: string) => {
  const [a, m] = mes.split('-').map(Number)
  return `${mes}-${String(new Date(a, m, 0).getDate()).padStart(2, '0')}`
}

/**
 * Relatório por cliente (Thábata 19/12/2026): escolhe o cliente pelo nome e vê os atendimentos de cada mês, com
 * serviços e valores. Só admin; não é enviado ao cliente. `mes` = 1º dia do mês escolhido na tela (fim do período).
 */
export default function RelatorioCliente({ mes }: { mes: string }) {
  const { dados: clientes, erro: erroClientes } = useCarregar(listarClientes)
  // a ficha do cliente abre direto: /admin/relatorios?aba=cliente&cliente=<id>
  const [params] = useSearchParams()
  const [clienteId, setClienteId] = useState<string | null>(() => params.get('cliente'))
  const [desde, setDesde] = useState(() => somarMeses(mes, -11).slice(0, 7))
  const ate = mes.slice(0, 7)
  const [meses, setMeses] = useState<MesCliente[] | null>(null)
  const [erro, setErro] = useState<string | null>(null)

  const opcoes = useMemo<Opcao[]>(() => (clientes ?? []).map((c) => ({
    valor: c.id,
    rotulo: c.nome,
    detalhe: [c.condominio?.nome, (c.pets ?? []).map((p) => p.nome).join(', ')].filter(Boolean).join(' · ') || undefined,
  })), [clientes])
  const nome = opcoes.find((o) => o.valor === clienteId)?.rotulo ?? ''
  const inicio = desde <= ate ? desde : ate

  useEffect(() => {
    if (!clienteId) return
    let vivo = true
    setMeses(null)
    ;(async () => {
      const lista = await listarAtendimentosClientePeriodo(clienteId, `${inicio}-01`, ultimoDia(ate))
      const valores = await carregarValores(lista.filter((a) => a.situacao !== 'cancelado').map((a) => a.id))
      if (vivo) {
        setMeses(agruparPorMes(lista, valores))
        setErro(null)
      }
    })().catch((e: Error) => vivo && setErro(e.message))
    return () => {
      vivo = false
    }
  }, [clienteId, inicio, ate])

  const total = (meses ?? []).reduce((s, m) => s + m.total, 0)
  const qtd = (meses ?? []).reduce((s, m) => s + m.atendimentos, 0)

  return (
    <Secao titulo="Atendimentos por cliente"
      planilha={clienteId && meses ? { mes: nome, abas: () => abasCliente(nome, meses) } : undefined}>
      <div className="flex flex-wrap items-end gap-4">
        <div className="flex-1 min-w-64">
          <ListaBusca rotulo="Cliente" opcoes={opcoes} valor={clienteId} onChange={setClienteId} placeholder="Digite o nome do cliente ou do pet" />
        </div>
        <label className="flex flex-col gap-1">
          <span className="text-sm font-semibold">Desde</span>
          <input type="month" className="campo" value={desde} max={ate} onChange={(e) => { if (e.target.value) setDesde(e.target.value) }} />
        </label>
        <p className="text-sm text-suave pb-3">até o mês escolhido acima</p>
      </div>
      {erroClientes && <p role="alert" className="text-erro font-semibold">{erroClientes}</p>}
      {erro && <p role="alert" className="text-erro font-semibold">{erro}</p>}
      {!clienteId && <p className="text-suave">Escolha um cliente para ver os atendimentos.</p>}
      {clienteId && !meses && !erro && <p>Carregando…</p>}
      {clienteId && meses && meses.length === 0 && <p className="text-suave">Nenhum atendimento neste período.</p>}
      {clienteId && meses && meses.length > 0 && (
        <>
          <p className="font-semibold">
            {qtd} {qtd === 1 ? 'atendimento' : 'atendimentos'} no período · {formatarReais(total)} ·{' '}
            <Link className="underline font-normal" to={`/admin/clientes/${clienteId}`}>abrir a ficha</Link>
          </p>
          {meses.map((m) => (
            <details key={m.mes} open>
              <summary className="cursor-pointer min-h-11 flex flex-wrap items-center gap-x-2">
                <span className="font-semibold capitalize">{m.rotulo}</span>
                <span className="text-sm text-suave">
                  {m.atendimentos} {m.atendimentos === 1 ? 'atendimento' : 'atendimentos'}
                  {m.finalizados !== m.atendimentos ? ` (${m.finalizados} finalizados)` : ''} · {formatarReais(m.total)}
                </span>
              </summary>
              <div className="overflow-x-auto">
                <table className="w-full text-sm" aria-label={`Atendimentos de ${m.rotulo}`}>
                  <thead>
                    <tr className="text-left border-b border-borda">
                      {['Data', 'Van', 'Situação', 'Serviços', 'Valor'].map((c) => (
                        <th key={c} className={`py-2 pr-3 ${c === 'Valor' ? 'text-right' : ''}`}>{c}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {m.linhas.map((l) => (
                      <tr key={l.id} className={`border-b border-borda ${l.situacao === 'cancelado' ? 'text-suave line-through' : ''}`}>
                        <td className="py-2 pr-3 whitespace-nowrap">{dataCurta(l.data)}</td>
                        <td className="py-2 pr-3 whitespace-nowrap">{l.van}</td>
                        <td className="py-2 pr-3 whitespace-nowrap">{l.situacao}</td>
                        <td className="py-2 pr-3">{l.servicos || '—'}</td>
                        <td className="py-2 pr-3 text-right whitespace-nowrap">
                          {l.valor === null ? '—' : `${l.previsto ? 'previsto ' : ''}${formatarReais(l.valor)}`}
                          {l.semPreco > 0 && <span className="block text-xs text-erro">{l.semPreco} sem preço</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          ))}
        </>
      )}
      {clienteId && <ObservacoesEquipe clienteId={clienteId} desde={`${inicio}-01`} ate={ultimoDia(ate)} titulo="Observações da equipe" />}
      <p className="text-sm text-suave">
        Só para você: tem os valores de cada atendimento e não é enviado ao cliente. Valor gravado na finalização; o que
        ainda não foi finalizado aparece como previsto, pelo preço de hoje. Cancelados aparecem riscados e não somam.
        Toque no mês para fechar ou abrir.
      </p>
    </Secao>
  )
}
