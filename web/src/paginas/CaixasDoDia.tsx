import { useCallback, useEffect, useState } from 'react'
import Botao from '../componentes/Botao'
import CampoDinheiro from '../componentes/CampoDinheiro'
import ListaBusca from '../componentes/ListaBusca'
import { Link } from 'react-router'
import { confirmarPagamento, listarAConferir, type PagamentoAConferir } from '../dados/fatura'
import {
  apagarLancamentoCaixa, carregarCaixasDoDia, fecharCaixa, lancarDinheiroCarlos, lancarNoCaixa, linkFoto, listasLancamentoCarlos,
  notaGastoCaixa, reabrirCaixa, type CaixaAdmin, type MovimentoAdmin, type Opcao,
} from '../dados/caixa'
import { listarClientesAtivos, type ClienteOpcao } from '../dados/planejamento'
import { detalheCliente } from '../lib/planejamento'
import { SUPRIMENTO, ehEntrada, saldo } from '../lib/caixa'
import { formatarReais } from '../lib/formatos'
import { somarDiasData } from '../lib/pontoAdmin'
import { hojeSP, horaCurta } from '../lib/van'
import AvisosDoAssunto from '../componentes/AvisosDoAssunto'

const diaMes = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`

/** "Suprimento" (U12; nome da U17): dinheiro que a empresa coloca na van; soma no caixa, fora do resultado e do fluxo de caixa. */
function CarlosDeixou({ vanId, vanNome, data, diaInicial = data, aoMudar }: {
  vanId: string; vanNome: string; data: string; diaInicial?: string; aoMudar: () => void
}) {
  // Thábata 21/12: o Carlos planeja na véspera, então o suprimento aceita dia que ainda não chegou
  const [dia, setDia] = useState(diaInicial)
  const [lancado, setLancado] = useState<string | null>(null)
  // id gerado ao abrir o formulário: clique repetido em "Lançar" não duplica
  const [id, setId] = useState<string | null>(null)
  const [valor, setValor] = useState<number | null>(null)
  const [obs, setObs] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  // lançamento diferente (outro valor, observação ou dia) = id novo; senão o banco responde "repetido" e o novo some
  const novoId = () => setId((atual) => (atual ? crypto.randomUUID() : atual))
  useEffect(() => { setDia(diaInicial); setLancado(null); novoId() }, [data, diaInicial])

  if (!id) {
    return (
      <>
        <Botao variante="secundario" className="self-start" aria-label={`Suprimento na ${vanNome}`}
          onClick={() => { setId(crypto.randomUUID()); setDia(diaInicial); setValor(null); setObs(''); setErro(null); setLancado(null) }}>
          + {SUPRIMENTO}
        </Botao>
        {lancado && <p role="status" className="text-sm font-semibold text-verde">{lancado}</p>}
      </>
    )
  }
  async function lancar() {
    if (!id) return
    if (!valor || valor <= 0) { setErro('Digite o valor.'); return }
    setErro(null)
    setSalvando(true)
    try {
      await lancarDinheiroCarlos(id, vanId, dia, valor, obs.trim() || null)
      // em outro dia, o lançamento não aparece neste cartão: diz para onde foi
      if (dia !== data) setLancado(`${SUPRIMENTO} de ${formatarReais(valor)} lançado no dia ${diaMes(dia)}.`)
      setId(null)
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
      <label className="flex flex-col gap-1">
        <span className="font-semibold">Dia</span>
        <input type="date" className="campo" value={dia} max={somarDiasData(hojeSP(), 60)}
          onChange={(e) => { if (e.target.value) { setDia(e.target.value); novoId() } }} />
      </label>
      <CampoDinheiro rotulo="Valor" valor={valor} onChange={(v) => { setValor(v); novoId() }} />
      <label className="flex flex-col gap-1">
        <span className="font-semibold">Observação (opcional)</span>
        <input className="campo" maxLength={300} value={obs} onChange={(e) => { setObs(e.target.value); novoId() }} />
      </label>
      <div className="flex gap-2">
        <Botao disabled={salvando} onClick={() => void lancar()}>Lançar</Botao>
        <Botao variante="secundario" onClick={() => setId(null)}>Voltar</Botao>
      </div>
      {erro && <p role="alert" className="text-erro">{erro}</p>}
    </div>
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
function LancarPeloCarlos({ vanId, vanNome, data, listas, aoMudar }: {
  vanId: string; vanNome: string; data: string; listas: Listas | null; aoMudar: () => void
}) {
  const [tipo, setTipo] = useState<TipoLanc | null>(null)
  // id gerado ao abrir o formulário: clique repetido em "Lançar" não duplica
  const [id, setId] = useState<string>('')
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
  useEffect(() => { setTipo(null) }, [data])

  function abrir(t: TipoLanc) {
    setTipo(t); setId(crypto.randomUUID()); setValor(null); setCategoria(null); setCliente(null); setDe('fatura')
    setPessoa(null); setObs(''); setErro(null)
  }

  if (!tipo) {
    return (
      <div className="flex flex-wrap gap-2" role="group" aria-label={`Lançar na ${vanNome}`}>
        {(Object.keys(ROTULO_TIPO) as TipoLanc[]).map((t) => (
          <Botao key={t} variante="secundario" onClick={() => abrir(t)} aria-label={`${ROTULO_TIPO[t]} na ${vanNome}`}>
            + {ROTULO_TIPO[t]}
          </Botao>
        ))}
      </div>
    )
  }

  async function lancar() {
    if (!tipo) return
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
      setTipo(null)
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
        <Botao variante="secundario" onClick={() => setTipo(null)}>Voltar</Botao>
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

  // dia que ainda não chegou: só suprimento (gasto, recebimento, vale e fechamento esperam o dia)
  const futuro = data > hojeSP()

  if (!c.caixa) {
    return (
      <section aria-label={c.vanNome} className="rounded-2xl border border-borda bg-white p-4">
        <h2 className="text-xl font-bold">{c.vanNome}</h2>
        <p className="text-suave">{futuro ? 'Este dia ainda não chegou; já dá para deixar o suprimento.' : 'Caixa não aberto neste dia.'}</p>
        <div className="flex flex-col gap-2">
          {!futuro && <LancarPeloCarlos vanId={c.vanId} vanNome={c.vanNome} data={data} listas={listas} aoMudar={aoMudar} />}
          <CarlosDeixou vanId={c.vanId} vanNome={c.vanNome} data={data} aoMudar={aoMudar} />
        </div>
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

  const linha = (m: MovimentoAdmin) => (
    <li key={m.id} className="py-2 flex items-center justify-between gap-2">
      <div>
        <p>{m.descricao}</p>
        <p className="text-sm text-suave">{horaCurta(m.hora)}
          {m.tipo === 'gasto' && (m.nf ? ` · nota ${m.nf}` : !m.foto ? ' · sem comprovante (não vai para o contador)' : '')}</p>
      </div>
      <div className="flex items-center gap-2">
        {m.foto && <Botao variante="secundario" className="text-sm" onClick={() => void verFoto(m.foto!)}>Ver cupom</Botao>}
        {m.tipo === 'gasto' && (
          <Botao variante="secundario" className="text-sm" aria-label={`Nota de ${m.descricao}`} onClick={() => void nota(m)}>
            {m.nf ? 'Nota' : '+ Nota'}</Botao>
        )}
        {!cx.fechado_em && m.tipo !== 'vale' && (
          <Botao variante="discreto" className="min-w-24" aria-label={`Apagar ${m.descricao}`}
            onClick={() => void apagar(m)}>Apagar</Botao>
        )}
        <span className={`font-bold whitespace-nowrap ${ehEntrada(m.tipo) ? '' : 'text-erro'}`}>
          {ehEntrada(m.tipo) ? '+' : '−'} {formatarReais(m.valor)}
        </span>
      </div>
    </li>
  )

  return (
    <section aria-label={c.vanNome} className="rounded-2xl border border-borda bg-white p-4 flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-xl font-bold">{c.vanNome}</h2>
        <p className="font-bold">Saldo calculado: {formatarReais(calculado)}</p>
      </div>
      <p className="text-sm text-suave">
        Sobrou do dia anterior{futuro ? ' (até agora)' : ''} {formatarReais(cx.saldo_inicial)}
        {soma('dinheiro_carlos') > 0 ? ` · suprimento ${formatarReais(soma('dinheiro_carlos'))}` : ''} · recebido {formatarReais(soma('recebimento'))} · gasto {formatarReais(soma('gasto'))} · vales {formatarReais(soma('vale'))}
      </p>
      <ul className="flex flex-col divide-y divide-borda">
        {noCaixa.map(linha)}
        {noCaixa.length === 0 && <li className="py-2 text-suave">Nenhum movimento.</li>}
      </ul>
      {depois.length > 0 && (
        <div aria-label="Depois do fechamento" role="group" className="rounded-xl border border-erro p-3">
          <p className="font-bold text-erro">Depois do fechamento ({depois.length}) · fora do saldo conferido</p>
          <p className="text-sm text-suave">Chegaram com o caixa já fechado. Reabra o caixa para que entrem na conta.</p>
          <ul className="flex flex-col divide-y divide-borda">{depois.map(linha)}</ul>
        </div>
      )}
      {!futuro && <p className={`text-sm font-semibold ${conferencia.diferente ? 'text-erro' : ''}`}>{conferencia.texto}</p>}
      {cx.reaberto_em && (
        <p className="text-sm text-suave">Reaberto às {horaCurta(cx.reaberto_em)}{cx.motivo_reabertura ? ` · ${cx.motivo_reabertura}` : ''}</p>
      )}

      {cx.fechado_em ? (
        <p role="status" className="rounded-xl bg-verde-fundo p-3 text-verde font-semibold">
          Fechado · saldo {formatarReais(cx.saldo_conferido ?? 0)}
          {cx.saldo_calculado !== null && cx.saldo_conferido !== null && cx.saldo_calculado !== cx.saldo_conferido
            ? ` (diferença de ${formatarReais(cx.saldo_conferido - cx.saldo_calculado)})` : ''}
          {cx.reposicao ? ` · repôs ${formatarReais(cx.reposicao)}` : ''}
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
            <Botao variante="secundario" onClick={() => { setReabrindo(false); setErro(null) }}>Voltar</Botao>
          </div>
        </div>
      ) : (
        <>
          <Botao variante="secundario" className="self-start" onClick={() => setReabrindo(true)}>Reabrir</Botao>
          {/* caixa de hoje já fechado (a equipe fecha quando bate): o suprimento abre no dia seguinte */}
          {data >= hojeSP() && <CarlosDeixou vanId={c.vanId} vanNome={c.vanNome} data={data} diaInicial={somarDiasData(data, 1)} aoMudar={aoMudar} />}
        </>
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
          <label className="flex flex-col gap-1">
            <span className="font-semibold">Observação</span>
            <input className="campo" value={obs} onChange={(e) => setObs(e.target.value)} />
          </label>
          <div className="flex gap-2">
            <Botao onClick={() => void fechar()}>Fechar o caixa do dia</Botao>
            <Botao variante="secundario" onClick={() => setFechando(false)}>Voltar</Botao>
          </div>
        </div>
      ) : (
        <>
          {!futuro && <Botao className="self-start" onClick={() => { setReposicao(cx.reposicao); setObs(cx.observacao ?? ''); setFechando(true) }}>Conferir e fechar</Botao>}
          {!futuro && <LancarPeloCarlos vanId={c.vanId} vanNome={c.vanNome} data={data} listas={listas} aoMudar={aoMudar} />}
          <CarlosDeixou vanId={c.vanId} vanNome={c.vanNome} data={data} aoMudar={aoMudar} />
        </>
      )}
      {erro && <p role="alert" className="text-erro">{erro}</p>}
    </section>
  )
}

/** Recebimentos da van que viraram pagamento e esperam o Carlos conferir (T50) */
function AConferir() {
  const [lista, setLista] = useState<PagamentoAConferir[] | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const carregar = useCallback(async () => {
    try { setLista(await listarAConferir()); setErro(null) } catch (e) { setErro((e as Error).message) }
  }, [])
  useEffect(() => { void carregar() }, [carregar])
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
  useEffect(() => {
    Promise.all([listasLancamentoCarlos(), listarClientesAtivos()])
      .then(([l, clientes]) => setListas({ ...l, clientes }))
      .catch((e) => setErro((e as Error).message))
  }, [])
  const carregar = useCallback(async () => {
    try {
      setCaixas(await carregarCaixasDoDia(data))
      setErro(null)
    } catch (e) {
      setErro((e as Error).message)
    }
  }, [data])
  useEffect(() => { void carregar() }, [carregar])

  return (
    <main className="p-4 sm:p-6 flex flex-col gap-4 max-w-3xl lg:max-w-7xl w-full mx-auto">
      <div className="flex flex-wrap items-end gap-3">
        <h1 className="font-titulo font-bold text-3xl uppercase">Caixa das vans</h1>
        <label className="flex flex-col gap-1">
          <span className="text-sm">Dia</span>
          <input type="date" className="campo" value={data} onChange={(e) => e.target.value && setData(e.target.value)} />
        </label>
      </div>
      {erro && <p role="alert" className="text-erro font-semibold">{erro}</p>}
      <AvisosDoAssunto assunto="caixa" />
      <AConferir />
      <div className="flex flex-col gap-4 lg:grid lg:grid-cols-2 2xl:grid-cols-3 lg:items-start">
        {caixas?.map((c) => <CaixaDaVan key={c.vanId} c={c} data={data} listas={listas} aoMudar={() => void carregar()} />)}
      </div>
    </main>
  )
}
