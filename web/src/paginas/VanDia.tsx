import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { useSessao } from '../auth/sessao'
import { useHoje } from '../lib/useHoje'
import ListaBusca from '../componentes/ListaBusca'
import NaoAceitas from '../componentes/NaoAceitas'
import FotosRecado from '../componentes/FotosRecado'
import { assinarDiaVan, carregarDiaVan, lerDiaGuardado, valorAReceber } from '../dados/van'
import { filaDaVan, type Acao } from '../lib/fila'
import { reduzirFoto } from '../lib/caixa'
import { formatarReais } from '../lib/formatos'
import {
  BOTAO_TOQUE, andamento, aplicarPendentes, avisoEmAberto, contatosDoCliente, endereco, fotosQueCabem, horaCurta, janela,
  linkGps, paradas, petsDoAtendimento, proximoToque, quemE, respostaAtual, TOQUES_COMPLETOS, unidade,
  type AtendimentoVan, type ContatoVan, type EscalaVan, type ListaDia, type PessoaEquipe, type PetVan, type ServicoVan, type Toque,
} from '../lib/van'
import { OPCOES_AVISO, opcaoAviso, type TipoAvisoVan } from '../lib/avisosVan'
import { Icone } from '../componentes/IconesEmail'
import { oResponsavel, OResponsavel } from '../lib/empresa'

const DIAS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado']
function tituloData(iso: string): string {
  const [a, m, d] = iso.split('-').map(Number)
  const dia = DIAS[new Date(Date.UTC(a, m - 1, d)).getUTCDay()]
  return `${dia[0].toUpperCase()}${dia.slice(1)}, ${d}/${m}`
}

const BOTAO = 'min-h-11 px-4 inline-flex items-center justify-center rounded-lg font-bold'

type Acoes = {
  tocar: (a: AtendimentoVan, t: Exclude<Toque, 'finalizado'>) => void
  avisar: (a: AtendimentoVan, motivo: string) => void
  abrirFinalizar: (a: AtendimentoVan) => void
  pedirZonaAzul: (a: AtendimentoVan) => void
  /** U49: anotação fixa do pet (vale para as próximas visitas) */
  anotar: (a: AtendimentoVan, petId: string, texto: string) => void
  /** U119: observação para o Carlos, com fotos (reduzidas e enviadas pela fila, depois do texto) */
  observar: (a: AtendimentoVan, texto: string, fotos: Blob[]) => Promise<boolean>
}

/** U49: "Anotar no pet" no card finalizado de hoje (para quem esqueceu na correria). */
function AnotarNoPet({ nome, atual, salvar }: { nome: string; atual: string | null; salvar: (texto: string) => void }) {
  const [aberto, setAberto] = useState(false)
  const [texto, setTexto] = useState('')
  if (!aberto) {
    return (
      <button type="button" className={`${BOTAO} self-start border border-claro`}
        onClick={() => { setTexto(atual ?? ''); setAberto(true) }}>
        Anotar no pet
      </button>
    )
  }
  return (
    <div className="flex flex-col gap-2">
      <label className="flex flex-col gap-1">
        <span className="text-sm font-bold">Anotar para as próximas vezes ({nome})</span>
        <textarea className="rounded-lg border border-borda p-2" rows={2} maxLength={500} value={texto} onChange={(e) => setTexto(e.target.value)} />
      </label>
      <div className="flex gap-2">
        <button type="button" className={`${BOTAO} bg-amarelo`} disabled={texto.trim() === '' || texto.trim() === (atual ?? '')}
          onClick={() => { salvar(texto.trim()); setAberto(false) }}>Salvar anotação</button>
        <button type="button" className={`${BOTAO} text-suave underline-offset-4 hover:underline`} onClick={() => setAberto(false)}>Cancelar</button>
      </div>
    </div>
  )
}

/** U13: não repetir o pedido de zona azul do mesmo atendimento por 30 min (o banco também recusa). */
export const ZONA_AZUL_MS = 30 * 60_000
const CHAVE_ZONA = 'zona-azul-pedidos'
function lerPedidosZona(): Record<string, number> {
  try { return JSON.parse(localStorage.getItem(CHAVE_ZONA) ?? '{}') as Record<string, number> } catch { return {} }
}
function guardarPedidosZona(p: Record<string, number>) {
  try { localStorage.setItem(CHAVE_ZONA, JSON.stringify(p)) } catch { /* sem armazenamento: vale até recarregar */ }
}

/** O que este card tem na fila do celular, ainda sem sinal. */
type NaFila = { aviso: boolean; zona: boolean; observacao: boolean; observacaoRecusada: boolean }

/**
 * U119 (Thábata 23/12): um botão "Ajuda" (era "Avisar"), ao lado do GPS, para tudo que vai ao Carlos, em qualquer etapa. As opções saem de
 * `lib/avisosVan` e vão pela fila (funcionam sem sinal); o que for urgente, a equipe liga para o Carlos.
 */
function Avisar({ a, naFila, zonaPedidaEm, fotosCabem, acoes }: {
  a: AtendimentoVan; naFila: NaFila; zonaPedidaEm: number | undefined; fotosCabem: number; acoes: Acoes
}) {
  const [aberto, setAberto] = useState(false)
  const [observacao, setObservacao] = useState<string | null>(null)
  const [fotos, setFotos] = useState<Blob[]>([])
  const [enviou, setEnviou] = useState(false)
  const resposta = respostaAtual(a)
  const pedido = avisoEmAberto(a)
  const zonaRecente = zonaPedidaEm !== undefined && Date.now() - zonaPedidaEm < ZONA_AZUL_MS
  const zonaRespondida = zonaRecente && !!a.resposta_suporte_em && new Date(a.resposta_suporte_em).getTime() > zonaPedidaEm
  function fechar() {
    setAberto(false)
    setObservacao(null)
    setFotos([])
  }
  function escolher(tipo: TipoAvisoVan) {
    if (tipo === 'observacao') { setObservacao(''); return }
    if (tipo === 'zona_azul') acoes.pedirZonaAzul(a)
    else acoes.avisar(a, opcaoAviso(tipo).rotulo)
    fechar()
  }
  return (
    <div className="flex flex-col gap-1">
      <div className="flex gap-2">
        <a className={`${BOTAO} gap-2 border border-claro`} href={linkGps(a.cliente)} target="_blank" rel="noopener">
          <Icone nome="local" />GPS
        </a>
        <button type="button" aria-expanded={aberto} onClick={() => (aberto ? fechar() : setAberto(true))}
          className={`${BOTAO} flex-1 gap-2 border border-claro`}>
          <Icone nome="ajuda" />Ajuda
        </button>
      </div>
      {pedido && (
        <p role="status" className={`text-sm font-bold ${naFila.aviso ? 'text-amarelo-escuro' : ''}`}>
          {naFila.aviso ? `${pedido.motivo}: aviso a enviar` : `✓ ${pedido.motivo}: ${oResponsavel()} foi avisado às ${horaCurta(pedido.hora)}`}
        </p>
      )}
      {naFila.zona ? <p role="status" className="text-sm font-bold text-amarelo-escuro">Zona azul: pedido a enviar</p>
        : zonaRecente && !zonaRespondida && <p role="status" className="text-sm font-bold">✓ Zona azul: pedido enviado às {horaCurta(new Date(zonaPedidaEm!).toISOString())}</p>}
      {naFila.observacao ? <p role="status" className="text-sm font-bold text-amarelo-escuro">Observação a enviar</p>
        : enviou && !naFila.observacaoRecusada && <p role="status" className="text-sm font-bold">✓ Observação enviada</p>}
      {resposta && (
        <p role="status" className="text-base font-bold rounded-lg px-2 py-1 bg-amarelo text-escuro">
          {OResponsavel()} respondeu{resposta.hora ? ` às ${horaCurta(resposta.hora)}` : ''}: {resposta.texto}
        </p>
      )}
      {aberto && observacao === null && (
        <div role="group" aria-label="Ajuda" className="rounded-lg border border-borda bg-fundo p-2 flex flex-col gap-2">
          {OPCOES_AVISO.filter((o) => o.tipo !== 'zona_azul' || (!naFila.zona && !zonaRecente)).map((o) => (
            <button key={o.tipo} type="button" className={`${BOTAO} w-full justify-start border border-claro bg-white`} onClick={() => escolher(o.tipo)}>{o.rotulo}</button>
          ))}
          <p className="text-xs text-suave">Se for urgente, ligue para {oResponsavel()}.</p>
        </div>
      )}
      {aberto && observacao !== null && (
        <form aria-label="Observação" className="rounded-lg border border-borda bg-fundo p-2 flex flex-col gap-2" onSubmit={(e) => {
          e.preventDefault()
          if (!observacao.trim()) return
          // só fecha se ficou guardada no celular: senão o texto e as fotos continuam aqui
          void acoes.observar(a, observacao.trim(), fotos).then((guardou) => { if (guardou) { setEnviou(true); fechar() } })
        }}>
          <label className="flex flex-col gap-1">
            <span className="font-bold">Observação para {oResponsavel()}</span>
            <textarea className="rounded-lg border border-borda bg-white p-2" rows={3} maxLength={500} value={observacao}
              onChange={(e) => setObservacao(e.target.value)} autoFocus />
          </label>
          <FotosRecado fotos={fotos} max={fotosCabem} onChange={setFotos} />
          <div className="flex gap-2">
            <button type="submit" disabled={!observacao.trim()} className={`${BOTAO} flex-1 bg-amarelo text-escuro disabled:opacity-50`}>Enviar</button>
            <button type="button" className={`${BOTAO} text-suave underline-offset-4 hover:underline`} onClick={() => setObservacao(null)}>Voltar</button>
          </div>
        </form>
      )}
    </div>
  )
}

function Toques({ a, acoes }: { a: AtendimentoVan; acoes: Acoes }) {
  const prox = proximoToque(a)
  const horas: [string, string | null][] = [
    ['No local', a.hora_no_local], ['Iniciado', a.hora_iniciado], ['Finalizado', a.hora_finalizado], ['Entregue', a.hora_entregue],
  ]
  const feitas = horas.filter(([, h]) => h)
  return (
    <div className="flex flex-col gap-2">
      {feitas.length > 0 && (
        <p className="text-sm">{feitas.map(([n, h]) => `${n} ${horaCurta(h)}`).join(' · ')}</p>
      )}
      {prox && (
        <button
          type="button"
          className={`${BOTAO} min-h-14 text-lg bg-amarelo text-escuro`}
          onClick={() => (prox === 'finalizado' ? acoes.abrirFinalizar(a) : acoes.tocar(a, prox))}
        >
          {BOTAO_TOQUE[prox]}
        </button>
      )}
      {(prox === 'no_local' || prox === 'iniciado') && (
        <button type="button" className={`${BOTAO} border border-claro`} onClick={() => acoes.abrirFinalizar(a)}>
          {TOQUES_COMPLETOS ? 'Pular para Finalizado' : 'Finalizar'}
        </button>
      )}
    </div>
  )
}

function Cartao({ a, parada, contatos, aEnviar, naoAceito, naFila, zonaPedidaEm, fotosCabem, acoes }: {
  a: AtendimentoVan; parada: number | undefined; contatos: ContatoVan[]; aEnviar: boolean; naoAceito: boolean
  naFila: NaFila; zonaPedidaEm: number | undefined; fotosCabem: number; acoes: Acoes
}) {
  const cancelado = a.situacao === 'cancelado'
  const c = a.cliente
  const und = unidade(c)
  const jan = janela(a)
  const leva = contatosDoCliente(contatos, c.id)
  return (
    <article
      aria-label={`Atendimento de ${c.nome}`}
      className={`rounded-xl border p-4 flex flex-col gap-2 ${cancelado ? 'bg-fundo border-borda opacity-70' : 'bg-white border-borda'}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className={cancelado ? 'line-through' : ''}>
          {parada !== undefined && <p className="text-xs font-bold uppercase text-suave">Parada {parada}</p>}
          <h2 className="font-titulo font-bold text-xl leading-tight">
            {c.condominio ? `${c.condominio.nome} · ${c.nome}` : c.nome}
          </h2>
          {und && <p className="text-sm">{und}</p>}
        </div>
        <div className="text-right">
          <span className={`block text-sm font-bold whitespace-nowrap ${cancelado ? 'text-erro' : 'text-suave'}`}>{andamento(a)}</span>
          {aEnviar && <span className="block text-xs font-bold text-amarelo-escuro">a enviar</span>}
          {naoAceito && <span className="block text-xs font-bold text-erro">não aceito</span>}
        </div>
      </div>

      {!cancelado && (
        <>
          {a.local ? (
            // Thábata 16/12: endereço diferente só neste dia tem que saltar aos olhos da equipe
            <div role="alert" className="rounded-xl border-2 border-amarelo bg-aviso p-3">
              <p className="font-bold">⚠️ Hoje NÃO é no endereço de sempre</p>
              <p className="font-bold">{endereco(c) || a.local}</p>
              {!a.local.startsWith('Outro endereço') && <p className="text-sm">{a.local}</p>}
            </div>
          ) : (
            <p className="text-sm">{endereco(c) || 'Endereço não cadastrado'}</p>
          )}
          <Avisar a={a} naFila={naFila} zonaPedidaEm={zonaPedidaEm} fotosCabem={fotosCabem} acoes={acoes} />
          {(jan || c.restricao_horario) && (
            <p className="text-sm"><strong>Horário:</strong> {[jan, c.restricao_horario].filter(Boolean).join(' · ')}</p>
          )}
          {c.recado_equipe && <p className="text-sm"><strong>Recado:</strong> {c.recado_equipe}</p>}
          <p className="text-sm">
            <strong>Leva e busca:</strong>{' '}
            {leva.length ? leva.map((p) => [p.nome, quemE(p.quem_e)].filter(Boolean).join(' · ')).join('; ') : 'ninguém cadastrado'}
          </p>
          <ul className="flex flex-col gap-2">
            {petsDoAtendimento(a).map((p) => (
              <li key={p.petId} className="rounded-lg bg-fundo p-2">
                <p className="font-bold">
                  {[p.nome, p.raca].filter(Boolean).join(' · ')}
                  {p.idoso && <span className="ml-2 rounded-full bg-amarelo px-2 py-0.5 text-sm">Idoso</span>}
                </p>
                <p className="text-sm">Fazer: {p.servicos.join(', ').toLocaleLowerCase('pt-BR')}</p>
                {p.observacoes && <p className="text-sm text-suave">{p.observacoes}</p>}
                {p.notaEquipe && <p className="text-sm"><strong>Equipe:</strong> {p.notaEquipe}</p>}
                {a.situacao === 'finalizado' && (
                  <AnotarNoPet nome={p.nome} atual={p.notaEquipe} salvar={(t) => acoes.anotar(a, p.petId, t)} />
                )}
              </li>
            ))}
          </ul>
          {a.situacao === 'finalizado' && <PagouAgora key={a.id} a={a} aEnviar={aEnviar} />}
          <Toques a={a} acoes={acoes} />
        </>
      )}
    </article>
  )
}

export type Finalizacao = {
  itensFeitos: string[]
  aMais: { pet_id: string; servico_id: string }[]
  petsG: string[]
  /** U49: anotações fixas por pet ("Anotar para as próximas vezes"), só as preenchidas */
  notas: { pet_id: string; texto: string }[]
}

/** Finalização: serviços feitos, "+ Fiz outro serviço" e G por pet. Sem nenhum valor; recado para o Carlos é no "Ajuda". */
function Finalizar({ a, pets, servicos, aoConfirmar, aoFechar }: {
  a: AtendimentoVan; pets: PetVan[]; servicos: ServicoVan[]
  aoConfirmar: (f: Finalizacao) => void; aoFechar: () => void
}) {
  const [feitos, setFeitos] = useState<Set<string>>(() => new Set(a.itens.filter((i) => i.feito !== false).map((i) => i.id)))
  const [aMais, setAMais] = useState<{ pet_id: string; servico_id: string }[]>([])
  const [novoPet, setNovoPet] = useState<string | null>(null)
  const [novoServico, setNovoServico] = useState<string | null>(null)
  const [abrirOutro, setAbrirOutro] = useState(false)
  const [g, setG] = useState<Set<string>>(() => new Set(a.itens.filter((i) => i.g).map((i) => i.pet_id)))
  // U49: anotação por pet; aberta = está no objeto
  const [notas, setNotas] = useState<Record<string, string>>({})
  // Tata 19/12 ("clica e não reage"): a janela abria fora da vista de quem estava rolado na lista. Agora cobre a tela
  // inteira, por cima de tudo, onde quer que o card esteja; começa do topo da janela.
  const caixa = useRef<HTMLDivElement | null>(null)
  useEffect(() => { caixa.current?.scrollTo?.({ top: 0 }) }, [])
  const alternar = (s: Set<string>, id: string) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n }

  const petsCliente = pets.filter((p) => p.cliente_id === a.cliente.id)
  const nomePet = (id: string) => pets.find((p) => p.id === id)?.nome ?? a.itens.find((i) => i.pet_id === id)?.pet.nome ?? ''
  const nomeServico = (id: string) => servicos.find((s) => s.id === id)?.nome ?? ''
  // G: pets atendidos (com serviço agendado ou a mais)
  const petsAtendidos = [...new Set([...a.itens.map((i) => i.pet_id), ...aMais.map((x) => x.pet_id)])]
  const total = feitos.size + aMais.length

  function incluir() {
    if (!novoPet || !novoServico) return
    const ja = a.itens.find((i) => i.pet_id === novoPet && servicos.find((s) => s.id === novoServico)?.nome === i.servico.nome)
    if (ja) setFeitos((s) => new Set(s).add(ja.id))
    else if (!aMais.some((x) => x.pet_id === novoPet && x.servico_id === novoServico)) {
      setAMais((l) => [...l, { pet_id: novoPet, servico_id: novoServico }])
    }
    setNovoServico(null)
    setAbrirOutro(false)
  }

  return (
    <div ref={caixa} className="fixed inset-0 z-50 overflow-y-auto bg-black/40 p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
    <section role="dialog" aria-modal="true" aria-label={`Finalizar ${a.cliente.nome}`} className="mx-auto max-w-xl rounded-xl border-2 border-amarelo bg-white p-4 flex flex-col gap-3">
      <h2 className="font-titulo font-bold text-xl">Finalizar: o que foi feito?</h2>
      <ul className="flex flex-col gap-1">
        {a.itens.map((i) => (
          <li key={i.id}>
            <label className="min-h-11 flex items-center gap-3">
              <input type="checkbox" className="size-6" checked={feitos.has(i.id)} onChange={() => setFeitos((s) => alternar(s, i.id))} />
              <span>{i.pet.nome} · {i.servico.nome}</span>
            </label>
          </li>
        ))}
        {aMais.map((x) => (
          <li key={`${x.pet_id}|${x.servico_id}`} className="min-h-11 flex items-center gap-3">
            <span className="flex-1">+ {nomePet(x.pet_id)} · {nomeServico(x.servico_id)}</span>
            <button type="button" className={`${BOTAO} border border-claro`}
              aria-label={`Tirar ${nomePet(x.pet_id)} · ${nomeServico(x.servico_id)}`}
              onClick={() => setAMais((l) => l.filter((y) => y !== x))}>Tirar</button>
          </li>
        ))}
      </ul>

      {abrirOutro ? (
        <div className="rounded-lg bg-fundo p-3 flex flex-col gap-2">
          <ListaBusca rotulo="Pet" opcoes={petsCliente.map((p) => ({ valor: p.id, rotulo: p.nome }))} valor={novoPet} onChange={setNovoPet} />
          <ListaBusca rotulo="Serviço" opcoes={servicos.map((s) => ({ valor: s.id, rotulo: s.nome }))} valor={novoServico} onChange={setNovoServico} />
          <div className="flex gap-2">
            <button type="button" className={`${BOTAO} bg-amarelo`} disabled={!novoPet || !novoServico} onClick={incluir}>Incluir</button>
            <button type="button" className={`${BOTAO} text-suave underline-offset-4 hover:underline`} onClick={() => setAbrirOutro(false)}>Cancelar</button>
          </div>
        </div>
      ) : (
        <button type="button" className={`${BOTAO} border border-claro`}
          onClick={() => { setNovoPet(petsCliente.length === 1 ? petsCliente[0].id : null); setAbrirOutro(true) }}>
          + Fiz outro serviço
        </button>
      )}

      {/* U61 (Thábata 14/12): só "G" na caixa de marcar, sem o texto "era muito grande" */}
      <fieldset className="flex flex-col gap-1">
        <legend className="font-bold">G</legend>
        {petsAtendidos.map((id) => (
          <label key={id} className="min-h-11 flex items-center gap-3">
            <input type="checkbox" className="size-6" checked={g.has(id)} onChange={() => setG((s) => alternar(s, id))} />
            <span>{nomePet(id)} · G</span>
          </label>
        ))}
      </fieldset>

      <div className="flex flex-col gap-2">
        {petsAtendidos.map((id) => id in notas ? (
          <div key={id} className="flex flex-col gap-1">
            <label className="flex flex-col gap-1">
              <span className="font-bold">Anotar para as próximas vezes: {nomePet(id)} (opcional)</span>
              <textarea className="rounded-lg border border-borda p-2" rows={2} maxLength={500} value={notas[id]}
                onChange={(e) => setNotas((n) => ({ ...n, [id]: e.target.value }))} />
            </label>
          </div>
        ) : (
          <button key={id} type="button" className={`${BOTAO} self-start border border-claro`}
            onClick={() => setNotas((n) => ({ ...n, [id]: '' }))}>
            + Anotar para as próximas vezes: {nomePet(id)}
          </button>
        ))}
      </div>

      {total === 0 && <p className="text-sm text-erro">Marque pelo menos um serviço feito.</p>}
      <div className="flex gap-2">
        <button type="button" className={`${BOTAO} flex-1 bg-amarelo`} disabled={total === 0}
          onClick={() => aoConfirmar({ itensFeitos: [...feitos], aMais, petsG: [...g],
            notas: Object.entries(notas).map(([pet_id, t]) => ({ pet_id, texto: t.trim() })).filter((x) => x.texto !== '') })}>
          Confirmar Finalizado
        </button>
        <button type="button" className={`${BOTAO} text-suave underline-offset-4 hover:underline`} onClick={aoFechar}>Voltar</button>
      </div>
    </section>
    </div>
  )
}

/**
 * "Cliente pagou agora" (Thábata 19/12): todo cliente é do plano; quando um paga na hora (caso pontual), a equipe
 * toca o botão, vê só o total do atendimento e vai para o "Recebi". No caso normal ninguém precisa tocar em nada.
 */
function PagouAgora({ a, aEnviar }: { a: AtendimentoVan; aEnviar: boolean }) {
  const [aberto, setAberto] = useState(false)
  if (!aberto) {
    return (
      <button type="button" className={`${BOTAO} self-start border border-claro text-base`} onClick={() => setAberto(true)}>
        Cliente pagou agora
      </button>
    )
  }
  return <AReceber a={a} aEnviar={aEnviar} fechar={() => setAberto(false)} />
}

/** Só o total, depois que o Finalizado chegou ao banco. */
function AReceber({ a, aEnviar, fechar }: { a: AtendimentoVan; aEnviar: boolean; fechar: () => void }) {
  const [valor, setValor] = useState<number | null | undefined>(undefined)
  const noBanco = !!a.hora_finalizado && !aEnviar
  useEffect(() => {
    if (!noBanco) return
    let vivo = true
    // sem sinal: segue como "a confirmar" (o Recebi entra a conferir), para não ficar buscando para sempre
    valorAReceber(a.id).then((v) => { if (vivo) setValor(v) }, () => { if (vivo) setValor(null) })
    return () => { vivo = false }
  }, [a.id, noBanco])
  const cancelar = <button type="button" className={`${BOTAO} border border-claro`} onClick={fechar}>Não pagou</button>
  let texto: ReactNode
  if (!noBanco) texto = <p className="text-sm font-bold">O valor aparece quando o Finalizado for enviado.</p>
  else if (valor === undefined) texto = <p className="text-sm">Buscando o valor a receber…</p>
  else if (valor === null) texto = <p className="text-sm font-bold">Valor a confirmar com {oResponsavel()}.</p>
  else texto = <p className="font-bold">A receber: {formatarReais(valor)}</p>
  return (
    <div className="rounded-lg bg-aviso p-3 flex flex-wrap items-center justify-between gap-2">
      {texto}
      <div className="flex gap-2">
        {noBanco && valor !== undefined && (
          <Link className={`${BOTAO} bg-amarelo no-underline`} to={`/van/caixa?recebi=${encodeURIComponent(a.id)}`}>Recebi</Link>
        )}
        {cancelar}
      </div>
    </div>
  )
}

const FUNCAO: Record<EscalaVan['funcao'], string> = { motorista: 'motorista', banhista: 'banhista', tosador: 'tosador' }

/** Confirmação da escala ao abrir o dia: "Confere" ou "Está diferente" (o Carlos é avisado e ajusta). */
/** Quem está na van hoje, só para ver. Tata 21/12: a van não confirma mais a escala, quem cuida é o Carlos. */
function Escala({ escala, equipe }: { escala: EscalaVan[]; equipe: PessoaEquipe[] }) {
  const nome = (id: string) => equipe.find((e) => e.id === id)?.nome ?? 'alguém'
  const ordenada = [...escala].sort((a, b) => Number(b.funcao === 'motorista') - Number(a.funcao === 'motorista'))
  return (
    <section aria-label="Escala de hoje" className="rounded-xl border border-borda bg-white p-4">
      <p>
        <strong>Hoje na van:</strong>{' '}
        {ordenada.length ? ordenada.map((e) => `${nome(e.prestador_id)} (${FUNCAO[e.funcao]})`).join(' e ') : 'ninguém na escala'}
      </p>
    </section>
  )
}

const ESPERA_LISTA_MS = 4_000

export default function VanDia() {
  const { usuario } = useSessao()
  const vanId = usuario?.van_id ?? null
  const empresaId = usuario?.empresa_id ?? null
  const data = useHoje()
  const [lista, setLista] = useState<ListaDia | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [pendentes, setPendentes] = useState<Acao[]>([])
  const [finalizando, setFinalizando] = useState<string | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)
  const [pedidosZona, setPedidosZona] = useState<Record<string, number>>(lerPedidosZona)

  const carregar = useCallback(async () => {
    if (!vanId) return
    try {
      setLista(await carregarDiaVan(vanId, data))
      setErro(null)
    } catch (e) {
      setErro((e as Error).message || 'Não foi possível abrir a lista do dia.')
    }
  }, [vanId, data])

  useEffect(() => {
    void carregar()
    if (!vanId) return
    // sinal fraco: se o banco demorar, a equipe já trabalha com a lista guardada (a nova entra quando chegar)
    const demora = setTimeout(() => void lerDiaGuardado(vanId, data).then((g) => { if (g) setLista((l) => l ?? g) }), ESPERA_LISTA_MS)
    const parar = assinarDiaVan(vanId, data, () => void carregar())
    const voltou = () => void carregar()
    // o que o tempo real perdeu com a tela apagada (ou alguém tirado da escala) aparece ao voltar para o app
    const reabriu = () => { if (document.visibilityState === 'visible') void carregar() }
    window.addEventListener('online', voltou)
    document.addEventListener('visibilitychange', reabriu)
    return () => { clearTimeout(demora); parar(); window.removeEventListener('online', voltou); document.removeEventListener('visibilitychange', reabriu) }
  }, [carregar, vanId, data])

  useEffect(() => {
    const fila = filaDaVan()
    if (!fila) return
    const parar = fila.aoMudar(setPendentes)
    // entregue ao banco: recarrega para mostrar o que ficou gravado lá
    const pararEntregas = fila.aoEntregar(() => void carregar())
    void fila.listar().then(setPendentes)
    const desligar = fila.ligar()
    return () => { parar(); pararEntregas(); desligar() }
  }, [carregar])

  // Tudo o que a equipe toca vai pela fila: guarda no celular com a hora do toque e envia quando der.
  const enfileirar = useCallback(async (funcao: string, montar: (id: string, hora: string) => Record<string, unknown>) => {
    const fila = filaDaVan()
    if (!fila) { setAviso('Não foi possível guardar o toque neste celular.'); return null }
    try {
      const { id } = await fila.adicionar(funcao, montar)
      setAviso(null)
      void fila.processar()
      return id
    } catch {
      setAviso('Não foi possível guardar o toque neste celular. Tente de novo.')
      return null
    }
  }, [])

  const acoes: Acoes = useMemo(() => ({
    tocar: (a, t) => void enfileirar('registrar_evento', (id, hora) =>
      ({ p_id: id, p_atendimento: a.id, p_tipo: t, p_hora_celular: hora, p_dados: {} })),
    avisar: (a, motivo) => void enfileirar('registrar_evento', (id, hora) =>
      ({ p_id: id, p_atendimento: a.id, p_tipo: 'avisar_carlos', p_hora_celular: hora, p_dados: { motivo } })),
    anotar: (a, petId, texto) => void enfileirar('anotar_pet', (_id, hora) =>
      ({ p_atendimento: a.id, p_pet: petId, p_texto: texto, p_hora_celular: hora })),
    abrirFinalizar: (a) => setFinalizando(a.id),
    observar: async (a, texto, fotos) => {
      // o texto entra antes na fila: a foto chega ao banco com a observação dela já gravada
      const observacao = await enfileirar('enviar_observacao', (id, hora) =>
        ({ p_id: id, p_atendimento: a.id, p_texto: texto, p_hora_celular: hora }))
      if (!observacao) return false
      if (!fotos.length) return true
      if (!empresaId || !vanId) { setAviso('Não foi possível guardar a foto neste celular.'); return true }
      let falhou = 0
      for (const f of fotos) {
        let reduzida: Blob
        try { reduzida = await reduzirFoto(f) } catch { falhou++; continue }
        await enfileirar('anexar_foto_atendimento', (id, hora) => ({
          p_id: id, p_atendimento: a.id, p_foto: `${empresaId}/${vanId}/${id}.jpg`, p_hora_celular: hora, p_observacao: observacao,
          _foto: reduzida, _bucket: 'atendimentos',
        }))
      }
      if (falhou) setAviso(falhou === 1 ? 'Uma foto não pôde ser lida. Tire outra.' : `${falhou} fotos não puderam ser lidas. Tire outras.`)
      return true
    },
    pedirZonaAzul: (a) => {
      setPedidosZona((p) => {
        // guarda só os da última meia hora
        const n = Object.fromEntries(Object.entries(p).filter(([, t]) => Date.now() - t < ZONA_AZUL_MS))
        n[a.id] = Date.now()
        guardarPedidosZona(n)
        return n
      })
      void enfileirar('pedir_zona_azul', (id, hora) => ({ p_id: id, p_atendimento: a.id, p_hora_celular: hora }))
    },
  }), [enfileirar, empresaId, vanId])

  const { atendimentos: at, aEnviar } = useMemo(
    () => aplicarPendentes(lista?.atendimentos ?? [], pendentes.filter((p) => p.situacao === 'a_enviar')),
    [lista, pendentes],
  )

  if (!vanId) return <main className="p-4"><p>Este login não está ligado a uma van. Fale com {oResponsavel()}.</p></main>

  const nParada = paradas(at)
  const ativos = at.filter((a) => a.situacao !== 'cancelado')
  const feitos = ativos.filter((a) => a.situacao === 'finalizado').length
  const aEnviarTotal = pendentes.filter((p) => p.situacao === 'a_enviar')
  const naoAceitos = new Set(pendentes.filter((p) => p.situacao === 'erro').map((p) => String(p.args.p_atendimento ?? '')))
  const aFinalizar = at.find((a) => a.id === finalizando)
  const naFila = (id: string): NaFila => {
    const tem = (funcao: string, tipo?: string) => aEnviarTotal.some((p) => p.funcao === funcao && p.args.p_atendimento === id && (!tipo || p.args.p_tipo === tipo))
    return { aviso: tem('registrar_evento', 'avisar_carlos'), zona: tem('pedir_zona_azul'), observacao: tem('enviar_observacao'),
      observacaoRecusada: pendentes.some((p) => p.situacao === 'erro' && p.funcao === 'enviar_observacao' && p.args.p_atendimento === id) }
  }

  return (
    <main className="p-4 flex flex-col gap-3 max-w-xl w-full mx-auto">
      <div>
        <h1 className="font-titulo font-bold text-2xl uppercase">Atendimentos de hoje</h1>
        <p className="text-sm text-suave">{tituloData(data)}{lista ? ` · ${feitos} de ${ativos.length} finalizados` : ''}</p>
      </div>

      {lista?.semSinal && (
        <p role="status" className="rounded-lg bg-aviso p-3 text-sm font-bold">
          Sem sinal · mostrando a lista guardada às {horaCurta(lista.guardadaEm)}
        </p>
      )}
      {aEnviarTotal.length > 0 && (
        <div role="status" aria-label="A enviar" className="rounded-lg bg-white border border-borda p-3 text-sm flex flex-col gap-1">
          <p>{aEnviarTotal.length === 1 ? '1 ação a enviar' : `${aEnviarTotal.length} ações a enviar`}</p>
          {aEnviarTotal.filter((p) => p.erro).map((p) => <p key={p.id} className="text-suave">{p.erro}</p>)}
        </div>
      )}
      <NaoAceitas acoes={pendentes} />
      {aviso && <p role="alert" className="text-erro">{aviso}</p>}
      {erro && !lista && <p role="alert" className="text-erro">{erro}</p>}
      {lista && (
        <Escala escala={lista.escala ?? []} equipe={lista.equipe ?? []} />
      )}
      {lista && at.length === 0 && <p>Nenhum atendimento hoje.</p>}

      {at.map((a) => (
        <Fragment key={a.id}>
          {aFinalizar?.id === a.id && (
            <Finalizar
              a={aFinalizar}
              pets={lista?.pets ?? []}
              servicos={lista?.servicos ?? []}
              aoFechar={() => setFinalizando(null)}
              aoConfirmar={(f) => {
                setFinalizando(null)
                void enfileirar('finalizar_atendimento', (id, hora) => ({
                  p_id: id, p_atendimento: aFinalizar.id, p_hora_celular: hora,
                  p_itens_feitos: f.itensFeitos, p_a_mais: f.aMais, p_pets_g: f.petsG,
                }))
                // U49: a anotação vai depois do Finalizado, na mesma fila
                for (const n of f.notas) acoes.anotar(aFinalizar, n.pet_id, n.texto)
              }}
            />
          )}
          <Cartao a={a} parada={nParada.get(a.id)} contatos={lista?.contatos ?? []} aEnviar={aEnviar.has(a.id)} naoAceito={naoAceitos.has(a.id)}
            naFila={naFila(a.id)} zonaPedidaEm={pedidosZona[a.id]} fotosCabem={fotosQueCabem(a, aEnviarTotal)} acoes={acoes} />
        </Fragment>
      ))}
    </main>
  )
}
