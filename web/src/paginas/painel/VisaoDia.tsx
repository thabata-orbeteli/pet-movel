import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useCarregar } from '../../componentes/Carregavel'
import TrabalhaFeriado from '../../componentes/TrabalhaFeriado'
import { carregarPainelDia, type PainelDia } from '../../dados/painelVisoes'
import { definirTrabalhaFeriado } from '../../dados/cadastros'
import { assinarDia } from '../../dados/planejamento'
import { montarAoVivo, type EstadoParada, type Selo } from '../../lib/aoVivo'
import { formatarReais } from '../../lib/formatos'
import { DIAS_SEMANA, dataCurta, resumoDoDia, textoDiaPassado, ticketPorPet } from '../../lib/painel'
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

function AoVivo({ d, hoje }: { d: PainelDia; hoje: string }) {
  // `d` muda a cada recarga: a hora de agora anda junto
  const vans = useMemo(() => (d.dia ? montarAoVivo({
    data: hoje, vans: d.dia.vans, atendimentos: d.dia.atendimentos, servicos: d.operacao?.servicos ?? [],
    almocos: d.operacao?.almocos, deslocamento: d.operacao?.deslocamento, agora: Date.now(),
  }) : []), [d, hoje])
  if (!d.dia) return null
  const feitos = vans.reduce((s, v) => s + v.entregues, 0)
  const total = vans.reduce((s, v) => s + v.total, 0)
  return (
    <Cartao titulo="Ao vivo" colunas={8}
      canto={<>{total > 0 && `${feitos} de ${total} pets atendidos · `}<Ir para="/admin">Abrir a agenda</Ir></>}>
      {vans.length === 0 && <p className="text-suave">Nenhum atendimento hoje.</p>}
      <div className="divide-y divide-borda">
        {vans.map((v) => (
          <section key={v.vanId} aria-label={v.nome} className="py-3 first:pt-0 flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-bold">{v.nome} · {v.entregues} de {v.total} {v.total === 1 ? 'pet entregue' : 'pets entregues'}</h3>
              <span className={`rounded-full px-3 py-0.5 text-sm font-bold ${COR_SELO[v.selo.cor]}`}>{v.selo.texto}</span>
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
        ))}
      </div>
      <Fonte>Cada quadradinho é um cliente. Verde = entregue, amarelo = o de agora, branco = falta, com a hora provável. O atraso compara com a ordem do dia: tempo de cada serviço (Configurações › Empresa) mais o deslocamento, sem contar o almoço do ponto.</Fonte>
    </Cartao>
  )
}

const DE_DINHEIRO = new Set<AssuntoAviso>(['contas', 'cartao', 'cobranca', 'pagamento'])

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
  const contas = (d.contas ?? []).filter((c) => c.vencimento <= hoje)
  if (contas.length) {
    const vencidas = contas.some((c) => c.vencimento < hoje)
    linhas.push(<Linha key="contas" urgente={vencidas} n={contas.length} titulo={vencidas ? 'Contas vencidas ou que vencem hoje' : 'Contas que vencem hoje'}
      detalhe={primeiros(contas.map((c) => `${c.vencimento < hoje ? `Venceu ${dataCurta(c.vencimento)}` : 'Hoje'}: ${c.descricao ?? 'conta'} ${formatarReais(c.valor)}`))}
      para={`/admin/despesas?aba=a-pagar&marcar=${contas.map((c) => c.id).join(',')}`} acao="Pagar" />)
  }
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
    linhas.push(<Linha key="pedidos" n={d.dia.pendencias.pedidos} titulo="Pendências" para="/admin/encaixar" acao="Encaixar" />)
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
      {linhas.length === 0 ? <p className="text-verde font-semibold">Tudo em dia hoje ✓</p>
        : <ul aria-label="Para fazer hoje" className="lg:max-h-[32rem] overflow-y-auto pr-1">{linhas}</ul>}
    </Cartao>
  )
}

function Caixinha({ rotulo, valor, detalhe, cor = '' }: { rotulo: string; valor: string; detalhe?: string; cor?: string }) {
  return (
    <div className="bg-fundo rounded-xl p-3 flex flex-col">
      <dt className="text-sm text-suave">{rotulo}</dt>
      <dd className={`text-xl font-bold ${cor}`}>{valor}</dd>
      {detalhe && <dd className="text-sm text-suave">{detalhe}</dd>}
    </div>
  )
}

function ResumoDoDia({ d, hoje, financeiro }: { d: PainelDia; hoje: string; financeiro: boolean }) {
  if (!d.dia) return null
  const ativos = d.dia.atendimentos.filter((a) => a.situacao !== 'cancelado')
  const vans = d.dia.vans.filter((v) => ativos.some((a) => a.van_id === v.id))
  if (!vans.length) return null
  const r = resumoDoDia(d.meta, hoje, vans, new Set(d.caixasFechados ?? []))
  const pets = ativos.filter((a) => a.situacao === 'finalizado')
    .reduce((s, a) => s + new Set(a.itens.filter((i) => i.feito !== false).map((i) => i.pet.id)).size, 0)
  const ticket = ticketPorPet(r.faturado, pets)
  const bateu = r.meta != null && r.faturado >= r.meta
  // durante o dia só mostra o andamento; vermelho só depois que todas as vans fecharam o caixa
  const marca = (ok: boolean) => (ok ? { sinal: '✓ ', cor: 'text-verde' } : r.terminou ? { sinal: '✗ ', cor: 'text-erro' } : { sinal: '', cor: '' })
  return (
    <Cartao titulo="Resumo do dia" colunas={12} canto={<Ir para="/admin/caixas">Caixa das vans</Ir>}>
      <dl className="grid gap-3 grid-cols-2 md:grid-cols-3 xl:grid-cols-[repeat(auto-fit,minmax(9.5rem,1fr))]">
        {financeiro && d.meta && (r.meta == null
          ? <Caixinha rotulo="Faturado hoje" valor={formatarReais(r.faturado)} detalhe="dia sem meta" />
          : <Caixinha rotulo="Meta do dia" valor={bateu ? '✓ Atingiu' : r.terminou ? '✗ Não atingiu' : `Faltam ${formatarReais(r.meta - r.faturado)}`}
            detalhe={`${formatarReais(r.faturado)} de ${formatarReais(r.meta)}`} cor={marca(bateu).cor} />)}
        {financeiro && d.meta && r.vans.map((v) => {
          const m = v.meta == null ? { sinal: '', cor: '' } : marca(v.faturado >= v.meta)
          return <Caixinha key={v.vanId} rotulo={v.nome} valor={m.sinal + formatarReais(v.faturado)} cor={m.cor} detalhe={v.meta == null ? undefined : `meta ${formatarReais(v.meta)}`} />
        })}
        {financeiro && d.meta && <Caixinha rotulo="Valor médio por pet" valor={ticket == null ? '—' : formatarReais(ticket)}
          detalhe={d.ticketMes == null ? undefined : `média do mês: ${formatarReais(d.ticketMes)}`} />}
        {d.caixasFechados && <Caixinha rotulo="Caixas" valor={`${r.caixasFechados} de ${r.vans.length} ${r.vans.length === 1 ? 'fechado' : 'fechados'}`}
          detalhe={r.vans.map((v) => `${v.nome} ${v.fechado ? '✓' : 'aberto'}`).join(' · ')} />}
      </dl>
      {financeiro && <Fonte>Conta só o que já foi finalizado. Meta do dia = meta do mês ÷ dias de trabalho, dividida pelas vans que têm atendimento hoje.</Fonte>}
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
          <AoVivo d={d} hoje={hoje} />
          <ParaFazer d={d} hoje={hoje} financeiro={financeiro} onMudou={recarregar} />
          <ResumoDoDia d={d} hoje={hoje} financeiro={financeiro} />
        </div>
      )}
    </>
  )
}
