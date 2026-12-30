import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSessao } from '../auth/sessao'
import { useHoje } from '../lib/useHoje'
import NaoAceitas from '../componentes/NaoAceitas'
import { carregarPedidosVan, type DadosPedidosVan } from '../dados/pedidosEquipe'
import { itensReposicaoVan } from '../dados/itensReposicao'
import { filaDaVan, type Acao } from '../lib/fila'
import {
  ABAS_PEDIDO, FUNCOES_PEDIDOS, aplicarPendentes, diaMes, jaPedido, pedidosDoDia, type AbaPedido, type Pedido,
} from '../lib/pedidosEquipe'
import { oResponsavel } from '../lib/empresa'

const BOTAO = 'min-h-11 px-4 inline-flex items-center justify-center rounded-lg font-bold'
const DICA: Record<AbaPedido, string> = {
  reposicao: 'Produtos e materiais do banho e tosa: shampoo, perfume, adesivo, afiar tesoura…',
  reparo: 'O que quebrou ou falta na van: bateria do aquecedor, torneira, pilha…',
}

/**
 * U47: pedidos da equipe em duas abas (Reposição e Reparos). U111 (Thábata 22/12): Reposição com itens prontos (um toque
 * pede) e "+ Outro"; Reparos em texto livre. A van não diz nem vê quem pediu: o banco grava pela escala do dia.
 * A van vê só os pedidos de hoje (Thábata 14/12: no dia seguinte a lista começa vazia; sem "Também precisa");
 * o histórico fica com o Carlos. Tudo pela fila offline.
 * Reposição: um pedido por item por dia; o botão do item já pedido fica marcado (Tata 30/12).
 */
export default function VanPedidos() {
  const { usuario } = useSessao()
  const vanId = usuario?.van_id ?? null
  const data = useHoje()
  const [aba, setAba] = useState<AbaPedido>('reposicao')
  const [dados, setDados] = useState<DadosPedidosVan | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [pendentes, setPendentes] = useState<Acao[]>([])
  const [itens, setItens] = useState<string[]>([])
  const [outro, setOutro] = useState(false)
  const [texto, setTexto] = useState('')
  const [repetido, setRepetido] = useState<string | null>(null)
  /** toque duplo: o segundo chega antes de a lista mudar */
  const enviando = useRef(false)

  const carregar = useCallback(async () => {
    if (!vanId) return
    try {
      setDados(await carregarPedidosVan(vanId, data))
      setErro(null)
    } catch (e) {
      setErro((e as Error).message)
    }
  }, [vanId, data])

  useEffect(() => { void carregar() }, [carregar])
  useEffect(() => {
    let vivo = true
    void itensReposicaoVan().then((l) => { if (vivo) setItens([...l].sort((a, b) => a.localeCompare(b, 'pt-BR', { sensitivity: 'base' }))) })
    return () => { vivo = false }
  }, [])

  useEffect(() => {
    const fila = filaDaVan()
    if (!fila) return
    const parar = fila.aoMudar(setPendentes)
    const pararEntregas = fila.aoEntregar((acao) => {
      // fica na lista até a recarga: sem isto o botão desmarcaria por um instante
      if (FUNCOES_PEDIDOS.includes(acao.funcao)) {
        setDados((d) => d && { ...d, pedidos: aplicarPendentes(d.pedidos, [acao], () => '', vanId ?? '').map((p) => ({ ...p, aEnviar: false })) })
      }
      void carregar()
    })
    void fila.listar().then(setPendentes)
    const desligar = fila.ligar()
    return () => { parar(); pararEntregas(); desligar() }
  }, [carregar, vanId])

  const nome = useCallback((id: string) => dados?.equipe.find((p) => p.id === id)?.nome ?? '', [dados])
  const lista = useMemo(() => {
    const aEnviar = pendentes.filter((p) => FUNCOES_PEDIDOS.includes(p.funcao) && p.situacao === 'a_enviar')
    return aplicarPendentes(dados?.pedidos ?? [], aEnviar, nome, vanId ?? '')
  }, [dados, pendentes, nome, vanId])
  const daAba = pedidosDoDia(lista, aba, data)

  if (!vanId) return <main className="p-4"><p>Este login não está ligado a uma van. Fale com {oResponsavel()}.</p></main>

  async function enfileirar(funcao: string, montar: (id: string, hora: string) => Record<string, unknown>) {
    const fila = filaDaVan()
    if (!fila) { setErro('Não foi possível guardar neste celular.'); return false }
    try {
      await fila.adicionar(funcao, montar)
      void fila.processar()
      return true
    } catch {
      setErro('Não foi possível guardar neste celular. Tente de novo.')
      return false
    }
  }

  async function pedir(textoPronto?: string) {
    const t = (textoPronto ?? texto).trim()
    if (!t) { setErro('Escreva o que precisa.'); return }
    setErro(null)
    setRepetido(null)
    if (aba === 'reposicao' && jaPedido(daAba, t)) { setRepetido(t); return }
    if (enviando.current) return
    enviando.current = true
    try {
      // p_quem null: o banco grava quem pediu pela escala do dia (U111)
      if (await enfileirar('registrar_pedido_equipe', (id, hora) => ({ p_id: id, p_aba: aba, p_texto: t, p_quem: null, p_hora_celular: hora }))) {
        if (textoPronto == null) { setTexto(''); setOutro(false) }
      }
    } finally {
      enviando.current = false
    }
  }
  const comItens = aba === 'reposicao' && itens.length > 0
  const mostrarTexto = !comItens || outro

  return (
    <main className="p-4 flex flex-col gap-3 max-w-xl w-full mx-auto">
      <h1 className="font-titulo font-bold text-2xl uppercase">Pedidos da equipe</h1>
      <div role="tablist" aria-label="Abas de pedidos" className="grid grid-cols-2 gap-2">
        {ABAS_PEDIDO.map((a) => (
          <button key={a.valor} type="button" role="tab" aria-selected={aba === a.valor}
            className={`${BOTAO} min-h-14 ${aba === a.valor ? 'bg-amarelo' : 'bg-white border border-claro'}`}
            onClick={() => { setAba(a.valor); setRepetido(null) }}>
            {a.rotulo}
          </button>
        ))}
      </div>

      {erro && <p role="alert" className="text-erro font-bold">{erro}</p>}
      <NaoAceitas acoes={pendentes} funcoes={FUNCOES_PEDIDOS} />
      {dados?.semSinal && <p role="status" className="rounded-lg bg-aviso p-3 text-sm font-bold">Sem sinal · mostrando os pedidos guardados no celular</p>}

      <section aria-label="Novo pedido" className="rounded-xl border-2 border-amarelo bg-white p-4 flex flex-col gap-3">
        {comItens && (
          <div className="grid grid-cols-2 gap-2">
            {itens.map((i) => (jaPedido(daAba, i) ? (
              <button key={i} type="button" disabled aria-label={`${i}: pedido hoje`}
                className={`${BOTAO} min-h-14 flex-col bg-verde-fundo border border-verde text-verde`}>
                <span className="leading-tight">{i}</span>
                <span className="text-sm leading-tight font-semibold">✓ Pedido hoje</span>
              </button>
            ) : (
              <button key={i} type="button" className={`${BOTAO} min-h-14 bg-white border border-claro`} aria-label={`Pedir: ${i}`}
                onClick={() => void pedir(i)}>
                {i}
              </button>
            )))}
            {!outro && (
              <button type="button" className={`${BOTAO} min-h-14 bg-white border border-claro`} onClick={() => setOutro(true)}>+ Outro</button>
            )}
          </div>
        )}
        {mostrarTexto && (
          <>
            {!comItens && <p className="text-sm text-suave">{DICA[aba]}</p>}
            <label className="flex flex-col gap-1">
              <span className="font-semibold">O que precisa</span>
              <textarea className="rounded-lg border border-borda p-2 min-h-20" maxLength={300} value={texto}
                onChange={(e) => { setTexto(e.target.value); setRepetido(null) }} />
            </label>
            {repetido && <p role="alert" className="text-erro font-bold">{repetido} já foi pedido hoje.</p>}
            <button type="button" className={`${BOTAO} min-h-14 bg-amarelo`} onClick={() => void pedir()}>Pedir</button>
          </>
        )}
      </section>

      <ul aria-label="Pedidos" className="flex flex-col gap-2">
        {daAba.map((p) => (
          <ItemPedido key={p.id} pedido={p} doDia={daAba} enfileirar={enfileirar} />
        ))}
        {daAba.length === 0 && <li className="text-suave">Nenhum pedido hoje nesta aba.</li>}
      </ul>
    </main>
  )
}

function ItemPedido({ pedido: p, doDia, enfileirar }: {
  pedido: Pedido
  doDia: Pedido[]
  enfileirar: (funcao: string, montar: (id: string, hora: string) => Record<string, unknown>) => Promise<boolean>
}) {
  const [modo, setModo] = useState<'ver' | 'editar' | 'apagar'>('ver')
  const [texto, setTexto] = useState(p.texto)
  const [erro, setErro] = useState<string | null>(null)
  const aberto = !p.resolvidoEm

  async function feito(ok: Promise<boolean>) { if (await ok) { setModo('ver'); setErro(null) } }

  return (
    <li aria-label={`Pedido ${p.texto}`} className={`rounded-xl border p-3 flex flex-col gap-2 ${aberto ? 'border-borda bg-white' : 'border-borda bg-fundo'}`}>
      <p className="font-semibold">{p.texto}</p>
      <p className="text-sm text-suave">{diaMes(p.hora)}{p.aEnviar ? ' · a enviar' : ''}</p>
      {!aberto && (
        <p className="text-sm font-semibold">Resolvido em {diaMes(p.resolvidoEm!)}{p.comentario ? ` · ${p.comentario}` : ''}</p>
      )}
      {aberto && modo === 'ver' && (
        <div className="flex flex-wrap gap-2">
          <button type="button" className={`${BOTAO} border border-claro`} onClick={() => { setTexto(p.texto); setModo('editar') }}>Editar</button>
          <button type="button" className={`${BOTAO} border border-claro`} onClick={() => setModo('apagar')}>Apagar</button>
        </div>
      )}
      {modo === 'editar' && (
        <>
          <label className="flex flex-col gap-1">
            <span className="font-semibold">Pedido</span>
            <textarea className="rounded-lg border border-borda p-2 min-h-20" maxLength={300} value={texto} onChange={(e) => setTexto(e.target.value)} />
          </label>
          <div className="flex gap-2">
            <button type="button" className={`${BOTAO} flex-1 bg-amarelo`} onClick={() => {
              const t = texto.trim()
              if (!t) { setErro('Escreva o pedido.'); return }
              if (p.aba === 'reposicao' && jaPedido(doDia, t, p.id)) { setErro(`${t} já foi pedido hoje.`); return }
              void feito(enfileirar('editar_pedido_equipe', () => ({ p_pedido: p.id, p_texto: t })))
            }}>Guardar</button>
            <button type="button" className={`${BOTAO} text-suave underline-offset-4 hover:underline`} onClick={() => setModo('ver')}>Voltar</button>
          </div>
        </>
      )}
      {modo === 'apagar' && (
        <div role="group" aria-label="Apagar pedido" className="rounded-lg bg-aviso p-3 flex flex-col gap-2">
          <p className="font-bold">Apagar este pedido?</p>
          <div className="flex gap-2">
            {/* Tata 20/12: vermelho só na confirmação de apagar; "Não apagar" com contorno */}
            <button type="button" className={`${BOTAO} flex-1 bg-erro text-white`}
              onClick={() => void feito(enfileirar('apagar_pedido_equipe', () => ({ p_pedido: p.id })))}>Apagar</button>
            <button type="button" className={`${BOTAO} flex-1 border border-claro bg-white`} onClick={() => setModo('ver')}>Não apagar</button>
          </div>
        </div>
      )}
      {erro && <p role="alert" className="text-erro font-bold">{erro}</p>}
    </li>
  )
}
