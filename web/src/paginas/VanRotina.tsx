import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSessao } from '../auth/sessao'
import { useHoje } from '../lib/useHoje'
import ListaBusca from '../componentes/ListaBusca'
import NaoAceitas from '../componentes/NaoAceitas'
import { carregarRotinaVan, type DadosRotinaVan } from '../dados/rotina'
import { filaDaVan, type Acao } from '../lib/fila'
import { FUNCOES_ROTINA, aplicarPendentesRotina, itensDoDia, textoAtrasada, type ItemRotina } from '../lib/rotina'
import { oResponsavel } from '../lib/empresa'

const BOTAO = 'min-h-11 px-4 inline-flex items-center justify-center rounded-lg font-bold'
type Enfileirar = (montar: (id: string, hora: string) => Record<string, unknown>) => Promise<boolean>

/**
 * U14: tarefas da rotina da van (cadastradas pelo Carlos). As do dia e as atrasadas, com "Fiz" ou "Não fiz"
 * + comentário e quem respondeu (escala de hoje). Tudo pela fila offline.
 */
export default function VanRotina() {
  const { usuario } = useSessao()
  const vanId = usuario?.van_id ?? null
  const hoje = useHoje()
  const [dados, setDados] = useState<DadosRotinaVan | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [pendentes, setPendentes] = useState<Acao[]>([])

  const carregar = useCallback(async () => {
    if (!vanId) return
    try {
      setDados(await carregarRotinaVan(vanId, hoje))
      setErro(null)
    } catch (e) {
      setErro((e as Error).message)
    }
  }, [vanId, hoje])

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
  const itens = useMemo(() => {
    const aEnviar = pendentes.filter((p) => FUNCOES_ROTINA.includes(p.funcao) && p.situacao === 'a_enviar')
    return itensDoDia(dados?.tarefas ?? [], aplicarPendentesRotina(dados?.registros ?? [], aEnviar, nome, vanId ?? ''), vanId ?? '', hoje)
  }, [dados, pendentes, nome, vanId, hoje])

  // quem responde: a escala de hoje; sem escala (ou sem sinal), toda a equipe ativa
  const opcoesQuem = useMemo(() => {
    const equipe = dados?.equipe ?? []
    const escala = equipe.filter((p) => dados?.escalados.includes(p.id))
    return (escala.length ? escala : equipe).map((p) => ({ valor: p.id, rotulo: p.nome }))
  }, [dados])

  if (!vanId) return <main className="p-4"><p>Este login não está ligado a uma van. Fale com {oResponsavel()}.</p></main>

  const enfileirar: Enfileirar = async (montar) => {
    const fila = filaDaVan()
    if (!fila) { setErro('Não foi possível guardar neste celular.'); return false }
    try {
      await fila.adicionar('registrar_rotina', montar)
      void fila.processar()
      return true
    } catch {
      setErro('Não foi possível guardar neste celular. Tente de novo.')
      return false
    }
  }

  return (
    <main className="p-4 flex flex-col gap-3 max-w-xl w-full mx-auto">
      <h1 className="font-titulo font-bold text-2xl uppercase">Rotina</h1>
      {erro && <p role="alert" className="text-erro font-bold">{erro}</p>}
      <NaoAceitas acoes={pendentes} funcoes={FUNCOES_ROTINA} />
      {dados?.semSinal && <p role="status" className="rounded-lg bg-aviso p-3 text-sm font-bold">Sem sinal · mostrando a rotina guardada no celular</p>}
      <ul aria-label="Tarefas da rotina" className="flex flex-col gap-2">
        {itens.map((i) => (
          <ItemTarefa key={`${i.tarefa.id}|${i.data}`} item={i} hoje={hoje} opcoesQuem={opcoesQuem} enfileirar={enfileirar} />
        ))}
        {dados && itens.length === 0 && <li className="text-suave">Nenhuma tarefa da rotina para hoje.</li>}
      </ul>
    </main>
  )
}

function ItemTarefa({ item, hoje, opcoesQuem, enfileirar }: {
  item: ItemRotina; hoje: string; opcoesQuem: { valor: string; rotulo: string }[]; enfileirar: Enfileirar
}) {
  const [modo, setModo] = useState<'ver' | 'fiz' | 'nao_fiz'>('ver')
  const [quem, setQuem] = useState<string | null>(null)
  const [comentario, setComentario] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const { tarefa: t, resposta: r } = item

  async function confirmar() {
    if (!quem) { setErro('Escolha quem da equipe.'); return }
    const feito = modo === 'fiz'
    const c = comentario.trim() || null
    if (await enfileirar((id, hora) => ({
      p_id: id, p_tarefa: t.id, p_data: item.data, p_feito: feito, p_quem: quem, p_comentario: c, p_hora_celular: hora,
    }))) {
      setModo('ver'); setErro(null); setComentario('')
    }
  }

  const cor = item.situacao === 'feito' ? 'border-borda bg-fundo' : item.atrasada ? 'border-erro bg-white' : 'border-borda bg-white'
  return (
    <li aria-label={`Tarefa ${t.nome}`} className={`rounded-xl border-2 p-3 flex flex-col gap-2 ${cor}`}>
      <p className="font-semibold">{t.nome}</p>
      {item.atrasada && item.situacao !== 'feito' && <p className="text-sm font-bold text-erro">{textoAtrasada(item.data, hoje)}</p>}
      {r && (
        <p className="text-sm font-semibold">
          {r.feito ? 'Fiz' : 'Não fiz'} · {r.quemNome}{r.comentario ? ` · ${r.comentario}` : ''}{r.aEnviar ? ' · a enviar' : ''}
        </p>
      )}
      {item.situacao !== 'feito' && modo === 'ver' && (
        <div className="flex gap-2">
          <button type="button" className={`${BOTAO} flex-1 min-h-14 bg-amarelo`} onClick={() => setModo('fiz')}>Fiz</button>
          <button type="button" className={`${BOTAO} flex-1 min-h-14 border-2 border-escuro bg-white`} onClick={() => setModo('nao_fiz')}>Não fiz</button>
        </div>
      )}
      {modo !== 'ver' && (
        <div role="group" aria-label={modo === 'fiz' ? 'Fiz' : 'Não fiz'} className="flex flex-col gap-2">
          <ListaBusca rotulo={modo === 'fiz' ? 'Quem fez' : 'Quem está respondendo'} opcoes={opcoesQuem} valor={quem} onChange={setQuem} />
          <label className="flex flex-col gap-1">
            <span className="font-semibold">{modo === 'fiz' ? 'Comentário (opcional)' : 'Por que não deu? (opcional)'}</span>
            <textarea className="rounded-lg border border-borda p-2 min-h-16" maxLength={300} value={comentario}
              onChange={(e) => setComentario(e.target.value)} />
          </label>
          <div className="flex gap-2">
            <button type="button" className={`${BOTAO} flex-1 bg-amarelo`} onClick={() => void confirmar()}>Confirmar</button>
            <button type="button" className={`${BOTAO} text-suave underline-offset-4 hover:underline`} onClick={() => { setModo('ver'); setErro(null) }}>Voltar</button>
          </div>
        </div>
      )}
      {erro && <p role="alert" className="text-erro font-bold">{erro}</p>}
    </li>
  )
}
