import { useCallback, useEffect, useState } from 'react'
import ListaBusca from '../componentes/ListaBusca'
import NaoAceitas from '../componentes/NaoAceitas'
import { carregarPonto, type DadosPonto } from '../dados/ponto'
import { filaDaVan, type Acao } from '../lib/fila'
import {
  NOME_PONTO, formatarDuracao, juntarPendentes, marcacoesDoDia, minutosTrabalhados, proximaMarcacao, type TipoPonto,
} from '../lib/ponto'
import { horaCurta } from '../lib/van'
import { useHoje } from '../lib/useHoje'
import { OResponsavel, oResponsavel } from '../lib/empresa'

const BOTAO = 'min-h-14 px-4 inline-flex items-center justify-between rounded-xl font-bold text-lg'

export default function VanPonto() {
  const [dados, setDados] = useState<DadosPonto | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [pessoa, setPessoa] = useState<string | null>(null)
  const [pendentes, setPendentes] = useState<Acao[]>([])
  const [agora, setAgora] = useState(() => Date.now())
  const hoje = useHoje()

  const carregar = useCallback(async () => {
    try {
      setDados(await carregarPonto(hoje))
      setErro(null)
    } catch (e) {
      setErro((e as Error).message)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- recarrega quando o dia vira
  }, [hoje])
  useEffect(() => { void carregar() }, [carregar])
  useEffect(() => {
    const t = setInterval(() => setAgora(Date.now()), 60_000)
    return () => clearInterval(t)
  }, [])
  useEffect(() => {
    const fila = filaDaVan()
    if (!fila) return
    const parar = fila.aoMudar(setPendentes)
    const pararEntregas = fila.aoEntregar((a) => { if (a.funcao === 'bater_ponto') void carregar() })
    void fila.listar().then(setPendentes)
    const desligar = fila.ligar()
    return () => { parar(); pararEntregas(); desligar() }
  }, [carregar])

  const escolhida = pessoa ?? dados?.pessoas.find((p) => p.na_escala)?.id ?? (dados?.pessoas.length === 1 ? dados.pessoas[0].id : null)
  const nome = dados?.pessoas.find((p) => p.id === escolhida)?.nome
  const foraDaEscala = !!escolhida && !dados?.pessoas.find((p) => p.id === escolhida)?.na_escala
  const pendPonto = pendentes.filter((p) => p.funcao === 'bater_ponto' && p.situacao === 'a_enviar')
  const dia = escolhida ? { ...juntarPendentes(dados?.hoje[escolhida] ?? null, pendPonto, escolhida), meio: dados?.meio } : null
  const conta = dia ? minutosTrabalhados(dia, agora) : null
  const prox = dia ? proximaMarcacao(dia) : null

  async function marcar(tipo: TipoPonto) {
    const fila = filaDaVan()
    if (!fila || !escolhida) { setErro('Não foi possível guardar neste celular.'); return }
    try {
      await fila.adicionar('bater_ponto', (id, hora) => ({ p_id: id, p_prestador: escolhida, p_tipo: tipo, p_hora_celular: hora }))
      setErro(null)
      void fila.processar()
    } catch {
      setErro('Não foi possível guardar neste celular. Tente de novo.')
    }
  }

  return (
    <main className="p-4 flex flex-col gap-3 max-w-xl w-full mx-auto">
      <h1 className="font-titulo font-bold text-2xl uppercase">Ponto{nome ? ` do ${nome}` : ''}</h1>
      {erro && <p role="alert" className="text-erro font-bold">{erro}</p>}
      <NaoAceitas acoes={pendentes} funcoes={['bater_ponto']} />
      {dados?.semSinal && <p role="status" className="rounded-lg bg-aviso p-3 text-sm font-bold">Sem sinal · as marcações ficam guardadas e vão quando o sinal voltar</p>}
      {dados && dados.pessoas.length === 0 && <p>Ninguém desta empresa marca ponto por hora.</p>}
      {dados && dados.pessoas.length > 0 && (
        <ListaBusca rotulo="Quem está marcando" opcoes={dados.pessoas.map((p) => ({ valor: p.id, rotulo: p.nome, detalhe: p.na_escala ? 'na escala desta van' : undefined }))}
          valor={escolhida} onChange={setPessoa} obrigatorio />
      )}
      {foraDaEscala && <p className="text-sm font-bold">Não está na escala desta van hoje: {oResponsavel()} vai ser avisado.</p>}

      {dia && conta && (
        <>
          <section aria-label="Trabalhado hoje" className="rounded-xl bg-escuro text-white p-4">
            <p className="text-sm">Trabalhado hoje{conta.ateAgora ? ' até agora' : ''}</p>
            <p className="font-titulo font-bold text-4xl text-amarelo">{conta.minutos === null ? '—' : formatarDuracao(conta.minutos)}</p>
            {conta.almoco !== null && <p className="text-sm">Almoço de {conta.almoco} min</p>}
          </section>
          <div className="flex flex-col gap-2">
            {marcacoesDoDia(dia).map((t) => (
              <button key={t} type="button" disabled={!!dia[t]} onClick={() => void marcar(t)}
                className={`${BOTAO} ${dia[t] ? 'bg-fundo text-suave border border-borda' : t === prox ? 'bg-amarelo text-escuro' : 'bg-white border border-claro'}`}>
                <span>{NOME_PONTO[t]}</span>
                <span>{dia[t] ? horaCurta(dia[t]) : '—'}{pendPonto.some((p) => p.args.p_prestador === escolhida && p.args.p_tipo === t) ? ' · a enviar' : ''}</span>
              </button>
            ))}
          </div>
          <p className="text-sm text-suave">
            {dados?.meio ? 'Hoje é meio expediente: só entrada e saída, sem desconto de almoço.' : 'Esqueceu de marcar o almoço? Desconta 30 minutos.'} {OResponsavel()} pode corrigir depois.
          </p>
        </>
      )}
    </main>
  )
}
