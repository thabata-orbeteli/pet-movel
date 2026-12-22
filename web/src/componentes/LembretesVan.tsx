import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { carregarPonto, mostrarAbaPonto, type DadosPonto } from '../dados/ponto'
import { carregarRotinaVan, type DadosRotinaVan } from '../dados/rotina'
import { carregarCaixaEAtendimentos } from '../dados/lembretesVan'
import { filaDaVan, type Acao } from '../lib/fila'
import { calcularLembretes, itensAntesDeIrEmbora, type EntradaLembretes, type Lembretes } from '../lib/lembretesVan'
import { aplicarPendentesRotina, itensDoDia } from '../lib/rotina'
import { useHoje } from '../lib/useHoje'

/** De quanto em quanto tempo os lembretes se atualizam sozinhos (além de ao trocar de aba e ao enviar algo). */
const RECARREGAR_MS = 5 * 60_000

type Base = Omit<EntradaLembretes, 'aEnviar' | 'rotina'> & { rotina: DadosRotinaVan | null; pontoFalhou: boolean }

/**
 * Tata 21/12: o que ainda falta fazer na van (Rotina, Caixa, Ponto). Também diz se a aba Ponto aparece
 * (antes era o useAbaPonto do layout), para buscar o ponto uma vez só.
 */
export function useLembretesVan(vanId: string | null, comRotina: boolean): { abaPonto: boolean; lembretes: Lembretes } {
  const hoje = useHoje()
  const { pathname } = useLocation()
  const [base, setBase] = useState<Base | null>(null)
  const [aEnviar, setAEnviar] = useState<Acao[]>([])
  const pedido = useRef(0)

  const carregar = useCallback(async () => {
    const n = ++pedido.current
    const [ponto, rotina, resto] = await Promise.all([
      carregarPonto(hoje).then((d): DadosPonto | null => d, () => null),
      vanId && comRotina ? carregarRotinaVan(vanId, hoje).then((d): DadosRotinaVan | null => d, () => null) : Promise.resolve(null),
      vanId ? carregarCaixaEAtendimentos(vanId, hoje) : Promise.resolve({ caixa: null, atendimentos: null }),
    ])
    if (n === pedido.current) setBase({ ponto, pontoFalhou: ponto === null, rotina, ...resto })
  }, [vanId, comRotina, hoje])

  // ao abrir, ao trocar de aba, quando o dia vira e a cada 5 minutos
  useEffect(() => { void carregar() }, [carregar, pathname])
  // ao sair da tela, resposta que chega depois não mexe mais no estado (CI: "window is not defined" após o teste)
  useEffect(() => () => { pedido.current = -1 }, [])
  useEffect(() => {
    const t = setInterval(() => void carregar(), RECARREGAR_MS)
    return () => clearInterval(t)
  }, [carregar])
  useEffect(() => {
    const fila = filaDaVan()
    if (!fila) return
    const parar = fila.aoMudar((acoes) => setAEnviar(acoes.filter((a) => a.situacao === 'a_enviar')))
    const pararEntregas = fila.aoEntregar(() => void carregar())
    void fila.listar().then((acoes) => setAEnviar(acoes.filter((a) => a.situacao === 'a_enviar')))
    return () => { parar(); pararEntregas() }
  }, [carregar])

  const abaPonto = base ? mostrarAbaPonto(base.ponto, base.pontoFalhou) : false
  let rotina = null
  if (base?.rotina && vanId) {
    const r = base.rotina
    const nome = (id: string) => r.equipe.find((p) => p.id === id)?.nome ?? ''
    rotina = itensDoDia(r.tarefas, aplicarPendentesRotina(r.registros, aEnviar, nome, vanId), vanId, hoje)
  }
  const lembretes = calcularLembretes({
    rotina, caixa: base?.caixa ?? null, atendimentos: base?.atendimentos ?? null,
    ponto: abaPonto ? base?.ponto ?? null : null, aEnviar,
  })
  return { abaPonto, lembretes }
}

/** Bolinha vermelha na aba: um número, ou "!" quando é só um aviso. */
export function Bolinha({ valor, rotulo }: { valor: number | '!'; rotulo: string }) {
  return (
    <span aria-label={rotulo} className="ml-1.5 min-w-6 h-6 px-1.5 inline-flex items-center justify-center rounded-full bg-erro text-white text-sm font-bold leading-none">
      {valor}
    </span>
  )
}

/** Faixa no topo, em todas as abas, quando o último atendimento do dia foi finalizado e ainda falta algo. Sem som. */
export function AntesDeIrEmbora({ lembretes }: { lembretes: Lembretes }) {
  const itens = itensAntesDeIrEmbora(lembretes)
  const ir = useNavigate()
  if (!itens.length) return null
  return (
    <section aria-label="Antes de ir embora" className="px-4 pt-3">
      <div role="status" className="rounded-lg bg-amarelo p-3 flex flex-col gap-2">
        <p className="font-bold">Antes de ir embora:</p>
        <div className="flex flex-wrap gap-2">
          {itens.map((i) => (
            <button key={i.para} type="button" onClick={() => void ir(i.para)}
              className="min-h-11 px-3 inline-flex items-center rounded-lg bg-escuro text-white font-bold">
              {i.texto}
            </button>
          ))}
        </div>
      </div>
    </section>
  )
}
