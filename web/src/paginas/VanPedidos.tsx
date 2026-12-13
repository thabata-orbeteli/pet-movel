import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSessao } from '../auth/sessao'
import { useHoje } from '../lib/useHoje'
import ListaBusca from '../componentes/ListaBusca'
import NaoAceitas from '../componentes/NaoAceitas'
import { carregarPedidosVan, type DadosPedidosVan } from '../dados/pedidosEquipe'
import { filaDaVan, type Acao } from '../lib/fila'
import {
  ABAS_PEDIDO, FUNCOES_PEDIDOS, aplicarPendentes, diaMes, pedidosDaAba, textoVezes, type AbaPedido, type Pedido,
} from '../lib/pedidosEquipe'
import { oResponsavel } from '../lib/empresa'

const BOTAO = 'min-h-11 px-4 inline-flex items-center justify-center rounded-lg font-bold'
const DICA: Record<AbaPedido, string> = {
  reposicao: 'Produtos e materiais do banho e tosa: shampoo, perfume, adesivo, afiar tesoura…',
  reparo: 'O que quebrou ou falta na van: bateria do aquecedor, torneira, pilha…',
}

/**
 * U47: pedidos da equipe em duas abas (Reposição e Reparos). Texto livre, com quem pediu (escala de hoje).
 * Abertos primeiro, com "Também precisa" para não repetir; resolvido aparece por 7 dias. Tudo pela fila offline.
 */
export default function VanPedidos() {
  const { usuario } = useSessao()
  const vanId = usuario?.van_id ?? null
  const data = useHoje()
  const [aba, setAba] = useState<AbaPedido>('reposicao')
  const [dados, setDados] = useState<DadosPedidosVan | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [pendentes, setPendentes] = useState<Acao[]>([])
  const [quem, setQuem] = useState<string | null>(null)
  const [texto, setTexto] = useState('')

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
    const fila = filaDaVan()
    if (!fila) return
    const parar = fila.aoMudar(setPendentes)
    const pararEntregas = fila.aoEntregar(() => void carregar())
    void fila.listar().then(setPendentes)
    const desligar = fila.ligar()
    return () => { parar(); pararEntregas(); desligar() }
  }, [carregar])

  const nome = useCallback((id: string) => dados?.equipe.find((p) => p.id === id)?.nome ?? '', [dados])
  const lista = useMemo(() => {
    const aEnviar = pendentes.filter((p) => FUNCOES_PEDIDOS.includes(p.funcao) && p.situacao === 'a_enviar')
    return aplicarPendentes(dados?.pedidos ?? [], aEnviar, nome, vanId ?? '')
  }, [dados, pendentes, nome, vanId])
  const daAba = pedidosDaAba(lista, aba)

  // quem pode pedir: a escala de hoje; sem escala (ou sem sinal), toda a equipe ativa
  const opcoesQuem = useMemo(() => {
    const equipe = dados?.equipe ?? []
    const escala = equipe.filter((p) => dados?.escalados.includes(p.id))
    return (escala.length ? escala : equipe).map((p) => ({ valor: p.id, rotulo: p.nome }))
  }, [dados])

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

  async function pedir() {
    const t = texto.trim()
    if (!quem) { setErro('Escolha quem está pedindo.'); return }
    if (!t) { setErro('Escreva o que precisa.'); return }
    setErro(null)
    if (await enfileirar('registrar_pedido_equipe', (id, hora) => ({ p_id: id, p_aba: aba, p_texto: t, p_quem: quem, p_hora_celular: hora }))) {
      setTexto('')
    }
  }

  return (
    <main className="p-4 flex flex-col gap-3 max-w-xl w-full mx-auto">
      <h1 className="font-titulo font-bold text-2xl uppercase">Pedidos da equipe</h1>
      <div role="tablist" aria-label="Abas de pedidos" className="grid grid-cols-2 gap-2">
        {ABAS_PEDIDO.map((a) => (
          <button key={a.valor} type="button" role="tab" aria-selected={aba === a.valor}
            className={`${BOTAO} min-h-14 ${aba === a.valor ? 'bg-amarelo' : 'bg-white border-2 border-escuro'}`}
            onClick={() => setAba(a.valor)}>
            {a.rotulo}
          </button>
        ))}
      </div>

      {erro && <p role="alert" className="text-erro font-bold">{erro}</p>}
      <NaoAceitas acoes={pendentes} funcoes={FUNCOES_PEDIDOS} />
      {dados?.semSinal && <p role="status" className="rounded-lg bg-aviso p-3 text-sm font-bold">Sem sinal · mostrando os pedidos guardados no celular</p>}

      <section aria-label="Novo pedido" className="rounded-xl border-2 border-amarelo bg-white p-4 flex flex-col gap-3">
        <p className="text-sm text-suave">{DICA[aba]}</p>
        <ListaBusca rotulo="Quem está pedindo" opcoes={opcoesQuem} valor={quem} onChange={setQuem} />
        <label className="flex flex-col gap-1">
          <span className="font-semibold">O que precisa</span>
          <textarea className="rounded-lg border border-borda p-2 min-h-20" maxLength={300} value={texto}
            onChange={(e) => setTexto(e.target.value)} />
        </label>
        <button type="button" className={`${BOTAO} min-h-14 bg-amarelo`} onClick={() => void pedir()}>Pedir</button>
      </section>

      <ul aria-label="Pedidos" className="flex flex-col gap-2">
        {daAba.map((p) => (
          <ItemPedido key={p.id} pedido={p} opcoesQuem={opcoesQuem} enfileirar={enfileirar} />
        ))}
        {daAba.length === 0 && <li className="text-suave">Nenhum pedido nesta aba.</li>}
      </ul>
    </main>
  )
}

function ItemPedido({ pedido: p, opcoesQuem, enfileirar }: {
  pedido: Pedido
  opcoesQuem: { valor: string; rotulo: string }[]
  enfileirar: (funcao: string, montar: (id: string, hora: string) => Record<string, unknown>) => Promise<boolean>
}) {
  const [modo, setModo] = useState<'ver' | 'tambem' | 'editar' | 'apagar'>('ver')
  const [quem, setQuem] = useState<string | null>(null)
  const [texto, setTexto] = useState(p.texto)
  const [erro, setErro] = useState<string | null>(null)
  const vezes = textoVezes(p)
  const aberto = !p.resolvidoEm

  async function feito(ok: Promise<boolean>) { if (await ok) { setModo('ver'); setErro(null) } }

  return (
    <li aria-label={`Pedido ${p.texto}`} className={`rounded-xl border p-3 flex flex-col gap-2 ${aberto ? 'border-borda bg-white' : 'border-borda bg-fundo'}`}>
      <p className="font-semibold">{p.texto}</p>
      <p className="text-sm text-suave">{p.quemNome} · {diaMes(p.hora)}{p.aEnviar ? ' · a enviar' : ''}</p>
      {vezes && <p className="text-sm font-bold">{vezes}</p>}
      {!aberto && (
        <p className="text-sm font-semibold">Resolvido em {diaMes(p.resolvidoEm!)}{p.comentario ? ` · ${p.comentario}` : ''}</p>
      )}
      {aberto && modo === 'ver' && (
        <div className="flex flex-wrap gap-2">
          <button type="button" className={`${BOTAO} flex-1 bg-amarelo`} onClick={() => setModo('tambem')}>Também precisa</button>
          <button type="button" className={`${BOTAO} border border-escuro`} onClick={() => { setTexto(p.texto); setModo('editar') }}>Editar</button>
          <button type="button" className={`${BOTAO} border border-escuro`} onClick={() => setModo('apagar')}>Apagar</button>
        </div>
      )}
      {modo === 'tambem' && (
        <>
          <ListaBusca rotulo="Quem também precisa" opcoes={opcoesQuem.filter((o) => o.valor !== p.quemPediu)} valor={quem} onChange={setQuem} />
          <div className="flex gap-2">
            <button type="button" className={`${BOTAO} flex-1 bg-amarelo`} onClick={() => {
              if (!quem) { setErro('Escolha quem também precisa.'); return }
              void feito(enfileirar('reforcar_pedido_equipe', (id, hora) => ({ p_id: id, p_pedido: p.id, p_quem: quem, p_hora_celular: hora })))
            }}>Confirmar</button>
            <button type="button" className={`${BOTAO} border border-escuro`} onClick={() => setModo('ver')}>Voltar</button>
          </div>
        </>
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
              void feito(enfileirar('editar_pedido_equipe', () => ({ p_pedido: p.id, p_texto: t })))
            }}>Guardar</button>
            <button type="button" className={`${BOTAO} border border-escuro`} onClick={() => setModo('ver')}>Voltar</button>
          </div>
        </>
      )}
      {modo === 'apagar' && (
        <div role="group" aria-label="Apagar pedido" className="rounded-lg bg-aviso p-3 flex flex-col gap-2">
          <p className="font-bold">Apagar este pedido?</p>
          <div className="flex gap-2">
            <button type="button" className={`${BOTAO} flex-1 border border-escuro bg-white`}
              onClick={() => void feito(enfileirar('apagar_pedido_equipe', () => ({ p_pedido: p.id })))}>Apagar</button>
            <button type="button" className={`${BOTAO} flex-1 bg-amarelo`} onClick={() => setModo('ver')}>Não apagar</button>
          </div>
        </div>
      )}
      {erro && <p role="alert" className="text-erro font-bold">{erro}</p>}
    </li>
  )
}
