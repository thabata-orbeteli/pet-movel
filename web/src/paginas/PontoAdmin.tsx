import AbasPrestadores from '../componentes/AbasPrestadores'
import { useCallback, useEffect, useState } from 'react'
import Botao from '../componentes/Botao'
import { carregarSemanaPonto, corrigirPonto, type DiaPontoAdmin, type SemanaPonto } from '../dados/pontoAdmin'
import { formatarDuracao } from '../lib/ponto'
import { minutosDoDia, montarCorrecao, semanaDe, type FormCorrecao } from '../lib/pontoAdmin'
import { hojeSP, horaCurta } from '../lib/van'
import SeletorSemana, { useSemanaNoEndereco } from '../componentes/SeletorSemana'
import AvisosDoAssunto from '../componentes/AvisosDoAssunto'

const DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']
const rotuloDia = (data: string) => {
  const [, m, d] = data.split('-')
  return `${DIAS[new Date(`${data}T12:00:00Z`).getUTCDay()]} ${d}/${m}`
}
const quando = (iso: string) => new Date(iso).toLocaleString('pt-BR', {
  day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo',
})

function Corrigir({ prestadorId, nome, data, dia, meio, aoSalvar, aoVoltar }: {
  prestadorId: string; nome: string; data: string; dia: DiaPontoAdmin | undefined; meio: boolean; aoSalvar: () => void; aoVoltar: () => void
}) {
  const ini = (iso: string | null | undefined) => horaCurta(iso ?? null) ?? ''
  const semAlmocoAntes = !!dia?.saida_almoco && dia.saida_almoco === dia.volta_almoco
  const [f, setF] = useState<FormCorrecao>({
    entrada: ini(dia?.entrada), saida_almoco: semAlmocoAntes ? '' : ini(dia?.saida_almoco),
    volta_almoco: semAlmocoAntes ? '' : ini(dia?.volta_almoco), saida: ini(dia?.saida), semAlmoco: semAlmocoAntes, motivo: '',
  })
  // meio expediente: só entrada e saída (Thábata 23/12); almoço já marcado continua à vista
  const comAlmoco = !meio || !!dia?.saida_almoco || !!dia?.volta_almoco
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  const campo = (k: 'entrada' | 'saida_almoco' | 'volta_almoco' | 'saida', rotulo: string, desligado = false) => (
    <label className="flex flex-col gap-1">
      <span className="text-sm font-semibold">{rotulo}</span>
      <input type="time" className="campo" value={f[k]} disabled={desligado} onChange={(e) => setF({ ...f, [k]: e.target.value })} />
    </label>
  )
  async function salvar() {
    const c = montarCorrecao(data, f)
    if ('erro' in c) { setErro(c.erro); return }
    setErro(null)
    setSalvando(true)
    try {
      await corrigirPonto(prestadorId, data, c)
    } catch (e) {
      setErro((e as Error).message)
      setSalvando(false)
      return
    }
    aoSalvar()
  }
  return (
    <div role="group" aria-label={`Corrigir ${nome} ${rotuloDia(data)}`} className="flex flex-col gap-2 rounded-xl border border-borda p-3 bg-fundo">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {campo('entrada', 'Entrada')}
        {comAlmoco && campo('saida_almoco', 'Saída para o almoço', f.semAlmoco)}
        {comAlmoco && campo('volta_almoco', 'Volta do almoço', f.semAlmoco)}
        {campo('saida', 'Saída')}
      </div>
      {comAlmoco && <label className="flex items-center gap-2 min-h-11">
        <input type="checkbox" className="w-5 h-5" checked={f.semAlmoco} onChange={(e) => setF({ ...f, semAlmoco: e.target.checked })} />
        Não fez almoço (não desconta nada)
      </label>}
      <label className="flex flex-col gap-1">
        <span className="text-sm font-semibold">Motivo (opcional)</span>
        <input className="campo" value={f.motivo} onChange={(e) => setF({ ...f, motivo: e.target.value })} />
      </label>
      {erro && <p role="alert" className="text-erro font-semibold">{erro}</p>}
      <div className="flex gap-2">
        <Botao disabled={salvando} onClick={() => void salvar()}>Salvar correção</Botao>
        <Botao variante="voltar" onClick={aoVoltar}>Voltar</Botao>
      </div>
    </div>
  )
}

export default function PontoAdmin() {
  const hoje = hojeSP()
  // ?dia=AAAA-MM-DD abre a semana desse dia (abas de Prestadores e link do pagamento semanal)
  const [ref, setRef] = useSemanaNoEndereco(hoje)
  const [semana, setSemana] = useState<SemanaPonto | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [corrigindo, setCorrigindo] = useState<string | null>(null) // prestador|data
  const dias = semanaDe(ref)

  const carregar = useCallback(async () => {
    const d = semanaDe(ref)
    try {
      setSemana(await carregarSemanaPonto(d[0], d[6]))
      setErro(null)
    } catch (e) {
      setErro((e as Error).message)
    }
  }, [ref])
  useEffect(() => { void carregar() }, [carregar])

  return (
    <main className="p-4 sm:p-6 flex flex-col gap-4 max-w-4xl w-full mx-auto">
      <h1 className="font-titulo font-bold text-3xl uppercase">Ponto</h1>
      <AbasPrestadores />
      <SeletorSemana semana={ref} de={dias[0]} ate={dias[6]} hoje={hoje} onTrocar={setRef} />
      <AvisosDoAssunto assunto="ponto" />
      <p className="text-sm text-suave">Quem recebe por hora. Domingo conta na semana seguinte. Almoço não marcado: desconta 30 minutos (no meio expediente, nada); sem saída: pendente.</p>
      {erro && <p role="alert" className="text-erro font-semibold">{erro}</p>}
      {semana?.pessoas.length === 0 && <p className="text-suave">Ninguém recebe por hora.</p>}
      {semana?.pessoas.map((p) => {
        const doPrestador = semana.dias[p.id] ?? []
        const total = doPrestador.reduce((t, d) => t + (minutosDoDia(d) ?? 0), 0)
        return (
          <section key={p.id} aria-label={p.nome} className="rounded-2xl border border-borda bg-white p-4 flex flex-col gap-2">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-xl font-bold">{p.nome}</h2>
              <p className="font-bold">Semana: {formatarDuracao(total)}</p>
            </div>
            <ul className="flex flex-col divide-y divide-borda rolagem">
              {dias.map((data) => {
                const dia = doPrestador.find((d) => d.data === data)
                const pend = semana.pendentes.find((x) => x.prestador_id === p.id && x.data === data)
                const chave = `${p.id}|${data}`
                if (!dia && !pend && corrigindo !== chave) {
                  return (
                    <li key={data} className="py-2 flex items-center justify-between gap-2 text-suave">
                      {/* Thábata 23/12: não veio, não tem o que corrigir. Escalado sem ponto vem do banco como pendente, com o botão */}
                      <span>{rotuloDia(data)} · {data < hoje ? 'não trabalhou' : 'sem ponto'}</span>
                      {data === hoje && <Botao variante="secundario" className="text-sm" aria-label={`Corrigir ${p.nome} ${rotuloDia(data)}`}
                        onClick={() => setCorrigindo(chave)}>Corrigir</Botao>}
                    </li>
                  )
                }
                const min = dia ? minutosDoDia(dia) : null
                const semAlmoco = !!dia?.saida_almoco && dia.saida_almoco === dia.volta_almoco
                return (
                  <li key={data} className={`py-2 flex flex-col gap-2 ${pend ? 'bg-erro-fundo -mx-2 px-2 rounded-lg' : ''}`}>
                    {/* botão sempre na linha do dia: embaixo, no celular, parecia ser do dia seguinte (Thábata 24/12) */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-semibold">
                          {rotuloDia(data)} · {min === null ? 'pendente' : formatarDuracao(min)}{dia?.meio && <span className="font-normal text-suave"> · meio expediente</span>}
                          {pend && <span className="ml-2 text-erro">{pend.motivo}</span>}
                        </p>
                        {dia && (
                          <p className="text-sm">
                            Entrada {horaCurta(dia.entrada) ?? '—'} {dia.meio && !dia.saida_almoco && !dia.volta_almoco ? '' : `· almoço ${semAlmoco ? 'não fez' : `${horaCurta(dia.saida_almoco) ?? '—'}–${horaCurta(dia.volta_almoco) ?? '—'}`} `}· saída {horaCurta(dia.saida) ?? '—'}
                          </p>
                        )}
                        {dia?.corrigido_em && (
                          <p className="text-sm text-suave">
                            Corrigido por {dia.corrigido_por ?? '—'} em {quando(dia.corrigido_em)}{dia.motivo_correcao ? ` · ${dia.motivo_correcao}` : ''}
                          </p>
                        )}
                      </div>
                      {corrigindo !== chave && (
                        <Botao variante="secundario" className="text-sm shrink-0" aria-label={`Corrigir ${p.nome} ${rotuloDia(data)}`}
                          onClick={() => setCorrigindo(chave)}>Corrigir</Botao>
                      )}
                    </div>
                    {corrigindo === chave && (
                      <Corrigir prestadorId={p.id} nome={p.nome} data={data} dia={dia} meio={semana.meios?.includes(data) ?? false}
                        aoVoltar={() => setCorrigindo(null)}
                        aoSalvar={() => { setCorrigindo(null); void carregar() }} />
                    )}
                  </li>
                )
              })}
            </ul>
          </section>
        )
      })}
    </main>
  )
}
