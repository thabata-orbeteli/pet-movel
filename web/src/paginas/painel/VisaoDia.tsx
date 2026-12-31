import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { useCarregar } from '../../componentes/Carregavel'
import TrabalhaFeriado from '../../componentes/TrabalhaFeriado'
import { carregarPainelDia, type EstadoCaixa, type PainelDia } from '../../dados/painelVisoes'
import { definirTrabalhaFeriado } from '../../dados/cadastros'
import { assinarDia } from '../../dados/planejamento'
import { montarAoVivo, type EstadoParada, type Selo } from '../../lib/aoVivo'
import { formatarReais } from '../../lib/formatos'
import { DIAS_SEMANA, contasParaPagarHoje, dataCurta, resumoDoDia, textoDiaPassado, ticketPorPet, type GrupoContas } from '../../lib/painel'
import { TELA_DO_ASSUNTO, acaoAviso, assuntoAviso, type AssuntoAviso } from '../../lib/sino'
import { useAtualizar } from '../../lib/useAtualizar'
import { Cartao, Estado, Fonte, Ir, Linha } from './partes'

const COR_PARADA: Record<EstadoParada, string> = {
  entregue: 'bg-verde-fundo text-verde border-transparent',
  agora: 'bg-amarelo text-escuro border-transparent font-bold grow-[1.8]',
  falta: 'bg-white text-suave border-borda',
}
const NOME_ESTADO: Record<EstadoParada, string> = { entregue: 'entregue', agora: 'agora', falta: 'falta' }
const COR_SELO: Record<Selo['cor'], string> = {
  verde: 'bg-verde-fundo text-verde', laranja: 'bg-laranja-fundo text-laranja', neutro: 'bg-neutro-fundo text-suave',
}

const CAIXA: Record<EstadoCaixa | 'nao_aberto', { texto: string; cor: string }> = {
  nao_aberto: { texto: 'caixa não aberto', cor: 'text-suave' },
  aberto: { texto: 'caixa aberto', cor: 'text-escuro' },
  fechado: { texto: 'caixa fechado', cor: 'text-verde' },
}

function Barra({ valor, meta, cor }: { valor: number; meta: number; cor: string }) {
  return (
    <span aria-hidden="true" className="block h-1.5 rounded-full bg-neutro-fundo overflow-hidden">
      <span className={`block h-full rounded-full ${cor}`} style={{ width: `${meta > 0 ? Math.min(100, Math.round((valor / meta) * 100)) : 0}%` }} />
    </span>
  )
}

type Marca = { sinal: string; cor: string; barra: string }

/**
 * O dinheiro do dia dentro do "Ao vivo" (Tata 23/12; antes o quadro "Resumo do dia"): faturado e caixa na linha de cada van,
 * total no pé. Durante o dia só mostra o andamento; vermelho só depois que todas as vans fecharam o caixa.
 */
function resumir(d: PainelDia, hoje: string, financeiro: boolean) {
  const ativos = d.dia!.atendimentos.filter((a) => a.situacao !== 'cancelado')
  const r = resumoDoDia(d.meta, hoje, d.dia!.vans.filter((v) => ativos.some((a) => a.van_id === v.id)), new Set(Object.entries(d.caixas ?? {}).filter(([, e]) => e === 'fechado').map(([van]) => van)))
  const pets = ativos.filter((a) => a.situacao === 'finalizado')
    .reduce((s, a) => s + new Set(a.itens.filter((i) => i.feito !== false).map((i) => i.pet.id)).size, 0)
  const marca = (faturado: number, meta: number | null): Marca => (meta != null && faturado >= meta ? { sinal: '✓ ', cor: 'text-verde', barra: 'bg-verde' }
    : meta != null && r.terminou ? { sinal: '✗ ', cor: 'text-erro', barra: 'bg-erro' } : { sinal: '', cor: '', barra: 'bg-amarelo' })
  return { r, ticket: ticketPorPet(r.faturado, pets), marca, dinheiro: financeiro && !!d.meta, caixas: !!d.caixas }
}

function TotalDoDia({ d, resumo: { r, ticket, marca } }: { d: PainelDia; resumo: ReturnType<typeof resumir> }) {
  const m = marca(r.faturado, r.meta)
  return (
    <div role="group" aria-label="Total do dia" className="border-t border-borda pt-3 flex flex-wrap items-center gap-x-6 gap-y-2">
      <p className="flex flex-wrap items-baseline gap-x-2">
        <span className="font-titulo font-bold text-2xl leading-tight">{formatarReais(r.faturado)}</span>
        <span className="text-sm text-suave">{r.meta == null ? 'faturado hoje, dia sem meta' : `de ${formatarReais(r.meta)}`}</span>
        {r.meta != null && <span className={`text-sm font-semibold ${m.cor}`}>{r.faturado >= r.meta ? '✓ Atingiu a meta' : r.terminou ? '✗ Não atingiu a meta' : `Faltam ${formatarReais(r.meta - r.faturado)}`}</span>}
      </p>
      {r.meta != null && <span className="flex-1 min-w-32"><Barra valor={r.faturado} meta={r.meta} cor={m.barra} /></span>}
      <p className="text-sm">Por pet · <strong>{ticket == null ? '—' : formatarReais(ticket)}</strong>
        {d.ticketMes != null && <span className="text-suave"> (média do mês {formatarReais(d.ticketMes)})</span>}</p>
    </div>
  )
}

function AoVivo({ d, hoje, financeiro }: { d: PainelDia; hoje: string; financeiro: boolean }) {
  // `d` muda a cada recarga: a hora de agora anda junto
  const vans = useMemo(() => (d.dia ? montarAoVivo({
    data: hoje, vans: d.dia.vans, atendimentos: d.dia.atendimentos, servicos: d.operacao?.servicos ?? [],
    almocos: d.operacao?.almocos, deslocamento: d.operacao?.deslocamento, agora: Date.now(),
  }) : []), [d, hoje])
  if (!d.dia) return null
  const resumo = resumir(d, hoje, financeiro)
  const feitos = vans.reduce((s, v) => s + v.entregues, 0)
  const total = vans.reduce((s, v) => s + v.total, 0)
  return (
    <Cartao titulo="Ao vivo" colunas={8}
      canto={<>{total > 0 && `${feitos} de ${total} pets atendidos · `}<Ir para="/admin">Abrir a agenda</Ir></>}>
      {vans.length === 0 && <p className="text-suave">Nenhum atendimento hoje.</p>}
      <div className="divide-y divide-borda">
        {vans.map((v) => {
          const x = resumo.r.vans.find((y) => y.vanId === v.vanId)
          const m = x && resumo.marca(x.faturado, x.meta)
          const caixa = CAIXA[(v.vanId && d.caixas?.[v.vanId]) || 'nao_aberto']
          return (
          <section key={v.vanId} aria-label={v.nome} className="py-3 first:pt-0 flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-bold sm:-order-2">{v.nome} · {v.entregues} de {v.total} {v.total === 1 ? 'pet entregue' : 'pets entregues'}</h3>
              <span className={`rounded-full px-3 py-0.5 text-sm font-bold ${COR_SELO[v.selo.cor]}`}>{v.selo.texto}</span>
              {x && m && (resumo.dinheiro || resumo.caixas) && (
                <p className="text-sm w-full sm:w-auto sm:ml-auto sm:-order-1">
                  {resumo.dinheiro && <strong className={m.cor}>{m.sinal}{formatarReais(x.faturado)}</strong>}
                  {resumo.dinheiro && resumo.caixas && ' · '}
                  {resumo.caixas && <Link to="/admin/caixas" className={`underline inline-flex items-center min-h-11 lg:min-h-0 ${caixa.cor}`}>{caixa.texto}</Link>}
                </p>
              )}
            </div>
            <ol className="flex flex-wrap gap-1">
              {v.paradas.map((p) => (
                <li key={p.chave} title={p.servicos}
                  className={`flex-1 min-w-36 max-w-60 rounded-lg border px-1.5 py-1 text-sm leading-tight ${COR_PARADA[p.estado]}`}>
                  <span className="block break-words">{p.cliente}{p.estado === 'entregue' && <span aria-hidden="true"> ✓</span>}</span>
                  <span className="block text-xs font-normal whitespace-nowrap"><span className="sr-only">{NOME_ESTADO[p.estado]} </span>{[p.detalhe, p.pets > 1 && `${p.pets} pets`, p.estado === 'agora' && p.tosa && 'tosa'].filter(Boolean).join(' · ')}</span>
                </li>
              ))}
            </ol>
          </section>
          )
        })}
      </div>
      {vans.length > 0 && resumo.dinheiro && <TotalDoDia d={d} resumo={resumo} />}
      <Fonte>Cada quadradinho é um cliente. Verde = entregue, amarelo = o de agora, branco = falta, com a hora provável. O atraso compara com a ordem do dia: tempo de cada serviço (Configurações › Empresa) mais o deslocamento, sem contar o almoço do ponto.{resumo.dinheiro && ' Dinheiro: só o que já foi finalizado, contra a meta do mês ÷ dias de trabalho, dividida pelas vans de hoje.'}</Fonte>
    </Cartao>
  )
}

const DE_DINHEIRO = new Set<AssuntoAviso>(['contas', 'cartao', 'cobranca', 'pagamento'])

const COR_GRUPO: Record<GrupoContas['tipo'], string> = { vencida: 'text-erro', hoje: 'text-escuro', antecipar: 'text-laranja' }
const MAX_CONTAS = 6

/** Tata 23/12: o que pagar hoje, já com o que vence nos dias parados que vêm logo depois. */
function ContasDeHoje({ grupos }: { grupos: GrupoContas[] }) {
  const todas = grupos.flatMap((g) => g.contas)
  const mostrar = new Set(todas.slice(0, MAX_CONTAS).map((c) => c.id))
  const resto = todas.length - mostrar.size
  return (
    <section aria-label="Contas para pagar hoje" className="rounded-xl bg-creme border border-borda p-3 flex flex-col gap-2">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-texto font-semibold">Contas para pagar hoje</h3>
          <p className="font-titulo font-bold text-2xl leading-tight">{formatarReais(todas.reduce((s, c) => s + c.valor, 0))}</p>
        </div>
        <Link to={`/admin/despesas?aba=a-pagar&marcar=${todas.map((c) => c.id).join(',')}`} className="botao-principal">Pagar</Link>
      </div>
      {grupos.filter((g) => g.contas.some((c) => mostrar.has(c.id))).map((g) => (
        <div key={g.chave}>
          <h4 className={`text-sm font-semibold ${COR_GRUPO[g.tipo]}`}>{g.titulo}</h4>
          <ul aria-label={g.titulo}>
            {g.contas.filter((c) => mostrar.has(c.id)).map((c) => (
              <li key={c.id} className="flex justify-between gap-3 text-sm py-0.5">
                <span className="min-w-0 break-words">{c.descricao ?? 'Conta'}{g.tipo === 'vencida' && <span className="text-suave"> · {dataCurta(c.vencimento)}</span>}</span>
                <span className="whitespace-nowrap">{formatarReais(c.valor)}</span>
              </li>
            ))}
          </ul>
        </div>
      ))}
      {resto > 0 && <p className="text-sm text-suave">e mais {resto} {resto === 1 ? 'conta' : 'contas'}</p>}
    </section>
  )
}

/** Só o que pede ação, uma linha por assunto, com o link para resolver. */
function ParaFazer({ d, hoje, financeiro, onMudou }: { d: PainelDia; hoje: string; financeiro: boolean; onMudou: () => void }) {
  const [gravando, setGravando] = useState(false)
  const [falha, setFalha] = useState<string | null>(null)
  async function responder(data: string, trabalha: boolean) {
    setGravando(true)
    setFalha(null)
    try {
      await definirTrabalhaFeriado(data, trabalha)
      onMudou()
    } catch (e) {
      setFalha((e as Error).message)
    } finally {
      setGravando(false)
    }
  }
  const { pendencias: p, extra } = d
  const dia = (iso: string) => `${DIAS_SEMANA[((new Date(`${iso}T12:00:00Z`).getUTCDay() + 6) % 7) + 1]}, ${dataCurta(iso)}`
  const primeiros = (l: string[]) => l.slice(0, 2).join(' · ') + (l.length > 2 ? ' …' : '')
  const linhas: ReactNode[] = []

  const pediu = p?.avisar_hoje ?? []
  if (pediu.length) {
    linhas.push(<Linha key="van" urgente n={pediu.length} titulo="A van pediu hoje" para="/admin" acao="Ver"
      detalhe={primeiros(pediu.map((a) => `${a.van}, ${a.cliente}: ${a.motivo ?? 'pediu para avisar'}`))} />)
  }
  for (const f of d.feriados ?? []) {
    linhas.push(
      <li key={`feriado-${f.data}`} className="py-2 border-b border-borda last:border-b-0 flex flex-wrap items-center justify-between gap-2">
        <span className="min-w-0">
          <span className="block">{dia(f.data)} · {f.nome}</span>
          <span className="block text-sm text-suave">feriado · {f.clientes === 0 ? 'nenhum cliente marcado' : f.clientes === 1 ? '1 cliente marcado' : `${f.clientes} clientes marcados`}</span>
        </span>
        <TrabalhaFeriado rotulo={`${f.nome}, ${dataCurta(f.data)}`} trabalha={null} desabilitado={gravando} onTrocar={(t) => void responder(f.data, t)} />
      </li>,
    )
  }
  const contas = contasParaPagarHoje(d.contas ?? [], hoje, d.antecipar ?? [], d.feriadosBanco ?? [])
  for (const x of p?.dias_passados ?? []) {
    linhas.push(<Linha key={`passado-${x.data}`} urgente n={x.sem_finalizar + x.sem_preco} titulo={`Dia que passou: ${dia(x.data)}`} detalhe={textoDiaPassado(x)}
      para={`/admin?dia=${x.data}`} acao={x.sem_finalizar > 0 ? 'Finalizar' : 'Pôr preço'} />)
  }
  const avisos = d.avisos ?? []
  const daAgenda = avisos.filter((a) => assuntoAviso(a.tipo) === 'agenda')
  if (daAgenda.length) {
    linhas.push(<Linha key="agenda" n={daAgenda.length} titulo={daAgenda.length === 1 ? 'Aviso da agenda' : 'Avisos da agenda'}
      detalhe={primeiros(daAgenda.map((a) => a.texto))} para="/admin" acao="Ver" />)
  }
  if (extra?.pedidos.length) {
    linhas.push(<Linha key="pedidos" n={extra.pedidos.length} titulo={extra.pedidos.length === 1 ? 'Pedido da equipe' : 'Pedidos da equipe'}
      detalhe={primeiros(extra.pedidos)} para="/admin/pedidos" acao="Ver" />)
  }
  // mesmo número do botão Pendências da Agenda (pedidos + mensais na vez)
  if (d.dia?.pendencias.pedidos) {
    linhas.push(<Linha key="pendencias" n={d.dia.pendencias.pedidos} titulo="Pendências" para="/admin/encaixar" acao="Encaixar" />)
  }
  if (d.dia?.pendencias.mensais) {
    linhas.push(<Linha key="mensais" n={d.dia.pendencias.mensais} titulo="Mensais sem dia fixo" detalhe="sem banho marcado neste mês" para="/admin/encaixar" acao="Encaixar" />)
  }
  for (const x of p?.dias_sem_trabalho ?? []) {
    linhas.push(<Linha key={`folga-${x.data}`} n={x.atendimentos} titulo={`${dia(x.data)} · ${x.motivo}`}
      detalhe={x.atendimentos === 1 ? 'atendimento marcado em dia sem trabalho' : 'atendimentos marcados em dia sem trabalho'}
      para={`/admin?dia=${x.data}`} acao="Mudar de dia" />)
  }
  if (extra?.caixas.length) {
    linhas.push(<Linha key="caixas" n={extra.caixas.length} titulo={extra.caixas.length === 1 ? 'Caixa para conferir' : 'Caixas para conferir'}
      detalhe={primeiros(extra.caixas.map((c) => `${c.van}, ${dataCurta(c.data)}`))} para="/admin/caixas" acao="Conferir" />)
  }
  if (financeiro && extra?.cobrancas) {
    linhas.push(<Linha key="cobrancas" n={extra.cobrancas} titulo={extra.cobrancas === 1 ? 'Cobrança para enviar' : 'Cobranças para enviar'}
      detalhe="do mês passado" para="/admin/cobrar?enviar=1" acao="Enviar" />)
  }
  // os outros avisos do sino, por assunto; contas, pedidos e caixas já têm a linha própria
  for (const k of Object.keys(TELA_DO_ASSUNTO) as Exclude<AssuntoAviso, 'agenda'>[]) {
    if (k === 'contas' || (k === 'pedidos' && extra?.pedidos.length) || (k === 'caixa' && extra?.caixas.length) || (!financeiro && DE_DINHEIRO.has(k))) continue
    const l = avisos.filter((a) => assuntoAviso(a.tipo) === k)
    if (!l.length) continue
    linhas.push(<Linha key={k} n={l.length} titulo={TELA_DO_ASSUNTO[k].nome} detalhe={primeiros(l.map((a) => acaoAviso(a.tipo) ?? a.texto))}
      para={TELA_DO_ASSUNTO[k].rota} acao="Ver" />)
  }
  return (
    <Cartao titulo="Para fazer hoje" colunas={4}>
      {falha && <p role="alert" className="text-erro font-semibold">{falha}</p>}
      {contas.length > 0 && <ContasDeHoje grupos={contas} />}
      {linhas.length === 0 ? contas.length === 0 && <p className="text-verde font-semibold">Tudo em dia hoje ✓</p>
        : <ul aria-label="Para fazer hoje" className="lg:max-h-[32rem] overflow-y-auto pr-1">{linhas}</ul>}
    </Cartao>
  )
}

export default function VisaoDia({ hoje, financeiro }: { hoje: string; financeiro: boolean }) {
  const { dados: d, erro, recarregar } = useCarregar(() => carregarPainelDia(hoje, financeiro), `${hoje}|${financeiro}`)
  useAtualizar(recarregar)
  useEffect(() => assinarDia(hoje, recarregar, 1500), [hoje, recarregar])
  return (
    <>
      <Estado erro={erro} erros={d?.erros} carregando={!d} />
      {d && (
        <div className="grid gap-4 lg:grid-cols-12">
          <AoVivo d={d} hoje={hoje} financeiro={financeiro} />
          <ParaFazer d={d} hoje={hoje} financeiro={financeiro} onMudou={recarregar} />
        </div>
      )}
    </>
  )
}
