import { useCallback, useEffect, useMemo, useState } from 'react'
import Abas, { Filtros } from '../componentes/Abas'
import { Link, useSearchParams } from 'react-router'
import Botao from '../componentes/Botao'
import SeletorMes from '../componentes/SeletorMes'
import { carregarFechamento, fecharMes, reabrirMes, type DadosFechamento } from '../dados/fechamento'
import {
  abaDaFatura, FILTROS, FILTROS_DA_ABA, filtrar, inicioMes, montarLinhas, numerosDoMes, rotuloMes, somarMeses,
  type AbaCobrar, type Filtro, type LinhaFatura,
} from '../lib/fechamento'
import { formatarReais, normalizar } from '../lib/formatos'
import { hojeSP } from '../lib/van'
import AvisosDoAssunto from '../componentes/AvisosDoAssunto'
import EnviarCobrancas from './EnviarCobrancas'

const COR: Record<string, string> = {
  pronta: 'bg-aviso text-amarelo-escuro',
  enviada: 'bg-neutro-fundo text-suave',
  'paga parcial': 'bg-laranja-fundo text-laranja',
  'paga a conferir': 'bg-laranja-fundo text-laranja',
  paga: 'bg-verde-fundo text-verde',
  'mês em andamento': 'bg-neutro-fundo text-suave',
}
const dataCurta = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`
const quando = (iso: string) => new Date(iso).toLocaleString('pt-BR', {
  day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo',
})

// Tata 20/12: o saldo da conta no fim do mês saiu daqui; fica só no giro (Relatórios › Dinheiro › Giro)

function Cartao({ titulo, valor, detalhe }: { titulo: string; valor: string; detalhe: string }) {
  return (
    <div role="group" aria-label={titulo} className="rounded-xl border border-borda bg-white p-3">
      <p className="text-sm text-suave">{titulo}</p>
      <p className="font-titulo font-bold text-2xl">{valor}</p>
      <p className="text-sm">{detalhe}</p>
    </div>
  )
}

const ABAS: [AbaCobrar, string][] = [['a-cobrar', 'A cobrar'], ['enviadas', 'Enviadas'], ['pagas', 'Pagas']]

/**
 * Cobrança (U87, Tata 22/12; direto no menu e com este nome desde 23/12, antes "Cobrar clientes"): junta as antigas Fechamento e Cobranças. As faturas ficam em três abas e
 * "Enviar cobranças" abre o envio, um por vez, na mesma tela (?enviar=1; com ?cliente=, só o daquele cliente).
 * /admin/fechamento e /admin/cobrancas continuam funcionando e vêm para cá.
 */
export default function CobrarClientes() {
  const [params] = useSearchParams()
  return params.get('enviar') ? <EnviarCobrancas /> : <Faturas />
}

function Faturas() {
  const [params, setParams] = useSearchParams()
  const mesAtual = inicioMes(hojeSP())
  const pedido = params.get('mes') ?? ''
  const mes = /^\d{4}-\d{2}$/.test(pedido) ? `${pedido}-01` : mesAtual   // Thábata 16/12: abre no mês atual
  const [dados, setDados] = useState<DadosFechamento | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const abaPedida = params.get('aba')
  const aba: AbaCobrar = ABAS.find(([a]) => a === abaPedida)?.[0] ?? 'a-cobrar'
  const [filtro, setFiltro] = useState<Filtro>('todas')
  const ir = (novo: { mes?: string; aba?: AbaCobrar }) => {
    setFiltro('todas')
    setParams({ mes: (novo.mes ?? mes).slice(0, 7), aba: novo.aba ?? aba })
  }
  const [ocupado, setOcupado] = useState(false)
  const [reabrindo, setReabrindo] = useState(false)
  const [motivo, setMotivo] = useState('')

  const carregar = useCallback(async () => {
    try {
      setDados(await carregarFechamento(mes, mesAtual))
      setErro(null)
    } catch (e) {
      setErro((e as Error).message)
    }
  }, [mes, mesAtual])
  useEffect(() => { setDados(null); void carregar() }, [carregar])

  const linhas = useMemo(() => dados ? montarLinhas(dados.faturas, dados.atendimentos, dados.emAberto, mes) : [], [dados, mes])
  const n = useMemo(() => numerosDoMes(linhas), [linhas])
  const daAba = (a: AbaCobrar) => linhas.filter((l) => abaDaFatura(l) === a)
  const lista = daAba(aba)
  const mostradas = filtrar(lista, filtro)
  // filtro com 0 some (o selecionado continua, para dar para voltar); sobrando só "Todas", a linha some
  // "Prontas" e "Só deste mês" iguais a "Todas" também somem (Tata 31/12)
  const filtros = FILTROS.filter(([f]) => {
    if (!FILTROS_DA_ABA[aba].includes(f)) return false
    if (f === 'todas' || f === filtro) return true
    const qtd = filtrar(lista, f).length
    return qtd > 0 && !((f === 'prontas' || f === 'so_mes') && qtd === lista.length)
  })
  const [busca, setBusca] = useState('')
  const visiveis = mostradas.filter((l) => normalizar(`${l.cliente} ${l.local} ${l.quemPaga}`).includes(normalizar(busca)))
  const pagas = aba === 'pagas'
  // em aberto: só o que ainda falta de antes; na paga (ou com crédito): o que veio de antes na fatura
  const deAntes = (l: LinhaFatura) => {
    const veio = l.saldoAnterior + l.saldoDeAntes
    return pagas || veio < 0 ? veio : l.devendoDeAntes
  }
  const totalVisivel = visiveis.reduce((t, l) => t + Math.max(pagas ? l.total : l.saldo, 0), 0)
  const r = dados?.resumo
  const mesAnterior = rotuloMes(somarMeses(mes, -1)).split(' ')[0]
  const terminou = dados?.terminou ?? somarMeses(mes, 1) <= hojeSP()
  // só dias que já passaram; o de hoje, mesmo em andamento, ainda está acontecendo (Tata 24/12)
  const passados = useMemo(() => (r?.pendentes ?? []).filter((p) => p.data < hojeSP()), [r])
  const passadosPorDia = useMemo(() => {
    const m = new Map<string, number>()
    for (const p of passados) m.set(p.data, (m.get(p.data) ?? 0) + 1)
    return [...m.entries()].sort(([a], [b]) => a.localeCompare(b))
  }, [passados])
  const motivosNaoFecha: string[] = []
  if (r && r.pendentes.length > 0) {
    motivosNaoFecha.push(r.pendentes.length === 1 ? '1 atendimento ainda não foi finalizado' : `${r.pendentes.length} atendimentos ainda não foram finalizados`)
  }
  if (r && r.sem_preco > 0) motivosNaoFecha.push(r.sem_preco === 1 ? '1 serviço está sem preço' : `${r.sem_preco} serviços estão sem preço`)
  if (r && !terminou) motivosNaoFecha.push(`${rotuloMes(mes).split(' ')[0]} ainda não terminou`)

  async function agir(f: () => Promise<void>) {
    setOcupado(true)
    try {
      await f()
      setErro(null)
      setReabrindo(false)
      setMotivo('')
      await carregar()
    } catch (e) {
      setErro((e as Error).message)
    } finally {
      setOcupado(false)
    }
  }

  return (
    <main className="p-4 flex flex-col gap-4 max-w-6xl">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-titulo font-bold text-3xl uppercase">Cobrança · {rotuloMes(mes)}</h1>
        </div>
        {/* Tata 20/12: "Enviar cobranças" junto do calendário do mês */}
        <div className="flex flex-wrap items-end gap-2">
          <Link to={`/admin/cobrar?enviar=1&mes=${mes.slice(0, 7)}`} className="botao-principal text-escuro!">Enviar cobranças</Link>
          <SeletorMes mes={mes} max={mesAtual} onTrocar={(m) => ir({ mes: m })} />
        </div>
      </div>
      <AvisosDoAssunto assunto="cobranca" />

      {erro && <p role="alert" className="text-erro font-bold">{erro}</p>}
      {dados?.avisoGerar && (
        <p role="status" className="rounded-lg bg-aviso p-3 font-bold">
          Faturas não atualizadas: {dados.avisoGerar}
          {dados.avisoGerarMes && dados.avisoGerarMes !== mes && (
            <> · <Link className="underline" to={`/admin/cobrar?mes=${dados.avisoGerarMes.slice(0, 7)}`}>
              Abrir {rotuloMes(dados.avisoGerarMes)}
            </Link></>
          )}
        </p>
      )}
      {!dados && !erro && <p>Carregando…</p>}

      {dados && r && (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
            <Cartao titulo="A cobrar no mês" valor={formatarReais(n.aCobrar)} detalhe={`${n.comSaldo} ${n.comSaldo === 1 ? 'cliente' : 'clientes'} com saldo`} />
            {/* não se chama "Enviadas" para não divergir da aba, que soma também as pagas em parte e a conferir */}
            <Cartao titulo="Prontas para enviar" valor={String(n.prontasParaEnviar)} detalhe={`${n.enviadas} ${n.enviadas === 1 ? 'enviada' : 'enviadas'} sem pagamento`} />
            <Cartao titulo="Pagas" valor={String(n.pagas)} detalhe={`${formatarReais(n.recebido)} recebidos`} />
            <Cartao titulo={`${mesAnterior[0].toUpperCase()}${mesAnterior.slice(1)} ainda em aberto`} valor={formatarReais(n.anteriorEmAberto)}
              detalhe={`${n.clientesAnterior} ${n.clientesAnterior === 1 ? 'cliente' : 'clientes'}`} />
          </div>

          <Abas rotulo="Abas de Cobrança" atual={aba} onTrocar={(v) => ir({ aba: v })}
            abas={ABAS.map(([v, rotulo]) => [v, `${rotulo} · ${daAba(v).length}`] as const)} />

          {aba === 'a-cobrar' && (passados.length > 0 || r.sem_preco > 0) && (
            <section aria-label="Antes de enviar" className="rounded-xl bg-aviso px-3 py-2 flex flex-col">
              <p className="font-bold">
                Antes de enviar:
                {passados.length > 0 && ` ${passados.length === 1 ? '1 atendimento de dia que já passou ainda não foi finalizado' : `${passados.length} atendimentos de dias que já passaram ainda não foram finalizados`}.`}
                {r.sem_preco > 0 && ` ${r.sem_preco === 1 ? '1 serviço finalizado está' : `${r.sem_preco} serviços finalizados estão`} sem preço.`}
              </p>
              {/* Thábata 16/12: só o que já aconteceu (sem previsão), por dia; a lista fica recolhida */}
              {passadosPorDia.length > 0 && (
                <ul className="flex flex-wrap gap-2">
                  {passadosPorDia.map(([dia, qtd]) => (
                    <li key={dia}>
                      <Link className="underline min-h-11 inline-flex items-center" to={`/admin?dia=${dia}`}>
                        {dataCurta(dia)}: {qtd}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
              {passados.length > 0 && (
                <details>
                  <summary className="min-h-11 flex items-center cursor-pointer font-semibold">Ver lista</summary>
                  <ul className="flex flex-col gap-1">
                    {passados.map((p) => (
                      <li key={p.id}>
                        <Link className="underline min-h-11 inline-flex items-center" to={`/admin?dia=${p.data}`}>
                          {dataCurta(p.data)} · {p.van} · {p.cliente} ({p.situacao === 'agendado' ? 'agendado' : 'em andamento'})
                        </Link>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </section>
          )}

          {filtros.length > 1 && (
            <Filtros rotulo="Filtros" atual={filtro} onTrocar={setFiltro}
              opcoes={filtros.map(([f, rotulo]) => [f, `${rotulo} · ${filtrar(lista, f).length}`] as const)} />
          )}

          {/* Thábata 16/12: a tabela comprida virou cartões, com busca e o total do que está na tela */}
          <div className="flex flex-wrap items-center gap-3">
            <input className="campo flex-1 min-w-48" placeholder="Buscar cliente ou quem paga" value={busca}
              onChange={(e) => setBusca(e.target.value)} aria-label="Buscar fatura" />
            <p className="text-sm text-suave" aria-live="polite">
              {visiveis.length} {visiveis.length === 1 ? 'fatura' : 'faturas'} · {pagas ? 'total' : 'em aberto'} <strong className="text-escuro">{formatarReais(totalVisivel)}</strong>
            </p>
          </div>
          <ul aria-label="Faturas" className="list-none m-0 p-0 grid gap-2 sm:grid-cols-2">
            {visiveis.map((l: LinhaFatura) => (
              <li key={l.id} className={`rounded-xl border bg-white p-3 flex flex-col gap-1 ${l.saldo > 0 ? 'border-l-4 border-l-erro border-borda' : 'border-borda'}`}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <Link className="font-semibold text-escuro" to={`/admin/faturas/${l.id}`}>{l.cliente}</Link>
                    {l.local && <p className="text-sm text-suave">{l.local}</p>}
                  </div>
                  <span className={`font-titulo text-xl font-bold whitespace-nowrap ${l.saldo > 0 ? 'text-erro' : 'text-verde'}`}>{formatarReais(pagas ? l.total : l.saldo)}</span>
                </div>
                <p className="text-sm text-suave">{l.quemPaga} · {l.atendimentos} {l.atendimentos === 1 ? 'atendimento' : 'atendimentos'} · total {formatarReais(l.total)}</p>
                {deAntes(l) !== 0 && (
                  <p className="text-sm">{deAntes(l) < 0 ? 'Desconta crédito' : 'Inclui saldo'} de antes: <strong>{formatarReais(Math.abs(deAntes(l)))}</strong> ({l.periodosDeAntes})</p>
                )}
                <p className="flex flex-wrap gap-1">
                  <span className={`px-2 py-0.5 rounded-full text-sm font-semibold ${COR[l.rotulo] ?? ''}`}>{l.rotulo}</span>
                  {l.reenviar && <span className="px-2 py-0.5 rounded-full text-sm font-semibold bg-aviso">reenviar</span>}
                  {l.semPreco > 0 && <span className="text-sm text-erro">sem preço</span>}
                </p>
              </li>
            ))}
            {visiveis.length === 0 && <li className="p-2 text-suave">{busca ? 'Nenhuma fatura com esse nome.' : aba === 'a-cobrar' ? 'Nada a cobrar neste mês.' : aba === 'enviadas' ? 'Nenhuma cobrança esperando pagamento.' : 'Nenhuma fatura paga neste mês.'}</li>}
          </ul>

          {/* U110: o saldo de um mês anterior, lançado na ficha, é cobrado na fatura do mês em que foi lançado */}
          {aba === 'a-cobrar' && dados.saldosLancados.length > 0 && (
            <section aria-label="Saldos lançados na ficha" className="rounded-xl border border-borda bg-white p-3 flex flex-col gap-1">
              <h2 className="font-bold">Saldos de {rotuloMes(mes)} lançados na ficha do cliente</h2>
              <p className="text-sm text-suave">São cobrados na fatura do mês em que foram lançados. Não somam nos números acima.</p>
              <ul className="flex flex-col divide-y divide-borda">
                {dados.saldosLancados.map((s) => (
                  <li key={s.faturaId}>
                    <Link className="min-h-11 flex flex-wrap items-center justify-between gap-x-3" to={`/admin/faturas/${s.faturaId}`}>
                      <span><strong>{s.cliente}</strong> · <span className="underline">fatura de {rotuloMes(s.mesFatura)}</span>{s.emAberto <= 0 && ' · quitada'}</span>
                      <span className="font-bold">{s.valor < 0 ? `crédito de ${formatarReais(-s.valor)}` : formatarReais(s.valor)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* fechar é o último passo do mês, por isso fica no fim (Tata 31/12) */}
          {aba === 'a-cobrar' && <section aria-label="Situação do mês" className="rounded-xl border border-borda bg-white p-3 flex flex-col gap-2">
            {r.fechado ? (
              <>
                <p className="font-bold">Mês fechado{r.fechado_em ? ` em ${quando(r.fechado_em)}` : ''}. Para alterar algo, reabra.</p>
                {!reabrindo ? (
                  <Botao variante="secundario" onClick={() => setReabrindo(true)}>Reabrir</Botao>
                ) : (
                  <div className="flex flex-col gap-2">
                    <label className="flex flex-col gap-1">
                      <span className="font-semibold">Motivo da reabertura (opcional)</span>
                      <input className="campo" value={motivo} maxLength={300} onChange={(e) => setMotivo(e.target.value)} />
                    </label>
                    <div className="flex gap-2">
                      <Botao disabled={ocupado} onClick={() => void agir(() => reabrirMes(mes, motivo.trim() || 'Reaberto pelo administrador'))}>Reabrir o mês</Botao>
                      <Botao variante="voltar" onClick={() => { setReabrindo(false); setMotivo('') }}>Voltar</Botao>
                    </div>
                  </div>
                )}
              </>
            ) : (
              <>
                {motivosNaoFecha.length > 0 && (
                  <p role="note" aria-label="Por que não fecha">Ainda não dá para fechar: {motivosNaoFecha.join('; ')}.</p>
                )}
                <Botao disabled={ocupado || motivosNaoFecha.length > 0} onClick={() => void agir(() => fecharMes(mes))}>Fechar o mês</Botao>
              </>
            )}
          </section>}
        </>
      )}
    </main>
  )
}
