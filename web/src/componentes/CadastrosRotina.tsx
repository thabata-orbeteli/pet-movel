/** Cadastros › Rotina (U14): tarefas recorrentes das vans e o histórico de respostas por tarefa e van. */
import { useState, type FormEvent } from 'react'
import Botao from './Botao'
import { useCarregar } from './Carregavel'
import ListaBusca from './ListaBusca'
import { listarVans } from '../dados/cadastros'
import { listarTarefasRotina, respostasRotina, salvarTarefaRotina, type TarefaForm } from '../dados/rotina'
import { DIAS_CURTOS, historico, somarDias, textoFrequencia, type TarefaRotina } from '../lib/rotina'
import { useHoje } from '../lib/useHoje'
import { formatarData } from '../lib/precos'

const caixa = 'bg-white rounded-2xl border border-borda p-4 flex flex-col gap-3'
const TODAS = 'todas'

export function SecaoRotina() {
  const hoje = useHoje()
  const tarefas = useCarregar(listarTarefasRotina)
  const vans = useCarregar(listarVans)
  const [editando, setEditando] = useState<TarefaForm | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [verHistorico, setVerHistorico] = useState<string | null>(null)
  const nomeVan = (id: string | null) => (id ? vans.dados?.find((v) => v.id === id)?.nome ?? '' : 'Todas as vans')

  function novo() {
    setErro(null)
    setEditando({ nome: '', vanId: null, diasSemana: [], aCadaDias: null, dataInicio: hoje, ativo: true })
  }

  async function salvar(e: FormEvent) {
    e.preventDefault()
    if (!editando) return
    if (!editando.nome.trim()) { setErro('Escreva o nome da tarefa.'); return }
    if (editando.diasSemana ? editando.diasSemana.length === 0 : !(editando.aCadaDias && editando.aCadaDias >= 1)) {
      setErro(editando.diasSemana ? 'Marque pelo menos um dia da semana.' : 'Diga de quantos em quantos dias.'); return
    }
    try {
      await salvarTarefaRotina(editando)
      setEditando(null); setErro(null); tarefas.recarregar()
    } catch (err) {
      setErro((err as Error).message)
    }
  }

  const opcoesVan = [{ valor: TODAS, rotulo: 'Todas as vans' },
    ...(vans.dados ?? []).filter((v) => v.ativa).map((v) => ({ valor: v.id, rotulo: v.nome }))]

  return (
    <section className={caixa} aria-labelledby="sec-rotina">
      <div className="flex items-center justify-between gap-3">
        <h2 id="sec-rotina" className="text-2xl font-bold">Rotina das vans</h2>
        <Botao variante="secundario" onClick={novo}>+ Tarefa</Botao>
      </div>
      <p className="text-sm text-suave">Tarefas que se repetem (ex.: tirar o lixo seg/qua/sex, pretinho no pneu a cada 15 dias). A equipe responde "Fiz" ou "Não fiz" na aba Rotina; "Não fiz" e tarefa sem resposta no dia caem no sino.</p>
      {editando && (
        <form onSubmit={salvar} aria-label="Tarefa da rotina" className="flex flex-col gap-3 bg-fundo rounded-xl p-3">
          <label className="flex flex-col gap-1 font-semibold">
            Tarefa
            <input className="campo" maxLength={120} value={editando.nome} onChange={(e) => setEditando({ ...editando, nome: e.target.value })} />
          </label>
          <ListaBusca rotulo="Van" opcoes={opcoesVan} valor={editando.vanId ?? TODAS}
            onChange={(v) => setEditando({ ...editando, vanId: !v || v === TODAS ? null : v })} />
          <fieldset className="flex flex-col gap-2">
            <legend className="font-semibold">Frequência</legend>
            <label className="flex items-center gap-2 min-h-11">
              <input type="radio" name="freq" checked={!!editando.diasSemana}
                onChange={() => setEditando({ ...editando, diasSemana: [], aCadaDias: null })} /> Dias da semana
            </label>
            {editando.diasSemana && (
              <div className="flex flex-wrap gap-2">
                {DIAS_CURTOS.map((d, i) => {
                  const marcado = editando.diasSemana!.includes(i)
                  return (
                    <button key={d} type="button" aria-pressed={marcado}
                      className={`min-h-11 min-w-11 px-2 rounded-lg font-bold ${marcado ? 'bg-amarelo' : 'bg-white border border-escuro'}`}
                      onClick={() => setEditando({ ...editando, diasSemana: marcado ? editando.diasSemana!.filter((x) => x !== i) : [...editando.diasSemana!, i] })}>
                      {d}
                    </button>
                  )
                })}
              </div>
            )}
            <label className="flex items-center gap-2 min-h-11">
              <input type="radio" name="freq" checked={!editando.diasSemana}
                onChange={() => setEditando({ ...editando, diasSemana: null, aCadaDias: editando.aCadaDias ?? 15 })} /> A cada N dias
            </label>
            {!editando.diasSemana && (
              <label className="flex items-center gap-2 font-semibold">
                A cada
                <input type="number" min={1} max={365} className="campo w-24" aria-label="A cada quantos dias" value={editando.aCadaDias ?? ''}
                  onChange={(e) => setEditando({ ...editando, aCadaDias: e.target.value ? Number(e.target.value) : null })} />
                dias
              </label>
            )}
          </fieldset>
          <label className="flex flex-col gap-1 font-semibold">
            {editando.diasSemana ? 'Começa em' : 'Primeira vez em'}
            <input type="date" className="campo" value={editando.dataInicio} required
              onChange={(e) => setEditando({ ...editando, dataInicio: e.target.value })} />
          </label>
          <label className="flex items-center gap-2 min-h-11">
            <input type="checkbox" checked={editando.ativo} onChange={(e) => setEditando({ ...editando, ativo: e.target.checked })} /> Ativa
          </label>
          <div className="flex gap-2">
            <Botao type="submit">Salvar</Botao>
            <Botao variante="secundario" onClick={() => { setEditando(null); setErro(null) }}>Cancelar</Botao>
          </div>
        </form>
      )}
      {(erro || tarefas.erro) && <p role="alert" className="text-erro">{erro ?? tarefas.erro}</p>}
      <ul className="divide-y divide-borda">
        {(tarefas.dados ?? []).map((t) => (
          <li key={t.id} className="py-2 flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className={t.ativo ? '' : 'text-suave'}>
                <span className="font-semibold">{t.nome}</span>
                <span className="block text-sm text-suave">{nomeVan(t.vanId)} · {textoFrequencia(t)}{!t.ativo && ' · desativada'}</span>
              </span>
              <span className="flex flex-wrap gap-2">
                <Botao variante="discreto" className="min-w-24" aria-expanded={verHistorico === t.id}
                  onClick={() => setVerHistorico(verHistorico === t.id ? null : t.id)}>Histórico</Botao>
                <Botao variante="discreto" className="min-w-24" onClick={() => { setErro(null); setEditando({ ...t }) }}>Editar</Botao>
              </span>
            </div>
            {verHistorico === t.id && (
              <HistoricoTarefa tarefa={t} hoje={hoje}
                vans={(vans.dados ?? []).filter((v) => !t.vanId || v.id === t.vanId).map((v) => ({ valor: v.id, rotulo: v.nome }))} />
            )}
          </li>
        ))}
        {tarefas.dados?.length === 0 && <li className="py-2 text-suave">Nenhuma tarefa cadastrada.</li>}
      </ul>
    </section>
  )
}

function HistoricoTarefa({ tarefa, vans, hoje }: { tarefa: TarefaRotina; vans: { valor: string; rotulo: string }[]; hoje: string }) {
  const [van, setVan] = useState<string | null>(vans[0]?.valor ?? null)
  const [de, setDe] = useState(somarDias(hoje, -30))
  const [ate, setAte] = useState(hoje)
  const respostas = useCarregar(() => respostasRotina(tarefa.id, de, ate), `${tarefa.id}|${de}|${ate}`)
  const linhas = van && respostas.dados ? historico(tarefa, respostas.dados, van, de, ate, hoje) : []
  return (
    <div aria-label={`Histórico de ${tarefa.nome}`} className="bg-fundo rounded-xl p-3 flex flex-col gap-2">
      <div className="grid gap-2 sm:grid-cols-3 items-end">
        <ListaBusca rotulo="Van" opcoes={vans} valor={van} onChange={setVan} />
        <label className="flex flex-col gap-1 font-semibold">De<input type="date" className="campo" value={de} onChange={(e) => e.target.value && setDe(e.target.value)} /></label>
        <label className="flex flex-col gap-1 font-semibold">Até<input type="date" className="campo" value={ate} onChange={(e) => e.target.value && setAte(e.target.value)} /></label>
      </div>
      {respostas.erro && <p role="alert" className="text-erro">{respostas.erro}</p>}
      <table className="text-sm">
        <thead><tr className="text-left"><th>Dia</th><th>Resposta</th><th>Quem</th><th>Comentário</th></tr></thead>
        <tbody>
          {linhas.map((l, i) => (
            <tr key={`${l.data}|${i}`} className={l.situacao === 'Fiz' ? '' : 'font-semibold'}>
              <td>{formatarData(l.data)}</td><td>{l.situacao}</td><td>{l.quem}</td><td>{l.comentario}</td>
            </tr>
          ))}
          {respostas.dados && linhas.length === 0 && <tr><td colSpan={4} className="text-suave">Nada no período.</td></tr>}
        </tbody>
      </table>
    </div>
  )
}
