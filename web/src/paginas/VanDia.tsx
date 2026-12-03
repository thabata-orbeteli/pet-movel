import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSessao } from '../auth/sessao'
import { assinarDiaVan, carregarDiaVan } from '../dados/van'
import { filaDaVan, type Acao } from '../lib/fila'
import {
  NOME_TOQUE, andamento, aplicarPendentes, contatosDoCliente, endereco, esperaAtual, hojeSP, horaCurta, janela,
  linkMaps, linkWaze, paradas, petsDoAtendimento, proximoToque, quemE, unidade,
  type AtendimentoVan, type ContatoVan, type ListaDia, type Toque,
} from '../lib/van'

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
}

function Toques({ a, acoes }: { a: AtendimentoVan; acoes: Acoes }) {
  const prox = proximoToque(a)
  const espera = esperaAtual(a)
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
          {NOME_TOQUE[prox]}
        </button>
      )}
      {(prox === 'no_local' || prox === 'iniciado') && (
        <button type="button" className={`${BOTAO} border border-escuro`} onClick={() => acoes.abrirFinalizar(a)}>
          Pular para Finalizado
        </button>
      )}
      {espera && (
        <button type="button" className={`${BOTAO} border-2 border-erro text-erro`} onClick={() => acoes.avisar(a, espera)}>
          Avisar o Carlos ({espera.toLocaleLowerCase('pt-BR')})
        </button>
      )}
    </div>
  )
}

function Cartao({ a, parada, contatos, aEnviar, acoes }: {
  a: AtendimentoVan; parada: number | undefined; contatos: ContatoVan[]; aEnviar: boolean; acoes: Acoes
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
        </div>
      </div>

      {!cancelado && (
        <>
          <p className="text-sm">{endereco(c) || 'Endereço não cadastrado'}</p>
          <div className="flex gap-2">
            <a className={`${BOTAO} border border-escuro`} href={linkWaze(c)} target="_blank" rel="noopener">Waze</a>
            <a className={`${BOTAO} border border-escuro`} href={linkMaps(c)} target="_blank" rel="noopener">Maps</a>
          </div>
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
                <p className="font-bold">{[p.nome, p.raca].filter(Boolean).join(' · ')}</p>
                <p className="text-sm">Fazer: {p.servicos.join(', ').toLocaleLowerCase('pt-BR')}</p>
                {p.observacoes && <p className="text-sm text-suave">{p.observacoes}</p>}
              </li>
            ))}
          </ul>
          <Toques a={a} acoes={acoes} />
        </>
      )}
    </article>
  )
}

/** Finalização (T29: serviços feitos; T30 acrescenta "+ Fiz outro serviço", G e recado). */
function Finalizar({ a, aoConfirmar, aoFechar }: {
  a: AtendimentoVan; aoConfirmar: (itensFeitos: string[]) => void; aoFechar: () => void
}) {
  const [feitos, setFeitos] = useState<Set<string>>(() => new Set(a.itens.filter((i) => i.feito !== false).map((i) => i.id)))
  const alternar = (id: string) => setFeitos((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })
  return (
    <section role="dialog" aria-label={`Finalizar ${a.cliente.nome}`} className="rounded-xl border-2 border-amarelo bg-white p-4 flex flex-col gap-3">
      <h2 className="font-titulo font-bold text-xl">Finalizar: o que foi feito?</h2>
      <ul className="flex flex-col gap-2">
        {a.itens.map((i) => (
          <li key={i.id}>
            <label className="min-h-11 flex items-center gap-3">
              <input type="checkbox" className="size-6" checked={feitos.has(i.id)} onChange={() => alternar(i.id)} />
              <span>{i.pet.nome} · {i.servico.nome}</span>
            </label>
          </li>
        ))}
      </ul>
      {feitos.size === 0 && <p className="text-sm text-erro">Marque pelo menos um serviço feito.</p>}
      <div className="flex gap-2">
        <button type="button" className={`${BOTAO} flex-1 bg-amarelo`} disabled={feitos.size === 0}
          onClick={() => aoConfirmar([...feitos])}>
          Confirmar Finalizado
        </button>
        <button type="button" className={`${BOTAO} border border-escuro`} onClick={aoFechar}>Voltar</button>
      </div>
    </section>
  )
}

export default function VanDia() {
  const { usuario } = useSessao()
  const vanId = usuario?.van_id ?? null
  const [data] = useState(() => hojeSP())
  const [lista, setLista] = useState<ListaDia | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [pendentes, setPendentes] = useState<Acao[]>([])
  const [finalizando, setFinalizando] = useState<string | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)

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
    const parar = assinarDiaVan(vanId, data, () => void carregar())
    const voltou = () => void carregar()
    window.addEventListener('online', voltou)
    return () => { parar(); window.removeEventListener('online', voltou) }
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
    if (!fila) { setAviso('Não foi possível guardar o toque neste celular.'); return }
    try {
      await fila.adicionar(funcao, montar)
      setAviso(null)
      void fila.processar()
    } catch {
      setAviso('Não foi possível guardar o toque neste celular. Tente de novo.')
    }
  }, [])

  const acoes: Acoes = useMemo(() => ({
    tocar: (a, t) => void enfileirar('registrar_evento', (id, hora) =>
      ({ p_id: id, p_atendimento: a.id, p_tipo: t, p_hora_celular: hora, p_dados: {} })),
    avisar: (a, motivo) => void enfileirar('registrar_evento', (id, hora) =>
      ({ p_id: id, p_atendimento: a.id, p_tipo: 'avisar_carlos', p_hora_celular: hora, p_dados: { motivo } })),
    abrirFinalizar: (a) => setFinalizando(a.id),
  }), [enfileirar])

  const { atendimentos: at, aEnviar } = useMemo(
    () => aplicarPendentes(lista?.atendimentos ?? [], pendentes),
    [lista, pendentes],
  )

  if (!vanId) return <main className="p-4"><p>Este login não está ligado a uma van. Fale com o Carlos.</p></main>

  const nParada = paradas(at)
  const ativos = at.filter((a) => a.situacao !== 'cancelado')
  const feitos = ativos.filter((a) => a.situacao === 'finalizado').length
  const comErro = pendentes.filter((p) => p.situacao === 'erro')
  const aFinalizar = at.find((a) => a.id === finalizando)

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
      {pendentes.length > 0 && (
        <div role="status" aria-label="A enviar" className="rounded-lg bg-white border border-borda p-3 text-sm flex flex-col gap-1">
          <p>{pendentes.length === 1 ? '1 ação a enviar' : `${pendentes.length} ações a enviar`}</p>
          {pendentes.filter((p) => p.erro).map((p) => (
            <p key={p.id} className={p.situacao === 'erro' ? 'text-erro font-bold' : 'text-suave'}>{p.erro}</p>
          ))}
          {comErro.length > 0 && <p className="text-erro">Fale com o Carlos sobre o que não foi aceito.</p>}
        </div>
      )}
      {aviso && <p role="alert" className="text-erro">{aviso}</p>}
      {erro && !lista && <p role="alert" className="text-erro">{erro}</p>}
      {lista && at.length === 0 && <p>Nenhum atendimento hoje.</p>}

      {aFinalizar && (
        <Finalizar
          a={aFinalizar}
          aoFechar={() => setFinalizando(null)}
          aoConfirmar={(itens) => {
            setFinalizando(null)
            void enfileirar('finalizar_atendimento', (id, hora) =>
              ({ p_id: id, p_atendimento: aFinalizar.id, p_hora_celular: hora, p_itens_feitos: itens }))
          }}
        />
      )}

      {at.map((a) => (
        <Cartao key={a.id} a={a} parada={nParada.get(a.id)} contatos={lista?.contatos ?? []} aEnviar={aEnviar.has(a.id)} acoes={acoes} />
      ))}
    </main>
  )
}
