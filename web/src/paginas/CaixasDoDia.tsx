import { useCallback, useEffect, useRef, useState } from 'react'
import SeletorDia from '../componentes/SeletorDia'
import Botao from '../componentes/Botao'
import CampoDinheiro from '../componentes/CampoDinheiro'
import ListaBusca from '../componentes/ListaBusca'
import { Link } from 'react-router'
import { confirmarPagamento, listarAConferir, type PagamentoAConferir } from '../dados/fatura'
import {
  apagarLancamentoCaixa, assinarCaixas, carregarCaixasDoDia, fecharCaixa, lancarDinheiroCarlos, lancarNoCaixa, linkFoto, listasLancamentoCarlos,
  notaGastoCaixa, reabrirCaixa, type CaixaAdmin, type MovimentoAdmin, type Opcao,
} from '../dados/caixa'
import { listarClientesAtivos, type ClienteOpcao } from '../dados/planejamento'
import { detalheCliente } from '../lib/planejamento'
import { SUPRIMENTO, ehEntrada, saldo } from '../lib/caixa'
import { formatarReais } from '../lib/formatos'
import { somarDiasData } from '../lib/pontoAdmin'
import { useAtualizar } from '../lib/useAtualizar'
import { hojeSP, horaCurta } from '../lib/van'
import AvisosDoAssunto from '../componentes/AvisosDoAssunto'

/** Até quantos dias à frente o suprimento pode ser lançado (Tata 21/12); o banco confere o mesmo limite. */
const DIAS_SUPRIMENTO = 7

/** "Suprimento" (U12; nome da U17): dinheiro que a empresa coloca na van; soma no caixa, fora do resultado e do fluxo de caixa. */
function CarlosDeixou({ vanId, data, aoMudar, onFechar }: { vanId: string; data: string; aoMudar: () => void; onFechar: () => void }) {
  // id gerado ao abrir o formulário: clique repetido em "Lançar" não duplica
  const [id, setId] = useState<string>(() => crypto.randomUUID())
  const [valor, setValor] = useState<number | null>(null)
  const [obs, setObs] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  // lançamento diferente (outro valor, observação ou dia) = id novo; senão o banco responde "repetido" e o novo some
  const novoId = () => setId(crypto.randomUUID())
  useEffect(() => { setId(crypto.randomUUID()) }, [data])

  async function lancar() {
    if (!valor || valor <= 0) { setErro('Digite o valor.'); return }
    setErro(null)
    setSalvando(true)
    try {
      await lancarDinheiroCarlos(id, vanId, data, valor, obs.trim() || null)
      onFechar()
      aoMudar()
    } catch (e) {
      setErro((e as Error).message)
    } finally {
      setSalvando(false)
    }
  }
  return (
    <div role="group" aria-label={SUPRIMENTO} className="flex flex-col gap-2 border-t border-borda pt-3">
      <p className="font-semibold">Dinheiro que a empresa coloca no caixa da van (soma no caixa; não é recebimento de cliente)</p>
      <CampoDinheiro rotulo="Valor" valor={valor} onChange={(v) => { setValor(v); novoId() }} />
      <label className="flex flex-col gap-1">
        <span className="font-semibold">Observação (opcional)</span>
        <input className="campo" maxLength={300} value={obs} onChange={(e) => { setObs(e.target.value); novoId() }} />
      </label>
      <div className="flex gap-2">
        <Botao disabled={salvando} onClick={() => void lancar()}>Lançar</Botao>
        <Botao variante="voltar" onClick={onFechar}>Voltar</Botao>
      </div>
      {erro && <p role="alert" className="text-erro">{erro}</p>}
    </div>
  )
}

type Lancamento = TipoLanc | 'suprimento'

/** U103 (prévia aprovada 22/12): tudo que lança fica num "Lançar ▾" igual em todas as vans. */
function MenuLancar({ vanNome, tipos, onEscolher }: { vanNome: string; tipos: Lancamento[]; onEscolher: (t: Lancamento) => void }) {
  const [aberto, setAberto] = useState(false)
  if (!tipos.length) return null
  return (
    <div className="relative">
      <Botao variante="secundario" aria-expanded={aberto} aria-label={`Lançar na ${vanNome}`} onClick={() => setAberto((a) => !a)}>
        Lançar {aberto ? '▴' : '▾'}
      </Botao>
      {aberto && (
        <div role="menu" className="absolute left-0 bottom-full z-30 mb-1 w-48 bg-white border border-borda rounded-xl shadow-lg py-1">
          {tipos.map((t) => (
            <button key={t} type="button" role="menuitem" aria-label={`${t === 'suprimento' ? SUPRIMENTO : ROTULO_TIPO[t]} na ${vanNome}`}
              className="block w-full min-h-11 px-4 text-left hover:bg-fundo" onClick={() => { setAberto(false); onEscolher(t) }}>
              {t === 'suprimento' ? SUPRIMENTO : ROTULO_TIPO[t]}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

/** "⋯" da linha do movimento: ações raras (Apagar pede confirmação). */
function MaisDaLinha({ rotulo, acoes }: { rotulo: string; acoes: { nome: string; fazer: () => void }[] }) {
  const [aberto, setAberto] = useState(false)
  if (!acoes.length) return <span className="inline-block w-11" />
  return (
    <span className="relative inline-block">
      <button type="button" aria-label={`Mais: ${rotulo}`} aria-expanded={aberto} onClick={() => setAberto((a) => !a)}
        className="min-h-11 min-w-11 rounded-lg hover:bg-fundo text-lg">⋯</button>
      {aberto && (
        <span role="menu" className="absolute right-0 top-full z-30 mt-1 w-40 bg-white border border-borda rounded-xl shadow-lg py-1 block">
          {acoes.map((a) => (
            <button key={a.nome} type="button" role="menuitem" aria-label={`${a.nome} ${rotulo}`}
              className="block w-full min-h-11 px-4 text-left text-erro hover:bg-fundo" onClick={() => { setAberto(false); a.fazer() }}>
              {a.nome}
            </button>
          ))}
        </span>
      )}
    </span>
  )
}

/** Listas do formulário "Lançar" (U68), carregadas uma vez na tela. */
type Listas = { categorias: Opcao[]; pessoas: Opcao[]; clientes: ClienteOpcao[] }
type TipoLanc = 'gasto' | 'recebimento' | 'vale'
const ROTULO_TIPO: Record<TipoLanc, string> = { gasto: 'Gasto', recebimento: 'Recebimento', vale: 'Vale' }

/**
 * U68 (Thábata 15/12): o Carlos lança gasto, recebimento ou vale no caixa de qualquer van e dia até hoje, para
 * passar para o app os dias que já passaram. Recebimento já entra conferido; vale desconta na semana de pagamento.
 */
function LancarPeloCarlos({ vanId, vanNome, data, listas, aoMudar, tipo, onFechar }: {
  vanId: string; vanNome: string; data: string; listas: Listas | null; aoMudar: () => void; tipo: TipoLanc; onFechar: () => void
}) {
  // id gerado ao abrir o formulário: clique repetido em "Lançar" não duplica
  const [id, setId] = useState<string>(() => crypto.randomUUID())
  const [valor, setValor] = useState<number | null>(null)
  const [categoria, setCategoria] = useState<string | null>(null)
  const [cliente, setCliente] = useState<string | null>(null)
  const [de, setDe] = useState<'avulso' | 'fatura'>('fatura')
  const [pessoa, setPessoa] = useState<string | null>(null)
  const [obs, setObs] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  // lançamento diferente (outro valor, pessoa, dia...) = id novo; senão o banco responde "repetido" e o novo some
  const mudou = () => setId(crypto.randomUUID())
  async function lancar() {
    if (!valor || valor <= 0) { setErro('Digite o valor.'); return }
    if (tipo === 'gasto' && !categoria) { setErro('Escolha a categoria.'); return }
    if (tipo === 'recebimento' && !cliente) { setErro('Escolha o cliente.'); return }
    if (tipo === 'vale' && !pessoa) { setErro('Escolha a pessoa.'); return }
    setErro(null)
    setSalvando(true)
    try {
      const l = tipo === 'gasto' ? { tipo, categoria: categoria! }
        : tipo === 'recebimento' ? { tipo, cliente: cliente!, de }
        : { tipo, prestador: pessoa! }
      await lancarNoCaixa(id, vanId, data, valor, l, obs.trim() || null)
      onFechar()
      aoMudar()
    } catch (e) {
      setErro((e as Error).message)
    } finally {
      setSalvando(false)
    }
  }

  return (
    <div role="group" aria-label={`${ROTULO_TIPO[tipo]} pelo Carlos`} className="flex flex-col gap-2 border-t border-borda pt-3">
      <p className="font-semibold">{ROTULO_TIPO[tipo]} na {vanNome}</p>
      {!listas && <p className="text-suave">Carregando listas…</p>}
      {tipo === 'gasto' && listas && (
        <ListaBusca rotulo="Categoria" opcoes={listas.categorias.map((c) => ({ valor: c.id, rotulo: c.nome }))}
          valor={categoria} onChange={(v) => { setCategoria(v); mudou() }} obrigatorio />
      )}
      {tipo === 'recebimento' && listas && (
        <>
          <ListaBusca rotulo="Cliente" obrigatorio valor={cliente} onChange={(v) => { setCliente(v); mudou() }}
            opcoes={listas.clientes.map((c) => ({ valor: c.id, rotulo: c.nome, detalhe: detalheCliente(c) }))} />
          <fieldset className="flex flex-wrap gap-4">
            <legend className="font-semibold">Pagamento</legend>
            <label className="min-h-11 flex items-center gap-2">
              <input type="radio" name={`de-${vanId}`} checked={de === 'fatura'} onChange={() => { setDe('fatura'); mudou() }} /> da fatura
            </label>
            <label className="min-h-11 flex items-center gap-2">
              <input type="radio" name={`de-${vanId}`} checked={de === 'avulso'} onChange={() => { setDe('avulso'); mudou() }} /> do dia (avulso)
            </label>
          </fieldset>
        </>
      )}
      {tipo === 'vale' && listas && (
        <ListaBusca rotulo="Pessoa" opcoes={listas.pessoas.map((p) => ({ valor: p.id, rotulo: p.nome }))}
          valor={pessoa} onChange={(v) => { setPessoa(v); mudou() }} obrigatorio />
      )}
      <CampoDinheiro rotulo="Valor" valor={valor} onChange={(v) => { setValor(v); mudou() }} />
      <label className="flex flex-col gap-1">
        <span className="font-semibold">Observação (opcional)</span>
        <input className="campo" maxLength={300} value={obs} onChange={(e) => { setObs(e.target.value); mudou() }} />
      </label>
      <div className="flex gap-2">
        <Botao disabled={salvando || !listas} onClick={() => void lancar()}>Lançar</Botao>
        <Botao variante="voltar" onClick={onFechar}>Voltar</Botao>
      </div>
      {erro && <p role="alert" className="text-erro">{erro}</p>}
    </div>
  )
}

function CaixaDaVan({ c, data, listas, aoMudar }: { c: CaixaAdmin; data: string; listas: Listas | null; aoMudar: () => void }) {
  const [reposicao, setReposicao] = useState<number | null>(null)
  const [obs, setObs] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [fechando, setFechando] = useState(false)
  const [reabrindo, setReabrindo] = useState(false)
  const [motivo, setMotivo] = useState('')
  // U18: com diferença da equipe, o Carlos fecha com o que ela contou (o dinheiro que está na van) ou com o calculado
  const [usarContado, setUsarContado] = useState(true)

  // dia que ainda não chegou (Thábata 21/12: o Carlos planeja na véspera): só suprimento (gasto, recebimento, vale e fechamento esperam o dia)
  const futuro = data > hojeSP()
  const longe = data > somarDiasData(hojeSP(), DIAS_SUPRIMENTO)
  const [lancando, setLancando] = useState<Lancamento | null>(null)
  useEffect(() => { setLancando(null) }, [data])
  const tiposLanc: Lancamento[] = [...(futuro ? [] : (['gasto', 'recebimento', 'vale'] as const)), ...(longe ? [] : (['suprimento'] as const))]
  const areaLancar = lancando === null
    ? <MenuLancar vanNome={c.vanNome} tipos={tiposLanc} onEscolher={setLancando} />
    : lancando === 'suprimento'
      ? <CarlosDeixou vanId={c.vanId} data={data} aoMudar={aoMudar} onFechar={() => setLancando(null)} />
      : <LancarPeloCarlos key={lancando} tipo={lancando} vanId={c.vanId} vanNome={c.vanNome} data={data} listas={listas} aoMudar={aoMudar}
          onFechar={() => setLancando(null)} />

  if (!c.caixa) {
    return (
      <section aria-label={c.vanNome} className="rounded-2xl border border-borda bg-white p-4">
        <h2 className="text-xl font-bold">{c.vanNome}</h2>
        <p className="text-suave">{longe ? `Suprimento só até ${DIAS_SUPRIMENTO} dias à frente.` : futuro ? 'Este dia ainda não chegou; já dá para deixar o suprimento.' : 'Caixa não aberto neste dia.'}</p>
        <div key="lancar" className="mt-2 flex flex-col gap-2">{areaLancar}</div>
      </section>
    )
  }
  const cx = c.caixa
  const noCaixa = c.movimentos.filter((m) => !m.aposFechamento)
  const depois = c.movimentos.filter((m) => m.aposFechamento)
  const calculado = saldo(cx.saldo_inicial, noCaixa)
  const soma = (t: string) => noCaixa.filter((m) => m.tipo === t).reduce((s, m) => s + m.valor, 0)
  // U17: a equipe confirma no fim do dia que o dinheiro bate; o Carlos revisa aqui
  const conferencia = (() => {
    if (!cx.equipe_conferiu_em || cx.equipe_contado === null || cx.equipe_saldo_calculado === null) {
      return { texto: 'Equipe ainda não conferiu o caixa', diferente: false }
    }
    const dif = cx.equipe_contado - cx.equipe_saldo_calculado
    if (Math.abs(dif) < 0.005) return { texto: `Equipe conferiu às ${horaCurta(cx.equipe_conferiu_em)}: bateu (${formatarReais(cx.equipe_contado)})`, diferente: false }
    return {
      texto: `Equipe conferiu às ${horaCurta(cx.equipe_conferiu_em)}: contou ${formatarReais(cx.equipe_contado)}, calculado ${formatarReais(cx.equipe_saldo_calculado)} (${dif > 0 ? 'sobra' : 'falta'} de ${formatarReais(Math.abs(dif))})`,
      diferente: true,
    }
  })()

  async function verFoto(caminho: string) {
    try {
      window.open(await linkFoto(caminho), '_blank', 'noopener')
    } catch (e) {
      setErro((e as Error).message)
    }
  }

  async function fechar() {
    setErro(null)
    try {
      // D-044: sem pedir o dinheiro contado; o banco guarda o saldo calculado por ele
      const contado = conferencia.diferente && usarContado ? cx.equipe_contado : null
      await fecharCaixa(cx.id, contado, reposicao ?? 0, obs.trim() || null)
      setFechando(false)
      aoMudar()
    } catch (e) {
      setErro((e as Error).message)
    }
  }

  async function reabrir() {
    setErro(null)
    try {
      await reabrirCaixa(cx.id, motivo.trim() || 'Reaberto pelo administrador')
      setReabrindo(false)
      setMotivo('')
      aoMudar()
    } catch (e) {
      setErro((e as Error).message)
    }
  }

  async function apagar(m: MovimentoAdmin) {
    if (!window.confirm(`Apagar ${m.descricao} de ${formatarReais(m.valor)}?`)) return
    setErro(null)
    try {
      await apagarLancamentoCaixa(m.id)
      aoMudar()
    } catch (e) {
      setErro((e as Error).message)
    }
  }

  async function nota(m: MovimentoAdmin) {
    const nf = window.prompt('Número da nota (deixe vazio para tirar)', m.nf ?? '')
    if (nf === null) return
    setErro(null)
    try {
      await notaGastoCaixa(m.id, nf)
      aoMudar()
    } catch (e) {
      setErro((e as Error).message)
    }
  }

  // U103: movimentos em tabela (como em Relatórios); Cupom e Nota como links; Apagar no ⋯
  const linha = (m: MovimentoAdmin) => (
    <tr key={m.id} className="border-t border-borda align-top">
      <td className="py-2 pr-2 whitespace-nowrap text-suave">{horaCurta(m.hora)}</td>
      <td className="py-2 pr-2">
        <span>{m.descricao}</span>
        <span className="flex flex-wrap gap-x-3 text-sm">
          {m.foto && <button type="button" className="min-h-11 underline font-semibold" onClick={() => void verFoto(m.foto!)}>Cupom</button>}
          {m.tipo === 'gasto' && (
            <button type="button" className="min-h-11 underline font-semibold" aria-label={`Nota de ${m.descricao}`} onClick={() => void nota(m)}>
              {m.nf ? `Nota ${m.nf}` : '+ Nota'}
            </button>
          )}
          {m.tipo === 'gasto' && !m.nf && !m.foto && <span className="min-h-11 inline-flex items-center text-suave">sem comprovante (não vai para o contador)</span>}
        </span>
      </td>
      <td className={`py-2 pl-2 text-right font-bold whitespace-nowrap ${ehEntrada(m.tipo) ? '' : 'text-erro'}`}>
        {ehEntrada(m.tipo) ? '+' : '−'} {formatarReais(m.valor)}
      </td>
      <td className="py-1 pl-1 text-right w-12">
        <MaisDaLinha rotulo={m.descricao}
          acoes={!cx.fechado_em && m.tipo !== 'vale' ? [{ nome: 'Apagar', fazer: () => void apagar(m) }] : []} />
      </td>
    </tr>
  )
  const tabela = (lista: MovimentoAdmin[], rotulo: string) => (
    <div className="overflow-x-auto rolagem">
      <table className="w-full border-collapse" aria-label={rotulo}>
        <thead>
          <tr className="text-left text-sm text-suave">
            <th className="py-1 pr-2 font-semibold">Hora</th>
            <th className="py-1 pr-2 font-semibold">O quê</th>
            <th className="py-1 pl-2 text-right font-semibold">Valor</th>
            <th className="w-12" />
          </tr>
        </thead>
        <tbody>
          {lista.map(linha)}
          {lista.length === 0 && <tr><td colSpan={4} className="py-2 text-suave">Nenhum movimento.</td></tr>}
        </tbody>
      </table>
    </div>
  )
  // o saldo vem do último caixa da van, que pode ser de vários dias antes
  const sobrou = c.diaAnterior ? `Sobrou de ${c.diaAnterior.slice(8, 10)}/${c.diaAnterior.slice(5, 7)}` : 'Saldo inicial'
  const aFechar = conferencia.diferente && usarContado && cx.equipe_contado !== null ? cx.equipe_contado : Math.max(calculado, 0)
  const resumo: [string, number][] = [
    [`${sobrou}${futuro ? ' (até agora)' : ''}`, cx.saldo_inicial],
    ['Recebido', soma('recebimento')],
    ['Gasto', soma('gasto')],
    ['Vales', soma('vale')],
    ...(soma('dinheiro_carlos') > 0 ? [[SUPRIMENTO, soma('dinheiro_carlos')] as [string, number]] : []),
  ]

  return (
    <section aria-label={c.vanNome} className="rounded-2xl border border-borda bg-white p-4 flex flex-col gap-3">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <h2 className="text-xl font-bold">{c.vanNome}</h2>
        <p className="text-right">
          <span className="block font-titulo text-3xl font-bold" aria-label={`Saldo calculado: ${formatarReais(calculado)}`}>{formatarReais(calculado)}</span>
          <span className="text-sm text-suave">{cx.fechado_em ? 'fechado e conferido' : 'saldo calculado'}</span>
        </p>
      </div>
      <dl className="grid grid-cols-2 sm:grid-cols-4 gap-2" aria-label={`Resumo da ${c.vanNome}`}>
        {resumo.map(([rotulo, valor]) => (
          <div key={rotulo} className="rounded-xl bg-fundo px-3 py-2">
            <dt className="text-sm text-suave">{rotulo}</dt>
            <dd className="font-semibold">{formatarReais(valor)}</dd>
          </div>
        ))}
      </dl>
      {tabela(noCaixa, `Movimentos da ${c.vanNome}`)}
      {depois.length > 0 && (
        <div aria-label="Depois do fechamento" role="group" className="rounded-xl border border-erro p-3">
          <p className="font-bold text-erro">Depois do fechamento ({depois.length}) · fora do saldo conferido</p>
          <p className="text-sm text-suave">Chegaram com o caixa já fechado. Reabra o caixa para que entrem na conta.</p>
          {tabela(depois, 'Movimentos depois do fechamento')}
        </div>
      )}
      {!futuro && <p className={`text-sm font-semibold ${conferencia.diferente ? 'text-erro' : ''}`}>{conferencia.texto}</p>}
      {cx.reaberto_em && (
        <p className="text-sm text-suave">Reaberto às {horaCurta(cx.reaberto_em)}{cx.motivo_reabertura ? ` · ${cx.motivo_reabertura}` : ''}</p>
      )}

      {/* mesma chave do quadro "caixa não aberto": se a van abrir o caixa agora, o que está sendo digitado continua */}
      {lancando !== null && !cx.fechado_em && !(fechando && !futuro) && <div key="lancar" className="flex flex-col gap-2">{areaLancar}</div>}
      {cx.fechado_em ? (
        <p role="status" className="rounded-xl bg-verde-fundo p-3 text-verde font-semibold">
          Fechado · saldo {formatarReais(cx.saldo_conferido ?? 0)}
          {cx.saldo_calculado !== null && cx.saldo_conferido !== null && cx.saldo_calculado !== cx.saldo_conferido
            ? ` (diferença de ${formatarReais(cx.saldo_conferido - cx.saldo_calculado)})` : ''}
          {cx.reposicao ? ` · repôs ${formatarReais(cx.reposicao)} · o próximo caixa começa com ${formatarReais((cx.saldo_conferido ?? 0) + cx.reposicao)}` : ''}
          {cx.observacao ? ` · ${cx.observacao}` : ''}
        </p>
      ) : null}
      {cx.fechado_em ? (reabrindo ? (
        <div className="flex flex-col gap-2 border-t border-borda pt-3">
          <label className="flex flex-col gap-1">
            <span className="font-semibold">Motivo para reabrir (opcional)</span>
            <input className="campo" value={motivo} onChange={(e) => setMotivo(e.target.value)} />
          </label>
          <div className="flex gap-2">
            <Botao onClick={() => void reabrir()}>Reabrir o caixa</Botao>
            <Botao variante="voltar" onClick={() => { setReabrindo(false); setErro(null) }}>Voltar</Botao>
          </div>
        </div>
      ) : (
        <Botao variante="secundario" className="self-start" onClick={() => setReabrindo(true)}>Reabrir</Botao>
      )) : fechando && !futuro ? (
        <div className="flex flex-col gap-2 border-t border-borda pt-3">
          {conferencia.diferente && cx.equipe_contado !== null ? (
            <label className="min-h-11 flex items-center gap-2">
              <input type="checkbox" checked={usarContado} onChange={(e) => setUsarContado(e.target.checked)} />
              <span>Fechar com o que a equipe contou: {formatarReais(cx.equipe_contado)} (desmarcado: calculado {formatarReais(calculado)})</span>
            </label>
          ) : (
            <p className="font-semibold">Fecha com o saldo calculado: {formatarReais(calculado)}</p>
          )}
          <CampoDinheiro rotulo="Reposição da emergência" valor={reposicao} onChange={setReposicao} />
          {cx.reposicao ? (
            <p className="text-sm text-suave">
              Antes de reabrir, a reposição era de {formatarReais(cx.reposicao)}. Preencha de novo só se esse dinheiro não foi lançado como suprimento.
            </p>
          ) : null}
          <p className="text-sm font-semibold">O próximo caixa começa com {formatarReais(aFechar + (reposicao ?? 0))}</p>
          <label className="flex flex-col gap-1">
            <span className="font-semibold">Observação</span>
            <input className="campo" value={obs} onChange={(e) => setObs(e.target.value)} />
          </label>
          <div className="flex gap-2">
            <Botao onClick={() => void fechar()}>Fechar o caixa do dia</Botao>
            <Botao variante="voltar" onClick={() => setFechando(false)}>Voltar</Botao>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2">
          {lancando === null ? areaLancar : <span />}
          {!futuro && <Botao onClick={() => { setReposicao(null); setObs(cx.observacao ?? ''); setFechando(true) }}>Conferir e fechar</Botao>}
        </div>
      )}
      {erro && <p role="alert" className="text-erro">{erro}</p>}
    </section>
  )
}

/** Recebimentos da van que viraram pagamento e esperam o Carlos conferir (T50) */
function AConferir({ versao }: { versao: number }) {
  const [lista, setLista] = useState<PagamentoAConferir[] | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const carregar = useCallback(async () => {
    try { setLista(await listarAConferir()); setErro(null) } catch (e) { setErro((e as Error).message) }
  }, [])
  useEffect(() => { void carregar() }, [carregar, versao])
  async function confirmar(id: string) {
    try { await confirmarPagamento(id); await carregar() } catch (e) { setErro((e as Error).message) }
  }
  if (!erro && (!lista || lista.length === 0)) return null
  return (
    <section aria-label="Recebimentos a conferir" className="rounded-2xl border-2 border-amarelo bg-white p-4 flex flex-col gap-2">
      <h2 className="text-xl font-bold">A conferir</h2>
      {erro && <p role="alert" className="text-erro">{erro}</p>}
      <ul className="flex flex-col gap-2">
        {lista?.map((p) => (
          <li key={p.id} className="flex flex-wrap items-center justify-between gap-2">
            <span>
              <Link className="underline" to={`/admin/faturas/${p.faturaId}`}>{p.cliente}</Link>
              {' '}· {formatarReais(p.valor)} · {p.data.slice(8, 10)}/{p.data.slice(5, 7)}{p.obs ? ` · ${p.obs}` : ''}
            </span>
            <Botao onClick={() => void confirmar(p.id)} aria-label={`Confirmar ${formatarReais(p.valor)} de ${p.cliente}`}>Confirmar</Botao>
          </li>
        ))}
      </ul>
    </section>
  )
}

export default function CaixasDoDia() {
  const [data, setData] = useState(() => hojeSP())
  const [caixas, setCaixas] = useState<CaixaAdmin[] | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [listas, setListas] = useState<Listas | null>(null)
  const [versao, setVersao] = useState(0)
  const dataRef = useRef(data)
  useEffect(() => { dataRef.current = data })
  useEffect(() => {
    Promise.all([listasLancamentoCarlos(), listarClientesAtivos()])
      .then(([l, clientes]) => setListas({ ...l, clientes }))
      .catch((e) => setErro((e as Error).message))
  }, [])
  const carregar = useCallback(async () => {
    try {
      const lidas = await carregarCaixasDoDia(data)
      if (dataRef.current !== data) return // trocou de dia enquanto carregava
      setCaixas(lidas)
      setErro(null)
    } catch (e) {
      setErro((e as Error).message)
    }
  }, [data])
  useEffect(() => { void carregar() }, [carregar])
  // a van abriu o caixa, lançou ou conferiu: a tela mostra sem precisar recarregar
  const atualizar = useCallback(() => { void carregar(); setVersao((v) => v + 1) }, [carregar])
  useEffect(() => assinarCaixas(atualizar), [atualizar])
  useAtualizar(atualizar)

  return (
    <main className="p-4 sm:p-6 flex flex-col gap-4 max-w-3xl lg:max-w-7xl w-full mx-auto">
      <div className="flex flex-wrap items-end gap-3">
        <h1 className="font-titulo font-bold text-3xl uppercase">Caixa das vans</h1>
        <SeletorDia dia={data} onTrocar={setData} />
      </div>
      {erro && <p role="alert" className="text-erro font-semibold">{erro}</p>}
      <AvisosDoAssunto assunto="caixa" />
      <AConferir versao={versao} />
      <div className="flex flex-col gap-4 lg:grid lg:grid-cols-2 2xl:grid-cols-3 lg:items-start">
        {caixas?.map((c) => <CaixaDaVan key={c.vanId} c={c} data={data} listas={listas} aoMudar={() => void carregar()} />)}
      </div>
    </main>
  )
}
