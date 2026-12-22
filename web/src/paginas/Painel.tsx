import { useEffect, useState, type ReactNode } from 'react'
import SeletorMes from '../componentes/SeletorMes'
import { Link } from 'react-router'
import { useCarregar } from '../componentes/Carregavel'
import { carregarPainel, type Painel as Dados } from '../dados/painel'
import { carregarHojeExtra, type HojeExtra } from '../dados/hojePainel'
import type { AvisoBanco } from '../dados/planejamento'
import { EVENTO_NOVIDADE } from '../componentes/AvisoSuporte'
import { marcarAvisoVisto } from '../dados/planejamento'
import { inicioMes } from '../lib/fechamento'
import { moduloLigado, useEmpresa } from '../lib/empresa'
import { formatarReais } from '../lib/formatos'
import { DIAS_SEMANA, dataCurta, larguraBarra, pagoNoMes, textoDiaPassado, ticketPorPet, variacaoPct } from '../lib/painel'
import { classificarPorDia, textoPorDia } from '../lib/relatorios'
import { TELA_DO_ASSUNTO, acaoAviso, assuntoAviso, rotuloVisto, type AssuntoAviso } from '../lib/sino'
import { horaCurta } from '../lib/planejamento'
import { hojeSP } from '../lib/van'

/** Atualiza sozinho a cada 2 minutos enquanto a tela está aberta. */
const INTERVALO_MS = 2 * 60 * 1000

function Cartao({ titulo, children, link, largo }: { titulo: string; children: ReactNode; link?: [string, string]; largo?: boolean }) {
  const id = `painel-${titulo.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`
  return (
    <section aria-labelledby={id} className={`bg-white rounded-2xl border border-borda p-4 flex flex-col gap-3 ${largo ? 'md:col-span-2' : ''}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id={id} className="font-titulo font-bold text-xl uppercase">{titulo}</h2>
        {link && <Link className="underline text-sm" to={link[0]}>{link[1]}</Link>}
      </div>
      {children}
    </section>
  )
}

function Numero({ rotulo, valor, detalhe, cor }: { rotulo: string; valor: string; detalhe?: string; cor?: string }) {
  return (
    <div className="flex flex-col">
      <dt className="text-sm text-suave">{rotulo}</dt>
      <dd className={`font-titulo font-bold text-3xl ${cor ?? ''}`}>{valor}</dd>
      {detalhe && <dd className="text-sm text-suave">{detalhe}</dd>}
    </div>
  )
}

/** Lista com barra proporcional ao maior valor (ou ao próprio total, quando o item traz `de`). */
function Barras({ itens, rotulo }: { itens: { nome: string; valor: number; texto: string; de?: number }[]; rotulo: string }) {
  if (!itens.length) return <p className="text-suave">Ainda sem dados neste mês.</p>
  const max = Math.max(...itens.map((i) => i.valor), 1)
  return (
    <ul aria-label={rotulo} className="flex flex-col gap-2">
      {itens.map((i) => (
        <li key={i.nome} className="flex flex-col gap-1">
          <span className="flex justify-between gap-2 text-sm"><span className="font-semibold">{i.nome}</span><span>{i.texto}</span></span>
          <span className="h-3 rounded-full bg-fundo overflow-hidden" aria-hidden="true">
            <span className="block h-full rounded-full bg-amarelo" style={{ width: `${larguraBarra(i.valor, max, i.de)}%` }} />
          </span>
        </li>
      ))}
    </ul>
  )
}

const pct = (v: number | null) => (v == null ? undefined : `${v >= 0 ? '+' : ''}${v}% sobre o mês passado`)
const reais = (v: number | null | undefined) => (v == null ? '—' : formatarReais(v))

function AgoraNasVans({ d }: { d: Dados }) {
  const h = d.painel?.hoje
  if (!h) return null
  const total = h.agendados + h.em_andamento + h.finalizados
  return (
    <Cartao titulo="Agora nas vans" link={['/admin', 'Abrir a agenda']}>
      <dl className="grid grid-cols-3 gap-3">
        <Numero rotulo="A fazer" valor={String(h.agendados)} />
        <Numero rotulo="Em andamento" valor={String(h.em_andamento)} />
        <Numero rotulo="Finalizados" valor={`${h.finalizados}/${total}`} cor="text-verde" />
      </dl>
      <Barras rotulo="Andamento por van" itens={h.vans.map((v) => ({ nome: v.van, valor: v.finalizados, de: v.total, texto: `${v.finalizados} de ${v.total}` }))} />
      {h.cancelados > 0 && <p className="text-sm text-suave">{h.cancelados} cancelado(s) hoje.</p>}
    </Cartao>
  )
}

/** Uma linha de aviso do sino, com "Abrir" e "Marcar como visto". */
function LinhaAviso({ a, aoVisto }: { a: AvisoBanco; aoVisto: (id: string) => void }) {
  const link = 'underline min-h-11 inline-flex items-center'
  return (
    <li className="flex flex-col gap-1 border-b border-borda pb-2">
      {acaoAviso(a.tipo) && <span className="font-semibold">{acaoAviso(a.tipo)}</span>}
      <span>{a.texto}</span>
      <span className="flex flex-wrap gap-3">
        {a.link && <Link className={link} to={a.link}>Abrir</Link>}
        <button type="button" className={link} onClick={() => aoVisto(a.id)}>
          {rotuloVisto(a.tipo)}
        </button>
      </span>
    </li>
  )
}

/**
 * Thábata 19/12 (item 9): parte própria de Avisos no Painel: o que a van pediu hoje ("Avisar o Carlos"), os
 * avisos do sino com prioridade, os dias que passaram com pendência e, por último, o que pode esperar. É o mesmo sino da Agenda: marcar como visto aqui some de lá.
 */
function Avisos({ d, aoVer, hoje }: { d: Dados; aoVer: () => void; hoje: string }) {
  const p = d.pendencias
  const [erro, setErro] = useState<string | null>(null)
  const [vistos, setVistos] = useState<Set<string>>(new Set())
  if (!p && !d.avisos) return null
  const abertos = (d.avisos ?? []).filter((a) => !vistos.has(a.id))
  // Tata 19/12: no Painel aparece tudo; o que é da agenda fica em cima e o resto vem separado por assunto, com o link da tela
  const daAgenda = abertos.filter((a) => assuntoAviso(a.tipo) === 'agenda')
  const porAssunto = (Object.keys(TELA_DO_ASSUNTO) as Exclude<AssuntoAviso, 'agenda'>[])
    .map((k) => ({ k, ...TELA_DO_ASSUNTO[k], lista: abertos.filter((a) => assuntoAviso(a.tipo) === k) }))
    .filter((g) => g.lista.length > 0)
  const pediu = p?.avisar_hoje ?? []
  const aPagar = (d.contas ?? []).filter((c) => c.vencimento <= hoje).sort((x, y) => x.vencimento.localeCompare(y.vencimento))
  async function visto(id: string) {
    try {
      await marcarAvisoVisto(id)
      setVistos((v) => new Set(v).add(id))
      aoVer()
    } catch (e) {
      setErro((e as Error).message)
    }
  }
  const link = 'underline min-h-11 inline-flex items-center'
  return (
    <Cartao titulo="Avisos" link={['/admin', 'Abrir a agenda']}>
      {erro && <p role="alert" className="text-sm text-erro">{erro}</p>}
      {!pediu.length && !abertos.length && !aPagar.length && <p className="text-verde font-semibold">Nenhum aviso agora.</p>}
      {pediu.length > 0 && (
        <section aria-label="A van pediu hoje" className="flex flex-col gap-1">
          <h3 className="font-semibold text-erro">A van pediu hoje</h3>
          <ul className="flex flex-col gap-1 text-sm">
            {pediu.map((a) => (
              <li key={a.id}><span className="font-semibold">{horaCurta(a.hora)} · {a.van}</span> · {a.cliente}: {a.motivo ?? 'pediu para avisar'}</li>
            ))}
          </ul>
        </section>
      )}
      {daAgenda.length > 0 && (
        <section aria-label="Avisos da agenda" className="flex flex-col gap-1">
          <h3 className="font-titulo font-bold text-lg uppercase">Agenda ({daAgenda.length})</h3>
          <ul className="flex flex-col gap-2 text-sm">
            {daAgenda.slice(0, 5).map((a) => <LinhaAviso key={a.id} a={a} aoVisto={(id) => void visto(id)} />)}
          </ul>
        </section>
      )}
      {daAgenda.length > 5 && <Link className={`${link} text-sm`} to="/admin">Ver todos em Avisos da agenda</Link>}
      {/* Tata 20/12: Despesas mostra só as contas vencidas ou que vencem hoje (as da semana estão em "Contas e previsão") */}
      {aPagar.length > 0 && (
        <section aria-label="Contas vencidas ou que vencem hoje" className="flex flex-col gap-1">
          <h3 className="font-semibold"><Link className={link} to={TELA_DO_ASSUNTO.contas.rota}>Despesas › A pagar hoje ou vencidas ({aPagar.length})</Link></h3>
          <ul className="flex flex-col gap-1 text-sm">
            {aPagar.slice(0, 6).map((c) => (
              <li key={c.id} className="flex flex-wrap justify-between gap-x-3 border-b border-borda pb-1">
                <span><span className={`font-semibold ${c.vencimento < hoje ? 'text-erro' : ''}`}>{c.vencimento < hoje ? `Venceu ${dataCurta(c.vencimento)}` : 'Vence hoje'}</span> · {c.descricao ?? 'Conta'}</span>
                <span className="whitespace-nowrap">{formatarReais(c.valor)}</span>
              </li>
            ))}
          </ul>
          {aPagar.length > 6 && <Link className={`${link} text-sm`} to={TELA_DO_ASSUNTO.contas.rota}>Ver as {aPagar.length} em Despesas › A pagar</Link>}
        </section>
      )}
      {porAssunto.filter((g) => g.k !== 'contas').map((g) => {
        // Tata 20/12: pedidos da equipe mostram os mais antigos primeiro, quantos couberem
        const lista = g.k === 'pedidos' ? [...g.lista].sort((x, y) => x.created_at.localeCompare(y.created_at)) : g.lista
        const quantos = g.k === 'pedidos' ? 5 : 2
        return (
          <section key={g.k} aria-label={`Avisos de ${g.nome}`} className="flex flex-col gap-1">
            <h3 className="font-semibold"><Link className={link} to={g.rota}>{g.nome} ({g.lista.length})</Link></h3>
            <ul className="flex flex-col gap-2 text-sm">
              {lista.slice(0, quantos).map((a) => <LinhaAviso key={a.id} a={a} aoVisto={(id) => void visto(id)} />)}
            </ul>
            {g.lista.length > quantos && <Link className={`${link} text-sm`} to={g.rota}>Ver os {g.lista.length} em {g.nome}</Link>}
          </section>
        )
      })}
    </Cartao>
  )
}

/** Uma linha de pendência: número grande à esquerda, o que é e o que fazer, e o link para resolver. */
function LinhaPendencia({ n, titulo, detalhe, para, acao, cor = 'bg-laranja-fundo text-laranja-escuro' }: {
  n: number; titulo: string; detalhe?: string; para: string; acao: string; cor?: string
}) {
  return (
    <li className="flex items-center gap-3 border-b border-borda py-2 last:border-b-0">
      <span className={`min-w-10 h-10 px-2 rounded-xl font-titulo font-bold text-xl inline-flex items-center justify-center ${cor}`}>{n}</span>
      <span className="flex-1 min-w-0">
        <span className="block font-semibold">{titulo}</span>
        {detalhe && <span className="block text-sm text-suave">{detalhe}</span>}
      </span>
      <Link className="underline text-sm whitespace-nowrap min-h-11 inline-flex items-center" to={para}>{acao}</Link>
    </li>
  )
}

/**
 * U113 (Thábata 22/12, prévia aprovada com o nome "Hoje"): só a lista do que fazer, cada linha com número, detalhe e o
 * link da ação. Absorve o antigo "Falta resolver"; contas entram no dia em que vencem (vencidas e de hoje).
 */
function Hoje({ d, extra, hoje, financeiro }: { d: Dados; extra: HojeExtra | null; hoje: string; financeiro: boolean }) {
  const p = d.pendencias
  const dia = (iso: string) => `${DIAS_SEMANA[((new Date(`${iso}T12:00:00Z`).getUTCDay() + 6) % 7) + 1]}, ${dataCurta(iso)}`
  const contas = financeiro && d.contas ? d.contas.filter((c) => c.vencimento <= hoje) : []
  const textoConta = (c: { vencimento: string; descricao: string | null; valor: number }) =>
    `${c.vencimento < hoje ? 'Venceu' : 'Vence hoje'}: ${c.descricao ?? 'conta'} ${formatarReais(c.valor)}`
  const linhas: ReactNode[] = []
  if (contas.length) {
    linhas.push(<LinhaPendencia key="contas" n={contas.length} titulo={contas.length === 1 ? 'Conta para pagar' : 'Contas para pagar'}
      detalhe={contas.slice(0, 3).map(textoConta).join(' · ') + (contas.length > 3 ? ' …' : '')}
      para={`/admin/despesas?aba=a-pagar&marcar=${contas.map((c) => c.id).join(',')}`} acao="Pagar" cor="bg-vermelho-fundo text-vermelho" />)
  }
  if (financeiro && extra?.cobrancas) {
    linhas.push(<LinhaPendencia key="cobrancas" n={extra.cobrancas} titulo={extra.cobrancas === 1 ? 'Cobrança para enviar' : 'Cobranças para enviar'}
      detalhe="Faturas do mês passado ainda sem envio" para="/admin/cobrar?enviar=1" acao="Enviar" />)
  }
  if (extra?.caixas.length) {
    linhas.push(<LinhaPendencia key="caixas" n={extra.caixas.length} titulo={extra.caixas.length === 1 ? 'Caixa para conferir' : 'Caixas para conferir'}
      detalhe={extra.caixas.slice(0, 3).map((c) => `${c.van}, ${dataCurta(c.data)}`).join(' · ')} para="/admin/caixas" acao="Conferir" />)
  }
  if (p?.pedidos_encaixe) {
    linhas.push(<LinhaPendencia key="encaixe" n={p.pedidos_encaixe} titulo={p.pedidos_encaixe === 1 ? 'Pedido para encaixar' : 'Pedidos para encaixar'}
      detalhe="Clientes esperando dia na agenda" para="/admin/encaixar" acao="Encaixar" />)
  }
  for (const x of p?.dias_passados ?? []) {
    linhas.push(<LinhaPendencia key={`passado-${x.data}`} n={x.sem_finalizar + x.sem_preco} titulo={`Dia que passou: ${dia(x.data)}`} detalhe={textoDiaPassado(x)}
      para={`/admin?dia=${x.data}`} acao={x.sem_finalizar > 0 ? 'Finalizar' : 'Pôr preço'} cor="bg-vermelho-fundo text-vermelho" />)
  }
  for (const x of p?.dias_sem_trabalho ?? []) {
    linhas.push(<LinhaPendencia key={`folga-${x.data}`} n={x.atendimentos} titulo={`${dia(x.data)} · ${x.motivo}`}
      detalhe={x.atendimentos === 1 ? 'atendimento marcado em dia sem trabalho' : 'atendimentos marcados em dia sem trabalho'}
      para={`/admin?dia=${x.data}`} acao="Mudar de dia" />)
  }
  if (extra?.pedidos.length) {
    linhas.push(<LinhaPendencia key="pedidos" n={extra.pedidos.length} titulo={extra.pedidos.length === 1 ? 'Pedido da equipe' : 'Pedidos da equipe'}
      detalhe={extra.pedidos.slice(0, 3).join(' · ') + (extra.pedidos.length > 3 ? ' …' : '')} para="/admin/pedidos" acao="Ver" />)
  }
  return (
    <Cartao titulo="Hoje">
      <p className="text-sm text-suave -mt-2">{dia(hoje)}</p>
      <div className="relative flex-1 md:min-h-64">
        <div className="md:absolute md:inset-0 overflow-y-auto max-md:max-h-[28rem] pr-1">
          {linhas.length === 0 ? <p className="text-verde font-semibold">Tudo em dia hoje ✓</p> : <ul aria-label="Para fazer hoje">{linhas}</ul>}
        </div>
      </div>
    </Cartao>
  )
}

/**
 * U113 (Tata 22/12): "Resumo do mês" em duas linhas. Dinheiro: Faturamento, Recebido, Pago (todas as saídas, igual a
 * Despesas do mês), Saldo do mês, A receber, Meta e previsão. Atendimentos: pets, ticket por pet, média por cliente,
 * clientes ativos, novos, cancelaram ou faltaram. Comparação com o mês anterior onde há.
 */
function Mes({ d, financeiro }: { d: Dados; financeiro: boolean }) {
  const g = d.relatorios?.geral
  const a = d.meta?.acumulado
  const f = d.relatorios?.fluxo
  const pago = pagoNoMes(d.despesas)
  if (!g && !a) return null
  const mes = d.mes.slice(0, 7)
  const ticket = g ? ticketPorPet(g.atual.faturamento, g.atual.pets_atendidos) : null
  const ticketAnt = g ? ticketPorPet(g.anterior.faturamento, g.anterior.pets_atendidos) : null
  const saldo = f && pago ? Math.round((f.entradas - pago.valor) * 100) / 100 : null
  return (
    <Cartao titulo="Resumo do mês" link={[`/admin/relatorios?mes=${mes}`, 'Relatórios']} largo>
      {financeiro && (
        <section aria-label="Dinheiro" className="flex flex-col gap-2">
          <h3 className="text-sm font-semibold text-suave uppercase">Dinheiro</h3>
          <dl className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3">
            {g && <Numero rotulo="Faturamento" valor={formatarReais(g.atual.faturamento)} detalhe={pct(variacaoPct(g.atual.faturamento, g.anterior.faturamento))} />}
            {f && <Numero rotulo="Recebido" valor={formatarReais(f.entradas)} cor="text-verde" />}
            {pago && (
              <div className="flex flex-col">
                <Numero rotulo="Pago" valor={formatarReais(pago.valor)} cor="text-erro" detalhe={pct(variacaoPct(pago.valor, pago.anterior))} />
                <Link className="underline text-sm min-h-11 inline-flex items-center" to={`/admin/relatorios?mes=${mes}&aba=resultados`}>Ver as despesas do mês</Link>
              </div>
            )}
            {saldo != null && <Numero rotulo="Saldo do mês" valor={formatarReais(saldo)} cor={saldo >= 0 ? 'text-verde' : 'text-erro'} />}
            {g && <Numero rotulo="A receber" valor={reais(g.atual.em_aberto)} detalhe={g.atual.em_aberto == null ? 'faturas ainda não geradas' : 'faturas em aberto'} />}
            {d.meta && <Numero rotulo="Meta e previsão" valor={reais(d.meta.meta)}
              detalhe={a?.projecao != null ? `Previsão: ${formatarReais(a.projecao)}${a.diferenca == null ? '' : a.diferenca >= 0 ? ' · acima da meta até hoje' : ' · abaixo da meta até hoje'}` : undefined}
              cor={a?.diferenca == null ? '' : a.diferenca >= 0 ? 'text-verde' : 'text-erro'} />}
          </dl>
        </section>
      )}
      {g && (
        <section aria-label="Atendimentos" className="flex flex-col gap-2">
          <h3 className="text-sm font-semibold text-suave uppercase">Atendimentos</h3>
          <dl className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3">
            <Numero rotulo="Pets atendidos" valor={String(g.atual.pets_atendidos)} detalhe={pct(variacaoPct(g.atual.pets_atendidos, g.anterior.pets_atendidos))} />
            <Numero rotulo="Ticket médio por pet" valor={reais(ticket)} detalhe={ticket != null && ticketAnt != null ? pct(variacaoPct(ticket, ticketAnt)) : undefined} />
            <Numero rotulo="Média por cliente" valor={reais(g.atual.media_por_cliente)}
              detalhe={g.atual.media_por_cliente != null && g.anterior.media_por_cliente != null ? pct(variacaoPct(g.atual.media_por_cliente, g.anterior.media_por_cliente)) : undefined} />
            <Numero rotulo="Clientes ativos" valor={String(g.atual.clientes_ativos)} detalhe={pct(variacaoPct(g.atual.clientes_ativos, g.anterior.clientes_ativos))} />
            {d.relatorios && <Numero rotulo="Novos" valor={String(d.relatorios.clientes.novos.length)} />}
            {d.metricas && <Numero rotulo="Cancelaram ou faltaram" valor={String(d.metricas.cancelados.length)} cor={d.metricas.cancelados.length ? 'text-erro' : ''} />}
          </dl>
        </section>
      )}
    </Cartao>
  )
}

/** Só um resumo (U86): o detalhe fica em Relatórios. */
const linkRelatorio = (d: Dados, aba: string): [string, string] => [`/admin/relatorios?mes=${d.mes.slice(0, 7)}&aba=${aba}`, 'Ver o relatório']

function Vans({ d }: { d: Dados }) {
  const r = d.relatorios?.resultado
  if (!r?.vans.length) return null
  return (
    <Cartao titulo="Resultado por van" link={linkRelatorio(d, 'resultados')}>
      <ul aria-label="Resultado por van" className="divide-y divide-borda">
        {r.vans.filter((v) => v.ativa || v.faturamento).map((v) => (
          <li key={v.van_id} className="py-2 flex flex-wrap justify-between gap-x-3 text-sm">
            <span className="font-semibold">{v.nome}</span>
            <span>faturou {formatarReais(v.faturamento)} · <span className={v.resultado < 0 ? 'text-erro' : ''}>sobrou {formatarReais(v.resultado)}</span></span>
          </li>
        ))}
      </ul>
    </Cartao>
  )
}

function Servicos({ d }: { d: Dados }) {
  const l = d.relatorios?.procedimentos ?? []
  return (
    <Cartao titulo="Serviços mais feitos" link={linkRelatorio(d, 'atendimentos')}>
      <Barras rotulo="Serviços mais feitos" itens={l.slice(0, 3).map((p) => ({ nome: p.servico, valor: p.quantidade, texto: String(p.quantidade) }))} />
    </Cartao>
  )
}

function Equipe({ d }: { d: Dados }) {
  // por pets por dia, para não favorecer quem veio mais dias; poucos dias no fim (Thábata 19/12)
  const l = classificarPorDia((d.relatorios?.prestadores ?? []).filter((p) => p.funcao !== 'motorista'))
  return (
    <Cartao titulo="Equipe" link={['/admin/prestadores/pagamento', 'Pagamento semanal']}>
      <Barras rotulo="Pets por dia por profissional" itens={l.slice(0, 6).map((p) => ({
        nome: p.nome, valor: p.pets_por_dia ?? 0, texto: `${textoPorDia(p)} · ${p.pets} pets`,
      }))} />
    </Cartao>
  )
}

export default function Painel() {
  const financeiro = moduloLigado('financeiro', useEmpresa())
  const hoje = hojeSP()
  const [mes, setMes] = useState(inicioMes(hoje))
  const { dados, erro, recarregar } = useCarregar(() => carregarPainel(mes), mes)
  const extra = useCarregar(() => carregarHojeExtra(hoje), hoje)
  const [hora, setHora] = useState('')
  useEffect(() => {
    if (dados) setHora(new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }))
  }, [dados])
  useEffect(() => {
    const t = setInterval(() => { recarregar(); extra.recarregar() }, INTERVALO_MS)
    return () => clearInterval(t)
  }, [recarregar])
  const d = dados?.mes === mes ? dados : null
  // Thábata 19/12: o aviso (faixa e som) é do layout, em qualquer tela; aqui só recarrega quando chega algo
  const [permissao, setPermissao] = useState(typeof Notification === 'undefined' ? 'denied' : Notification.permission)
  useEffect(() => {
    window.addEventListener(EVENTO_NOVIDADE, recarregar)
    return () => window.removeEventListener(EVENTO_NOVIDADE, recarregar)
  }, [recarregar])

  return (
    <main className="p-4 flex flex-col gap-4 max-w-7xl">
      <div className="flex flex-wrap items-end gap-4 justify-between">
        <div>
          <p className="text-sm text-suave">{hora ? `Atualizado às ${hora} · atualiza sozinho a cada 2 minutos` : 'Resumo do negócio'}</p>
          <h1 className="font-titulo font-bold text-3xl uppercase">Painel do negócio</h1>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <SeletorMes mes={mes} max={inicioMes(hoje)} onTrocar={setMes} />
          {mes !== inicioMes(hoje) && <button type="button" className="botao-secundario min-h-11" onClick={() => setMes(inicioMes(hoje))}>Este mês</button>}
          <button type="button" className="botao-secundario min-h-11" onClick={() => { recarregar(); extra.recarregar() }}>Atualizar</button>
          {/* Tata 20/12: atalhos Relatórios/Previsão saíram do Painel (estão no menu) */}
        </div>
      </div>
      {permissao === 'default' && (
        <p className="text-sm">
          <button type="button" className="underline min-h-11" onClick={() => void Notification.requestPermission().then(setPermissao)}>
            Avisar também pelo navegador quando a van pedir algo
          </button>
        </p>
      )}
      {erro && <p role="alert" className="text-erro font-semibold">{erro}</p>}
      {!d && !erro && <p>Carregando…</p>}
      {d && (
        <>
          {d.erros.length > 0 && <p role="alert" className="text-erro text-sm">Parte do painel não carregou: {d.erros.join(' · ')}</p>}
          {/* Tata 20/12: sem "Destaques"; no lugar, "Resumo do mês" */}
          <Mes d={d} financeiro={financeiro} />
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {/* Tata 20/12: Falta resolver à esquerda, da mesma altura da coluna Hoje + Contas e previsão; Avisos à direita */}
            <div className="grid gap-4 md:col-span-2 md:grid-cols-2 content-start">
              <Hoje d={d} extra={extra.dados ?? null} hoje={hoje} financeiro={financeiro} />
              <div className="flex flex-col gap-4">
                {mes === inicioMes(hoje) && <AgoraNasVans d={d} />}
              </div>
            </div>
            <Avisos d={d} aoVer={recarregar} hoje={hoje} />
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <Vans d={d} />
            <Servicos d={d} />
            <Equipe d={d} />
          </div>
        </>
      )}
    </main>
  )
}
