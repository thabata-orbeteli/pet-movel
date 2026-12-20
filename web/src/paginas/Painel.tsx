import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { useCarregar } from '../componentes/Carregavel'
import { carregarPainel, type Painel as Dados } from '../dados/painel'
import type { AvisoBanco } from '../dados/planejamento'
import { EVENTO_NOVIDADE } from '../componentes/AvisoSuporte'
import { marcarAvisoVisto } from '../dados/planejamento'
import { inicioMes, rotuloMes, somarMeses } from '../lib/fechamento'
import { moduloLigado, useEmpresa } from '../lib/empresa'
import { formatarReais } from '../lib/formatos'
import { DIAS_SEMANA, dataCurta, larguraBarra, resumoContas, textoDiaPassado, variacaoPct } from '../lib/painel'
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

function Hoje({ d }: { d: Dados }) {
  const h = d.painel?.hoje
  if (!h) return null
  const total = h.agendados + h.em_andamento + h.finalizados
  return (
    <Cartao titulo="Hoje" link={['/admin', 'Abrir a agenda']}>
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
 * O que o Carlos precisa arrumar na agenda (Tata 20/12: discriminado, um item por linha): dias que passaram com
 * atendimento sem finalizar ou sem preço, atendimentos em dia sem trabalho e pedidos para encaixar.
 */
function Pendencias({ d }: { d: Dados }) {
  const p = d.pendencias
  if (!p) return null
  const nada = !p.dias_sem_trabalho.length && !p.pedidos_encaixe && !p.dias_passados.length
  const dia = (iso: string) => `${DIAS_SEMANA[((new Date(`${iso}T12:00:00Z`).getUTCDay() + 6) % 7) + 1]}, ${dataCurta(iso)}`
  return (
    <Cartao titulo="Pendências" link={['/admin/encaixar', 'Abrir Pendências']}>
      {/* Tata 20/12: rolagem própria; no notebook/tablet o cartão fica da altura da coluna Hoje + Contas e previsão */}
      <div className="relative flex-1 md:min-h-64">
      <div className="md:absolute md:inset-0 overflow-y-auto max-md:max-h-[28rem] pr-1 flex flex-col gap-3">
      {nada && <p className="text-verde font-semibold">Nada para resolver agora.</p>}
      {p.pedidos_encaixe > 0 && (
        <section aria-label="Pedidos para encaixar" className="flex flex-col">
          <h3 className="font-titulo font-bold text-lg uppercase">Para encaixar</h3>
          <ul>
            <LinhaPendencia n={p.pedidos_encaixe} titulo={p.pedidos_encaixe === 1 ? 'Pedido esperando dia' : 'Pedidos esperando dia'}
              detalhe="Clientes que pediram atendimento e ainda não estão na agenda" para="/admin/encaixar" acao="Encaixar" />
          </ul>
        </section>
      )}
      {p.dias_passados.length > 0 && (
        <section aria-label="Dias que passaram com pendência" className="flex flex-col">
          <h3 className="font-titulo font-bold text-lg uppercase">Dias que passaram</h3>
          <ul>
            {p.dias_passados.map((x) => (
              <LinhaPendencia key={x.data} n={x.sem_finalizar + x.sem_preco} titulo={dia(x.data)} detalhe={textoDiaPassado(x)}
                para={`/admin?dia=${x.data}`} acao={x.sem_finalizar > 0 ? 'Finalizar' : 'Pôr preço'} cor="bg-vermelho-fundo text-vermelho" />
            ))}
          </ul>
        </section>
      )}
      {p.dias_sem_trabalho.length > 0 && (
        <section aria-label="Atendimento em dia sem trabalho" className="flex flex-col">
          <h3 className="font-titulo font-bold text-lg uppercase">Marcados em dia sem trabalho</h3>
          <ul>
            {p.dias_sem_trabalho.map((x) => (
              <LinhaPendencia key={x.data} n={x.atendimentos} titulo={`${dia(x.data)} · ${x.motivo}`}
                detalhe={x.atendimentos === 1 ? 'atendimento para mudar de dia' : 'atendimentos para mudar de dia'}
                para={`/admin?dia=${x.data}`} acao="Mudar de dia" />
            ))}
          </ul>
        </section>
      )}
      </div>
      </div>
    </Cartao>
  )
}

function Mes({ d }: { d: Dados }) {
  const g = d.relatorios?.geral
  const a = d.meta?.acumulado
  if (!g && !a) return null
  return (
    <Cartao titulo="O mês até agora" link={[`/admin/relatorios?mes=${d.mes.slice(0, 7)}`, 'Relatórios']} largo>
      <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {g && <Numero rotulo="Faturamento" valor={formatarReais(g.atual.faturamento)} detalhe={pct(variacaoPct(g.atual.faturamento, g.anterior.faturamento))} />}
        {d.meta && <Numero rotulo="Meta do mês" valor={reais(d.meta.meta)} detalhe={a?.meta_ate_hoje != null ? `Até hoje: ${formatarReais(a.meta_ate_hoje)}` : undefined} />}
        {a && <Numero rotulo="Previsão de fechamento" valor={reais(a.projecao)}
          detalhe={a.diferenca == null ? 'no ritmo de hoje' : a.diferenca >= 0 ? `${formatarReais(a.diferenca)} acima da meta até hoje` : `${formatarReais(-a.diferenca)} abaixo da meta até hoje`}
          cor={a.diferenca == null ? '' : a.diferenca >= 0 ? 'text-verde' : 'text-erro'} />}
        {g && <Numero rotulo="Pets atendidos" valor={String(g.atual.pets_atendidos)} detalhe={pct(variacaoPct(g.atual.pets_atendidos, g.anterior.pets_atendidos))} />}
        {g && <Numero rotulo="Clientes ativos" valor={String(g.atual.clientes_ativos)} />}
        {g && <Numero rotulo="Média por cliente" valor={reais(g.atual.media_por_cliente)} />}
        {g && <Numero rotulo="A receber" valor={reais(g.atual.em_aberto)} detalhe={g.atual.em_aberto == null ? 'faturas ainda não geradas' : 'faturas em aberto'} />}
        {d.relatorios && <Numero rotulo="Clientes novos" valor={String(d.relatorios.clientes.novos.length)} />}
      </dl>
    </Cartao>
  )
}

function Dinheiro({ d }: { d: Dados }) {
  const f = d.relatorios?.fluxo
  if (!f) return null
  const saidas = [
    { nome: 'Despesas da empresa', valor: f.despesas },
    { nome: 'Gastos das vans', valor: f.gastos_caixa },
    { nome: 'Prestadores', valor: f.prestadores },
    { nome: 'Vales', valor: f.vales },
  ].filter((s) => s.valor > 0)
  return (
    <Cartao titulo="Dinheiro do mês" link={['/admin/despesas', 'Despesas']}>
      <dl className="grid grid-cols-3 gap-3">
        <Numero rotulo="Entrou" valor={formatarReais(f.entradas)} cor="text-verde" />
        <Numero rotulo="Saiu" valor={formatarReais(f.saidas)} cor="text-erro" />
        <Numero rotulo="Saldo" valor={formatarReais(f.saldo)} cor={f.saldo >= 0 ? 'text-verde' : 'text-erro'} />
      </dl>
      <Barras rotulo="Para onde foi o dinheiro" itens={saidas.map((s) => ({ ...s, texto: formatarReais(s.valor) }))} />
    </Cartao>
  )
}

function Contas({ d, hoje }: { d: Dados; hoje: string }) {
  if (!d.contas) return null
  const c = resumoContas(d.contas, hoje)
  const pv = d.previsao
  return (
    <Cartao titulo="Contas e previsão" link={[`/admin/relatorios?mes=${d.mes.slice(0, 7)}&aba=proximo`, 'Ver a previsão']}>
      <dl className="grid grid-cols-2 gap-3">
        <Numero rotulo="Vencidas" valor={String(c.vencidas)} detalhe={formatarReais(c.valorVencidas)} cor={c.vencidas ? 'text-erro' : ''} />
        <Numero rotulo="Vencem em 7 dias" valor={String(c.semana)} detalhe={formatarReais(c.valorSemana)} />
        {pv && <Numero rotulo={`A pagar em ${rotuloMes(pv.mes).split(' ')[0]}`} valor={formatarReais(pv.contas_total)} detalhe="contas ainda não pagas do mês" />}
        {pv && <Numero rotulo={`Faturamento de ${rotuloMes(pv.mes).split(' ')[0]} pela agenda`} valor={formatarReais(pv.faturamento.total)} detalhe="feito + agendado no mês" />}
      </dl>
      <Link className="underline text-sm" to="/admin/despesas?aba=a-pagar">Abrir contas a pagar</Link>
    </Cartao>
  )
}

function Vans({ d }: { d: Dados }) {
  const r = d.relatorios?.resultado
  if (!r?.vans.length) return null
  return (
    <Cartao titulo="Resultado por van">
      <Barras rotulo="Faturamento por van" itens={r.vans.filter((v) => v.ativa || v.faturamento).map((v) => ({
        nome: v.nome, valor: Math.max(v.faturamento, 0), texto: `${formatarReais(v.faturamento)} · resultado ${formatarReais(v.resultado)}`,
      }))} />
    </Cartao>
  )
}

function Servicos({ d }: { d: Dados }) {
  const l = d.relatorios?.procedimentos ?? []
  return (
    <Cartao titulo="O que mais faz">
      <Barras rotulo="Serviços mais feitos" itens={l.slice(0, 6).map((p) => ({ nome: p.servico, valor: p.quantidade, texto: String(p.quantidade) }))} />
    </Cartao>
  )
}

function Regioes({ d }: { d: Dados }) {
  const l = d.painel?.regioes ?? []
  return (
    <Cartao titulo="Bairros mais atendidos">
      <Barras rotulo="Bairros" itens={l.slice(0, 8).map((r) => ({ nome: r.bairro, valor: r.atendimentos, texto: `${r.atendimentos} atend. · ${r.pets} pets` }))} />
    </Cartao>
  )
}

function Semana({ d }: { d: Dados }) {
  const l = d.painel?.semana ?? []
  return (
    <Cartao titulo="Dias mais cheios">
      <Barras rotulo="Pets por dia da semana" itens={l.map((s) => ({ nome: DIAS_SEMANA[s.dia_semana], valor: s.pets, texto: `${s.pets} pets` }))} />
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

const nomeDoMes = (m: string) => { const r = rotuloMes(m); return r.charAt(0).toUpperCase() + r.slice(1) }

export default function Painel() {
  const financeiro = moduloLigado('financeiro', useEmpresa())
  const hoje = hojeSP()
  const [mes, setMes] = useState(inicioMes(hoje))
  const { dados, erro, recarregar } = useCarregar(() => carregarPainel(mes), mes)
  const [hora, setHora] = useState('')
  useEffect(() => {
    if (dados) setHora(new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }))
  }, [dados])
  useEffect(() => {
    const t = setInterval(recarregar, INTERVALO_MS)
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
          <label className="flex flex-col gap-1">
            <span className="text-sm font-semibold">Mês</span>
            <input type="month" className="campo" value={mes.slice(0, 7)} max={hoje.slice(0, 7)}
              onChange={(e) => { if (e.target.value) setMes(`${e.target.value}-01`) }} />
          </label>
          {mes !== inicioMes(hoje) && <button type="button" className="botao-secundario min-h-11" onClick={() => setMes(inicioMes(hoje))}>Este mês</button>}
          <button type="button" className="botao-secundario min-h-11" onClick={recarregar}>Atualizar</button>
          {/* Tata 20/12 (opção A): atalhos na linha do título; "Relatórios ▾" abre este mês e o mês passado */}
          <nav aria-label="Atalhos" className="flex flex-wrap items-end gap-2">
            <details className="relative">
              <summary className="min-h-11 px-1 inline-flex items-center cursor-pointer list-none font-semibold underline">
                Relatórios<span aria-hidden="true">&nbsp;▾</span>
              </summary>
              <div className="absolute right-0 z-20 mt-1 w-56 rounded-xl border border-borda bg-white p-1 shadow-lg flex flex-col">
                <Link className="min-h-11 px-3 rounded-lg inline-flex items-center no-underline hover:bg-fundo"
                  to={`/admin/relatorios?mes=${mes.slice(0, 7)}`}>{nomeDoMes(mes)}</Link>
                <Link className="min-h-11 px-3 rounded-lg inline-flex items-center no-underline hover:bg-fundo"
                  to={`/admin/relatorios?mes=${somarMeses(mes, -1).slice(0, 7)}`}>{nomeDoMes(somarMeses(mes, -1))} (mês anterior)</Link>
              </div>
            </details>
            {financeiro && <Link className="min-h-11 px-1 inline-flex items-center font-semibold underline" to={`/admin/relatorios?mes=${mes.slice(0, 7)}&aba=proximo`}>Previsão</Link>}
          </nav>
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
          {/* Tata 20/12: sem "Destaques"; no lugar, "O mês até agora" */}
          <Mes d={d} />
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {/* Tata 20/12: Pendências à esquerda, da mesma altura da coluna Hoje + Contas e previsão; Avisos à direita */}
            <div className="grid gap-4 md:col-span-2 md:grid-cols-2 content-start">
              <Pendencias d={d} />
              <div className="flex flex-col gap-4">
                {mes === inicioMes(hoje) && <Hoje d={d} />}
                {financeiro && <Contas d={d} hoje={hoje} />}
              </div>
            </div>
            <Avisos d={d} aoVer={recarregar} hoje={hoje} />
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <Dinheiro d={d} />
            <Vans d={d} />
            <Servicos d={d} />
            <Equipe d={d} />
            <Regioes d={d} />
            <Semana d={d} />
          </div>
        </>
      )}
    </main>
  )
}
