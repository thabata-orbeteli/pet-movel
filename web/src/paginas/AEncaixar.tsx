import { useEffect, useState, type FormEvent } from 'react'
import LinkCadastro from '../componentes/LinkCadastro'
import { Link, useSearchParams } from 'react-router'
import Botao from '../componentes/Botao'
import { useCarregar } from '../componentes/Carregavel'
import EscolherEndereco from '../componentes/EscolherEndereco'
import ListaBusca from '../componentes/ListaBusca'
import ObservacaoCliente from '../componentes/ObservacaoCliente'
import ObservacaoDoDia from '../componentes/ObservacaoDoDia'
import ValorAoAgendar from '../componentes/ValorAoAgendar'
import SugestoesEncaixe from '../componentes/SugestoesEncaixe'
import { guardarValoresDigitados } from '../dados/precos'
import {
  cancelarPedido, criarPedido, encaixarFixo, encaixarMensal, encaixarUmaVez, listarMensaisNaVez, listarPedidosAbertos,
  listarVans, pularMesMensal, ultimaVanCliente, type MensalNaVez, type PedidoAberto,
} from '../dados/encaixe'
import { petsDoMensal } from '../dados/agendaFixa'
import { listarClientesAtivos, listarPetsCliente, listarServicosAtivos } from '../dados/planejamento'
import {
  DIAS_DA_SEMANA, SEMANAS_DO_MES, esperaLonga, mensalDoMesQueVem, primeiroDiaParaPlanejar, proximoDiaDaSemana, rotuloEspera, validarEncaixe,
  type EntradaEncaixe, type FrequenciaFixa, type TipoEncaixe,
} from '../lib/encaixe'
import { HORARIOS_JANELA, formatarHora, localDoCliente, detalheCliente } from '../lib/planejamento'
import { formatarData } from '../lib/precos'
import { ENDERECO_PRINCIPAL, validarEscolha, type EscolhaEndereco } from '../lib/enderecoCliente'
import { hojeISO } from '../lib/prestadores'
import { useAtualizar } from '../lib/useAtualizar'
import { buscaConfere } from '../lib/agendaTela'
import {
  diaDaSemana, frequenciaDoIntervalo, intervaloDaOpcao, opcoesFrequencia, proximasDatas, regraPelaData, segundaDaSemana, textoRegra,
  type OpcaoFrequencia,
} from '../lib/frequencia'

/** `valor`: digitado pelo Carlos ao agendar (undefined = vale o preço do dia; Thábata 17/12) */
type Linha = { chave: number; pet: string | null; servico: string | null; valor?: number | null }
let seq = 0

const opcoesHora = (lista: string[]) => lista.map((h) => ({ valor: h, rotulo: formatarHora(h) }))

// ---------------------------------------------------------------- novo pedido

function NovoPedido({ onCriado, onCancelar, clienteInicial }: { onCriado: () => void; onCancelar: () => void; clienteInicial?: string | null }) {
  const clientes = useCarregar(listarClientesAtivos)
  const [cliente, setCliente] = useState<string | null>(clienteInicial ?? null)
  const [texto, setTexto] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)

  async function enviar(e: FormEvent) {
    e.preventDefault()
    if (!cliente) return setErro('Escolha o cliente. O pedido precisa de um cliente cadastrado.')
    if (!texto.trim()) return setErro('Escreva o que o cliente pediu.')
    setSalvando(true)
    setErro(null)
    try {
      await criarPedido(cliente, texto)
      setCliente(null)
      setTexto('')
      onCriado()
    } catch (x) {
      setErro((x as Error).message)
    } finally {
      setSalvando(false)
    }
  }

  return (
    <form onSubmit={enviar} aria-label="Novo pedido" className="bg-white rounded-2xl border border-borda p-4 flex flex-col gap-3">
      <h2 className="text-xl font-bold">Novo pedido</h2>
      {(erro || clientes.erro) && <p role="alert" className="text-erro font-semibold">{erro ?? clientes.erro}</p>}
      <ListaBusca
        rotulo="Cliente"
        obrigatorio
        placeholder="Nome, pet ou condomínio"
        opcoes={(clientes.dados ?? []).map((c) => ({ valor: c.id, rotulo: c.nome, detalhe: detalheCliente(c) }))}
        valor={cliente}
        onChange={setCliente}
      />
      <div className="flex flex-col gap-1">
        <label htmlFor="pedido-texto" className="font-semibold">O que o cliente pediu</label>
        <input
          id="pedido-texto"
          className="campo"
          placeholder="Ex.: quer vir quinzenal às sextas"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
        />
      </div>
      <div className="flex justify-end gap-2">
        <Botao variante="voltar" onClick={onCancelar}>Cancelar</Botao>
        <Botao type="submit" disabled={salvando}>{salvando ? 'Salvando…' : 'Anotar pedido'}</Botao>
      </div>
    </form>
  )
}

// ---------------------------------------------------------------- encaixar

function FormEncaixe({ pedido, mensal = false, desde, onFeito, onFechar }: {
  /** Pedido aberto, ou o mensal da vez (mensal = true: só uma vez, sem pedido). */
  pedido: { id: string; cliente_id: string }
  mensal?: boolean
  /** Mensal do mês que vem: o formulário já abre nesse mês (sem isso, abre em hoje). */
  desde?: string
  onFeito: (resultado: { tipo: TipoEncaixe; data: string }) => void
  onFechar: () => void
}) {
  const hoje = hojeISO()
  const vans = useCarregar(listarVans)
  const servicos = useCarregar(listarServicosAtivos)
  const [pets, setPets] = useState<{ id: string; nome: string; porte: string | null }[]>([])
  const [tipo, setTipo] = useState<TipoEncaixe>('unica')
  const [data, setData] = useState(desde ?? hoje)
  const [van, setVan] = useState<string | null>(null)
  // U105: a van vem pré-preenchida com a última do cliente (o Carlos troca à vontade)
  useEffect(() => {
    let vivo = true
    Promise.resolve().then(() => ultimaVanCliente(pedido.cliente_id)).then((v) => { if (vivo && v) setVan((atual) => atual ?? v) }, () => {})
    return () => { vivo = false }
  }, [pedido.cliente_id])
  const [linhas, setLinhas] = useState<Linha[]>([{ chave: ++seq, pet: null, servico: null }])
  const [inicio, setInicio] = useState<string | null>(null)
  const [fim, setFim] = useState<string | null>(null)
  // U102: lista única de frequência; em N semanas o dia sai da data do primeiro banho
  const [opcao, setOpcao] = useState<OpcaoFrequencia | null>(null)
  const n = intervaloDaOpcao(opcao)
  const frequencia: FrequenciaFixa | null = n != null ? frequenciaDoIntervalo(n) : opcao === 'mensal' ? 'mensal' : null
  const [semana, setSemana] = useState<number | null>(null)
  const [diaMensal, setDiaMensal] = useState<number | null>(null)
  const [posicao, setPosicao] = useState('')
  const [endereco, setEndereco] = useState<EscolhaEndereco>(ENDERECO_PRINCIPAL)
  const [avulsoAberto, setAvulsoAberto] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  const [observacao, setObservacao] = useState('')

  // Uma linha por pet do cliente, com o primeiro serviço (o mais comum) já escolhido
  useEffect(() => {
    let vivo = true
    Promise.all([listarPetsCliente(pedido.cliente_id), mensal ? petsDoMensal(pedido.id).catch(() => [] as string[]) : Promise.resolve([] as string[])]).then(
      ([lista, doMensal]) => {
        if (!vivo) return
        setPets(lista)
        const padrao = servicos.dados?.[0]?.id ?? null
        // Tata 22/12: mensal só de alguns pets já vem só com eles (os outros estão na agenda fixa)
        const linhasPets = doMensal.length ? lista.filter((p) => doMensal.includes(p.id)) : lista
        setLinhas(linhasPets.length ? linhasPets.map((p) => ({ chave: ++seq, pet: p.id, servico: padrao })) : [{ chave: ++seq, pet: null, servico: null }])
      },
      (e: Error) => vivo && setErro(e.message),
    )
    return () => {
      vivo = false
    }
  }, [pedido.cliente_id, pedido.id, mensal, servicos.dados])

  // trocou o pet ou o serviço: o valor volta a ser o do dia
  const mudarLinha = (chave: number, campo: 'pet' | 'servico', v: string | null) =>
    setLinhas((ls) => ls.map((l) => (l.chave === chave ? { ...l, [campo]: v, valor: undefined } : l)))
  const mudarValor = (chave: number, v: number | null) =>
    setLinhas((ls) => ls.map((l) => (l.chave === chave ? { ...l, valor: v } : l)))

  const diaSemana = n != null ? (data ? diaDaSemana(data) : null) : diaMensal
  function escolherDiaSemana(v: string | null) {
    const d = v ? Number(v) : null
    setDiaMensal(d)
    // ajuda: leva a data de início para o primeiro dia da semana escolhido (o Carlos ainda pode mudar)
    if (d) setData((x) => proximoDiaDaSemana(x < hoje ? hoje : x, d))
  }
  const regra = n != null && data ? regraPelaData(n, data)
    : frequencia === 'mensal' && semana != null && diaMensal != null
      ? { frequencia: 'mensal' as const, semana_do_mes: semana, dia_semana: diaMensal, intervalo_semanas: null, data_base: null } : null

  async function enviar(e: FormEvent) {
    e.preventDefault()
    const entrada: EntradaEncaixe = {
      tipo, data, vanId: van, itens: linhas, janelaInicio: inicio, janelaFim: fim,
      frequencia: tipo === 'fixo' ? frequencia : null,
      quinzena: null,
      semanaDoMes: tipo === 'fixo' && frequencia === 'mensal' ? semana : null,
      diaSemana: tipo === 'fixo' ? diaSemana : null,
      posicao: posicao.trim() ? Number(posicao) : null,
    }
    const msg = (tipo === 'fixo' && n != null && data && diaDaSemana(data) === 7 ? 'O primeiro banho precisa ser de segunda a sábado.' : null)
      ?? validarEncaixe(entrada, hoje) ?? (tipo === 'unica' ? validarEscolha(endereco, avulsoAberto) : null)
    if (msg) return setErro(msg)
    // U64: endereço do dia (só no encaixe de uma vez; o fixo usa o do cadastro)
    const onde = { endereco_id: endereco.endereco_id, endereco_avulso: endereco.endereco_avulso?.trim() || null, observacao_dia: observacao.trim() || null }
    const itens = linhas.filter((l) => l.pet && l.servico).map((l) => ({ pet_id: l.pet!, servico_id: l.servico! }))
    setSalvando(true)
    setErro(null)
    try {
      if (mensal) {
        await encaixarMensal(pedido.cliente_id, { data, van_id: van!, janela_inicio: inicio, janela_fim: fim, itens, ...onde })
      } else if (tipo === 'unica') {
        await encaixarUmaVez(pedido, { data, van_id: van!, janela_inicio: inicio, janela_fim: fim, itens, ...onde })
      } else {
        await encaixarFixo(pedido, {
          frequencia: frequencia!,
          quinzena: null,
          semana_do_mes: entrada.semanaDoMes,
          intervalo_semanas: n,
          data_base: n != null ? segundaDaSemana(data) : null,
          dia_semana: diaSemana!,
          van_id: null, // U105: a posição fixa não tem van
          posicao: entrada.posicao ?? 99,
          janela_inicio: inicio,
          janela_fim: fim,
          vigencia_inicio: data,
          itens,
        })
      }
    } catch (x) {
      setErro((x as Error).message)
      setSalvando(false)
      return
    }
    try {
      // valor mudado ao agendar vira o preço do pet a partir do dia (do encaixe ou do início do fixo; Thábata 17/12)
      await guardarValoresDigitados(data, linhas)
      onFeito({ tipo, data })
    } catch (x) {
      setErro(`Encaixado, mas o valor não foi guardado: ${(x as Error).message}`)
    } finally {
      setSalvando(false)
    }
  }

  return (
    <form onSubmit={enviar} aria-label="Encaixar pedido" className="mt-3 border-t border-borda pt-3 flex flex-col gap-3">
      {(erro || vans.erro || servicos.erro) && <p role="alert" className="text-erro font-semibold">{erro ?? vans.erro ?? servicos.erro}</p>}
      <ObservacaoCliente soLer clienteId={pedido.cliente_id} />
      {!mensal && (
        <ListaBusca
          rotulo="Como encaixar"
          opcoes={[{ valor: 'unica', rotulo: 'Só uma vez' }, { valor: 'fixo', rotulo: 'Fixo' }]}
          valor={tipo}
          onChange={(v) => { if (v) setTipo(v as typeof tipo) }}
          obrigatorio
        />
      )}

      {tipo === 'fixo' && (
        <div className="grid sm:grid-cols-2 gap-3">
          <ListaBusca
            rotulo="Frequência"
            obrigatorio
            opcoes={opcoesFrequencia(false)}
            valor={opcao}
            onChange={(v) => setOpcao(v as OpcaoFrequencia | null)}
          />
          {frequencia === 'mensal' && (
            <ListaBusca
              rotulo="Semana do mês"
              obrigatorio
              opcoes={SEMANAS_DO_MES.map((s) => ({ valor: String(s.valor), rotulo: s.rotulo }))}
              valor={semana == null ? null : String(semana)}
              onChange={(v) => setSemana(v == null ? null : Number(v))}
            />
          )}
          {frequencia === 'mensal' && (
            <ListaBusca
              rotulo="Dia"
              obrigatorio
              opcoes={DIAS_DA_SEMANA.map((d) => ({ valor: String(d.valor), rotulo: d.rotulo }))}
              valor={diaMensal == null ? null : String(diaMensal)}
              onChange={escolherDiaSemana}
            />
          )}
        </div>
      )}

      {/* U82: sugestão de dia + van (só uma vez); "Encaixar aí" só preenche os campos */}
      {tipo === 'unica' && (
        <SugestoesEncaixe clienteId={pedido.cliente_id} inicio={desde ?? hoje} linhas={linhas}
          onEscolher={(d, v) => { setData(d); setVan(v) }} />
      )}

      <div className="grid sm:grid-cols-2 gap-3">
        <div className="flex flex-col gap-1">
          <label htmlFor={`data-${pedido.id}`} className="font-semibold">{tipo === 'fixo' ? (n != null ? 'Primeiro banho em' : 'A partir de') : 'Dia'}</label>
          <input id={`data-${pedido.id}`} type="date" className="campo" min={hoje} value={data} onChange={(e) => setData(e.target.value)} />
          {tipo === 'fixo' && regra && (
            <p className="text-sm" aria-label="Próximas datas">
              {n != null && <span className="font-semibold">{textoRegra(n, regra.dia_semana)} · </span>}
              <span className="text-suave">{proximasDatas(regra, data, 5).map((d) => `${d.slice(8, 10)}/${d.slice(5, 7)}`).join(' · ')}</span>
            </p>
          )}
        </div>
        {tipo !== 'fixo' && (
          <ListaBusca
            rotulo="Van"
            obrigatorio
            opcoes={(vans.dados ?? []).map((v) => ({ valor: v.id, rotulo: v.nome }))}
            valor={van}
            onChange={setVan}
          />
        )}
        {tipo === 'fixo' && (
          <div className="flex flex-col gap-1">
            <label htmlFor={`pos-${pedido.id}`} className="font-semibold">Posição na lista (opcional)</label>
            <input
              id={`pos-${pedido.id}`}
              type="number"
              inputMode="numeric"
              min={1}
              className="campo"
              placeholder="Em branco = no fim"
              value={posicao}
              onChange={(e) => setPosicao(e.target.value)}
            />
          </div>
        )}
      </div>

      {tipo === 'unica' && (
        <EscolherEndereco clienteId={pedido.cliente_id} valor={endereco} avulsoAberto={avulsoAberto}
          onChange={(v, aberto) => { setEndereco(v); setAvulsoAberto(aberto) }} />
      )}

      <fieldset className="flex flex-col gap-2 min-w-0">
        <legend className="font-semibold">Pets e serviços</legend>
        {pets.length === 0 && <p className="text-sm text-suave">Este cliente não tem pet ativo cadastrado.</p>}
        {linhas.map((l, i) => (
          <div key={l.chave} className="linha-servico">
            <ListaBusca
              rotulo={`Pet ${i + 1}`} rotuloVisivel="Pet"
              opcoes={pets.map((p) => ({ valor: p.id, rotulo: p.porte ? `${p.nome} (${p.porte})` : p.nome }))}
              valor={l.pet}
              onChange={(v) => mudarLinha(l.chave, 'pet', v)}
            />
            <ListaBusca
              rotulo={`Serviço ${i + 1}`} rotuloVisivel="Serviço"
              opcoes={(servicos.dados ?? []).map((s) => ({ valor: s.id, rotulo: s.nome }))}
              valor={l.servico}
              onChange={(v) => mudarLinha(l.chave, 'servico', v)}
            />
            <ValorAoAgendar rotulo={`Valor ${i + 1}`} pet={l.pet} servico={l.servico} data={data}
              digitado={l.valor} onChange={(v) => mudarValor(l.chave, v)} />
            <Botao
              variante="secundario"
              aria-label={`Tirar a linha ${i + 1}`}
              disabled={linhas.length === 1}
              onClick={() => setLinhas((ls) => ls.filter((x) => x.chave !== l.chave))}
            >
              ×
            </Botao>
          </div>
        ))}
        <div className="flex flex-wrap gap-2">
          {linhas.some((l) => l.pet) && (
            <Botao variante="secundario"
              onClick={() => setLinhas((ls) => [...ls, { chave: ++seq, pet: [...ls].reverse().find((l) => l.pet)?.pet ?? null, servico: null }])}>
              + Serviço no mesmo pet
            </Botao>
          )}
          <Botao variante="secundario" onClick={() => setLinhas((ls) => [...ls, { chave: ++seq, pet: null, servico: null }])}>
            + Outro pet
          </Botao>
        </div>
        <p className="text-xs text-suave">Valor da tabela. Se mudar, vale também para as próximas vezes deste pet.</p>
      </fieldset>

      <div className="grid grid-cols-2 gap-3 sm:max-w-md">
        <ListaBusca rotulo="Janela: das (opcional)" opcoes={opcoesHora(HORARIOS_JANELA.slice(0, -1))} valor={inicio} onChange={setInicio} />
        <ListaBusca rotulo="até" opcoes={opcoesHora(HORARIOS_JANELA.slice(1))} valor={fim} onChange={setFim} />
      </div>
      {tipo === 'unica' && <ObservacaoDoDia valor={observacao} onChange={setObservacao} />}

      <div className="flex gap-2 justify-end">
        <Botao variante="voltar" onClick={onFechar}>Voltar</Botao>
        <Botao type="submit" disabled={salvando}>{salvando ? 'Salvando…' : tipo === 'fixo' ? 'Encaixar como fixo' : 'Encaixar'}</Botao>
      </div>
    </form>
  )
}

// ---------------------------------------------------------------- mensais sem dia fixo (U63)

/** "2026-12-01" → "dezembro de 2026" */
const nomeDoMes = (iso: string) =>
  new Date(`${iso.slice(0, 7)}-15T12:00:00`).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })

function Mensais({ onAviso, onErro, busca }: {
  /** busca rápida (Thábata 17/12): só os mensais do cliente procurado */
  busca: string
  onAviso: (a: { texto: string; dia?: string }) => void
  onErro: (e: string | null) => void
}) {
  const mensais = useCarregar(listarMensaisNaVez)
  useAtualizar(mensais.recarregar)
  const [aberto, setAberto] = useState<string | null>(null)
  const todos = mensais.dados ?? []
  const lista = todos.filter((m) => buscaConfere(busca, [m.cliente.nome, localDoCliente(m.cliente)]))
  // a partir do dia 15 o banco manda também os do mês que vem, para o Carlos planejar
  const hoje = hojeISO()
  const agora = lista.filter((m) => !mensalDoMesQueVem(m, hoje))
  const proximos = lista.filter((m) => mensalDoMesQueVem(m, hoje))

  async function pular(m: MensalNaVez) {
    onErro(null)
    try {
      const volta = await pularMesMensal(m.id)
      onAviso({ texto: `${m.cliente.nome} pulou ${mensalDoMesQueVem(m, hoje) ? nomeDoMes(m.vence) : 'este mês'}. A próxima vez é em ${nomeDoMes(volta)}.` })
      mensais.recarregar()
    } catch (x) {
      onErro((x as Error).message)
    }
  }

  const cartao = (m: MensalNaVez) => (
    <article key={m.id} aria-label={`Mensal ${m.cliente.nome}`} className="bg-white rounded-xl border border-borda p-4">
      <div className="flex flex-wrap justify-between gap-2 items-baseline">
        <h3 className="font-semibold"><LinkCadastro clienteId={m.cliente_id}>{m.cliente.nome}</LinkCadastro></h3>
        <span className={`text-sm font-semibold ${m.atrasado ? 'text-erro' : 'text-suave'}`}>
          {m.atrasado ? `Atrasado: era para ${nomeDoMes(m.vence)}` : `Para ${nomeDoMes(m.vence)}`}
        </span>
      </div>
      <p className="text-sm text-suave">{localDoCliente(m.cliente)}</p>
      <p className="text-sm text-suave">
        {m.ultimo ? `${m.ultimo > hoje ? 'Marcado para' : 'Último atendimento em'} ${formatarData(m.ultimo)}` : 'Nenhum atendimento no sistema ainda'}
      </p>
      {aberto === m.id ? (
        <FormEncaixe
          pedido={{ id: m.id, cliente_id: m.cliente_id }}
          mensal
          desde={mensalDoMesQueVem(m, hoje) ? primeiroDiaParaPlanejar(m.vence) : undefined}
          onFeito={(r) => {
            setAberto(null)
            onAviso({ texto: `${m.cliente.nome} encaixado em ${formatarData(r.data)}.`, dia: r.data })
            mensais.recarregar()
          }}
          onFechar={() => setAberto(null)}
        />
      ) : (
        <div className="mt-2 flex gap-2">
          <Botao className="flex-1" onClick={() => setAberto(m.id)}>Encaixar</Botao>
          <Botao variante="secundario" onClick={() => pular(m)}>{mensalDoMesQueVem(m, hoje) ? `Pular ${nomeDoMes(m.vence).split(' ')[0]}` : 'Pular este mês'}</Botao>
        </div>
      )}
    </article>
  )

  return (
    <section aria-label="Mensais sem dia fixo" className="flex flex-col gap-3">
      <h2 className="text-xl font-bold">Mensais sem dia fixo{mensais.dados ? ` · ${agora.length}${lista.length !== todos.length ? ` de ${todos.filter((m) => !mensalDoMesQueVem(m, hoje)).length}` : ''}` : ''}</h2>
      <p className="text-sm text-suave -mt-2">
        Quem já tomou banho neste mês volta a aparecer no dia 15, para planejar o mês seguinte.
      </p>
      {mensais.erro && <p role="alert" className="text-erro font-semibold">{mensais.erro}</p>}
      {mensais.carregando && <p className="text-suave">Carregando…</p>}
      {mensais.dados && agora.length === 0 && (
        <p className="text-suave">{busca.trim() && todos.length ? (lista.length ? 'Nenhum deste mês com esse nome.' : 'Nenhum mensal com esse nome.') : 'Nenhum mensal faltando neste mês.'}</p>
      )}
      {agora.map(cartao)}
      {proximos.length > 0 && (
        <section aria-label="Mensais do mês que vem" className="flex flex-col gap-3">
          <h3 className="text-lg font-bold mt-2">Para planejar {nomeDoMes(proximos[0].vence)} · {proximos.length}</h3>
          {proximos.map(cartao)}
        </section>
      )}
    </section>
  )
}

// ---------------------------------------------------------------- página

export default function AEncaixar() {
  const pedidos = useCarregar(listarPedidosAbertos)
  useAtualizar(pedidos.recarregar)
  const [aberto, setAberto] = useState<string | null>(null)
  const [aviso, setAviso] = useState<{ texto: string; dia?: string } | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const hoje = hojeISO()
  const [busca, setBusca] = useState('')
  // U101: "Agendar › Pôr em Pendências" da ficha do cliente abre o pedido com o cliente escolhido (?cliente=<id>)
  const [params] = useSearchParams()
  const clientePedido = params.get('cliente')
  const [novoPedido, setNovoPedido] = useState(!!clientePedido)

  async function cancelar(p: PedidoAberto) {
    setErro(null)
    try {
      await cancelarPedido(p.id)
      setAviso({ texto: `Pedido de ${p.cliente.nome} cancelado.` })
      pedidos.recarregar()
    } catch (x) {
      setErro((x as Error).message)
    }
  }

  function feito(p: PedidoAberto, r: { tipo: TipoEncaixe; data: string }) {
    setAberto(null)
    setAviso(
      r.tipo === 'unica'
        ? { texto: `${p.cliente.nome} encaixado em ${formatarData(r.data)}.`, dia: r.data }
        : { texto: `${p.cliente.nome} agora é fixo, a partir de ${formatarData(r.data)}.` },
    )
    pedidos.recarregar()
  }

  const todos = pedidos.dados ?? []
  const lista = todos.filter((p) => buscaConfere(busca, [p.cliente.nome, localDoCliente(p.cliente), p.pedido]))

  return (
    <main className="max-w-3xl lg:max-w-7xl w-full mx-auto p-4 flex flex-col gap-4">
      <header>
        {/* Tata 20/12 (padrão das telas): o que a tela cria fica à direita do título e abre o formulário */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="font-titulo font-bold text-3xl uppercase">Pendências</h1>
          {!novoPedido && <Botao onClick={() => setNovoPedido(true)}>+ Novo pedido</Botao>}
        </div>
        <p className="text-suave">Pedidos sem dia definido. O mais antigo fica em cima.</p>
        <input type="search" className="campo w-full sm:w-72 mt-2" placeholder="Buscar cliente" aria-label="Buscar cliente nas Pendências"
          value={busca} onChange={(e) => setBusca(e.target.value)} />
      </header>

      {aviso && (
        <p role="status" className="bg-verde-fundo text-verde rounded-xl px-4 py-2 font-semibold flex flex-wrap items-center gap-3">
          {aviso.texto}
          {aviso.dia && (
            <Link to={`/admin?dia=${aviso.dia}`} className="min-h-11 inline-flex items-center underline">
              Ver na Agenda
            </Link>
          )}
        </p>
      )}
      {(erro || pedidos.erro) && <p role="alert" className="text-erro font-semibold">{erro ?? pedidos.erro}</p>}

      {novoPedido && (
        <NovoPedido
          clienteInicial={clientePedido}
          onCancelar={() => setNovoPedido(false)}
          onCriado={() => {
            setNovoPedido(false)
            setAviso({ texto: 'Pedido anotado.' })
            pedidos.recarregar()
          }}
        />
      )}

      <div className="flex flex-col gap-4 lg:grid lg:grid-cols-2 lg:items-start">
      <section aria-label="Pedidos abertos" className="flex flex-col gap-3 lg:order-last">
        <h2 className="text-xl font-bold">Pedidos abertos{pedidos.dados ? ` · ${lista.length}${lista.length !== todos.length ? ` de ${todos.length}` : ''}` : ''}</h2>
        {pedidos.carregando && <p className="text-suave">Carregando…</p>}
        {pedidos.dados && lista.length === 0 && <p className="text-suave">{todos.length ? 'Nenhum pedido com esse nome.' : 'Nenhum pedido esperando.'}</p>}
        {lista.map((p) => (
          <article key={p.id} aria-label={`Pedido de ${p.cliente.nome}`} className="bg-white rounded-xl border border-borda p-4">
            <div className="flex flex-wrap justify-between gap-2 items-baseline">
              <h3 className="font-semibold"><LinkCadastro clienteId={p.cliente_id}>{p.cliente.nome}</LinkCadastro></h3>
              <span className={`text-sm font-semibold ${esperaLonga(p.data_pedido, hoje) ? 'text-erro' : 'text-suave'}`}>
                {rotuloEspera(p.data_pedido, hoje)}
              </span>
            </div>
            <p className="text-sm text-suave">{localDoCliente(p.cliente)}</p>
            <p className="mt-1"><strong className="font-semibold">Pediu:</strong> {p.pedido}</p>
            <p className="text-sm text-suave">Anotado em {formatarData(p.data_pedido)}</p>
            {aberto === p.id ? (
              <FormEncaixe pedido={p} onFeito={(r) => feito(p, r)} onFechar={() => setAberto(null)} />
            ) : (
              <div className="mt-2 flex gap-2">
                <Botao className="flex-1" onClick={() => setAberto(p.id)}>Encaixar</Botao>
                <Botao variante="secundario" onClick={() => cancelar(p)}>Cancelar pedido</Botao>
              </div>
            )}
          </article>
        ))}
      </section>

      <Mensais onAviso={setAviso} onErro={setErro} busca={busca} />
      </div>
    </main>
  )
}
