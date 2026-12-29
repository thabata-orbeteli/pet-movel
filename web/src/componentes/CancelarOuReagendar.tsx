import { useEffect, useMemo, useState } from 'react'
import Botao from './Botao'
import ListaBusca from './ListaBusca'
import { useCarregar } from './Carregavel'
import { carregarSugestoesEncaixe } from '../dados/capacidade'
import { carregarDia, editarAtendimento, moverAtendimento, mudarQuinzena, regraDoAtendimento } from '../dados/planejamento'
import { diaCurto } from '../lib/agendaTela'
import { cargaItens } from '../lib/capacidade'
import { diaDaSemana, proximasDatas } from '../lib/frequencia'
import { DATAS_NA_PREVISAO, melhoresDias, posicaoNaRota, vansDaQuinzena } from '../lib/mudarQuinzena'
import { localDoAtendimento } from '../lib/ordemDia'
import { descreverCliente, somarDias, type AtendimentoDia } from '../lib/planejamento'
import { hojeISO } from '../lib/prestadores'

type Escolha = 'cancelar' | 'reagendar' | 'quinzena'
const datas = (l: string[]) => l.map((d) => diaCurto(d).slice(-5)).join(' · ')

/**
 * Tata 29/12: tudo que muda a data fica aqui; o resto (van, pets, horário…) é no Editar. Só a opção escolhida mostra
 * detalhe, e a rota fica recolhida: a tela não pode ficar poluída.
 */
export default function CancelarOuReagendar({ a, desde, soCancelar, onCancelar, onMudou, onVoltar, onExcluir }: {
  a: AtendimentoDia
  /** primeira data aceita ao reagendar (hoje ou o início dos dados reais) */
  desde: string
  /** dia que não aceita mais mudar de data */
  soCancelar?: boolean
  onCancelar: () => void
  onMudou: (data: string, quinzena: boolean) => void
  onVoltar: () => void
  /** só fora da agenda fixa: lançado por engano */
  onExcluir?: () => void
}) {
  const [escolha, setEscolha] = useState<Escolha | null>(soCancelar ? 'cancelar' : null)
  const fixo = a.frequencia != null
  const regra = useCarregar(() => (fixo ? regraDoAtendimento(a.id) : Promise.resolve(null)), a.id)
  const seguintes = regra.dados ? proximasDatas(regra.dados, somarDias(a.data_projetada ?? a.data, 1), 3) : []
  const continua = seguintes.length > 0 && <p className="text-sm text-suave">As próximas continuam: {datas(seguintes)}</p>
  const opcoes: [Escolha, string][] = [
    ['cancelar', fixo ? 'Cancelar somente esta data' : 'Cancelar o atendimento'],
    ...(soCancelar ? [] : [['reagendar', fixo ? 'Reagendar somente esta data' : 'Reagendar'] as [Escolha, string]]),
    ...(!soCancelar && a.frequencia === 'quinzenal' ? [['quinzena', 'Cancelar esta data e alterar a quinzena'] as [Escolha, string]] : []),
  ]
  return (
    <div role="group" aria-label={`Cancelar ou reagendar ${descreverCliente(a.cliente)}`}
      className="flex flex-col gap-2 rounded-xl border border-borda bg-white p-3">
      <p className="font-semibold">Cancelar ou reagendar · {diaCurto(a.data)}</p>
      {!soCancelar && <p className="text-sm text-suave">O cliente vem em outra data? Use Reagendar.</p>}
      {opcoes.map(([valor, titulo]) => (
        <label key={valor} className="flex min-h-11 cursor-pointer items-center gap-2">
          <input type="radio" name={`mudar-${a.id}`} className="size-5 shrink-0" checked={escolha === valor} onChange={() => setEscolha(valor)} />
          <span className={escolha === valor ? 'font-semibold' : ''}>{titulo}</span>
        </label>
      ))}
      {escolha === 'cancelar' && continua}
      {(escolha === 'reagendar' || escolha === 'quinzena') && (
        <NovaData key={escolha} a={a} desde={escolha === 'quinzena' ? hojeISO() : desde} quinzena={escolha === 'quinzena'} continua={continua} onMudou={onMudou} onVoltar={onVoltar} />
      )}
      {(escolha === 'cancelar' || escolha === null) && (
        <div className="flex flex-wrap items-center gap-2">
          {escolha && <Botao onClick={onCancelar}>Confirmar cancelamento</Botao>}
          <Botao variante="voltar" onClick={onVoltar}>Voltar</Botao>
        </div>
      )}
      {escolha === 'cancelar' && onExcluir && (
        <Botao variante="discreto" className="self-start" onClick={onExcluir}>Foi lançado por engano: excluir</Botao>
      )}
    </div>
  )
}

function NovaData({ a, desde, quinzena, continua, onMudou, onVoltar }: {
  a: AtendimentoDia
  desde: string
  quinzena: boolean
  continua: React.ReactNode
  onMudou: (data: string, quinzena: boolean) => void
  onVoltar: () => void
}) {
  const hoje = hojeISO()
  const primeiro = a.data < hoje ? hoje : somarDias(a.data, 1)
  const quantas = quinzena ? DATAS_NA_PREVISAO : 1
  const [digitada, setDigitada] = useState<string | null>(null)
  const [van, setVan] = useState<string | null>(null)
  const [verRota, setVerRota] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  const sug = useCarregar(() => carregarSugestoesEncaixe(a.cliente.id, primeiro, quinzena ? 43 : 14, true), a.id)
  const d = sug.dados
  const carga = d ? Math.max(cargaItens(a.itens.map((i) => ({ pet: i.pet.id, servico: i.servico.id })), d.pesos), 1) : 1
  // já abre na melhor data para a rota: na quinzena, nos próximos 14 dias; só desta vez, até 6 dias depois
  const sugerida = useMemo(() => (d
    ? melhoresDias(d.opcoes, d.local, carga, d.limite, Array.from({ length: quinzena ? 14 : 6 }, (_, i) => somarDias(primeiro, i)), 1, quantas)[0]
    : undefined), [d, carga, primeiro, quinzena, quantas])
  const data = digitada ?? sugerida?.data ?? ''
  const vans = d && data ? vansDaQuinzena(d.opcoes, d.local, carga, d.limite, data, quantas) : []
  const atual = vans.find((v) => v.vanId === van) ?? vans[0]
  const dia = useCarregar(() => (data ? carregarDia(data) : Promise.resolve(null)), data)
  const paradas = (dia.dados?.data === data ? dia.dados.atendimentos : [])
    .filter((x) => x.van_id === atual?.vanId && x.situacao !== 'cancelado' && x.cliente.id !== a.cliente.id)
  const pos = d && atual ? posicaoNaRota(paradas.map(localDoAtendimento), d.local) : 1
  const rota = paradas.map((p) => ({ id: p.id, nome: descreverCliente(p.cliente), novo: false }))
  rota.splice(pos - 1, 0, { id: 'novo', nome: descreverCliente(a.cliente), novo: true })
  useEffect(() => setErro(null), [data])

  const perto = atual?.datas.find((x) => x.proximidade < 4)
  const cheia = atual?.datas.find((x) => !x.cabe)

  async function salvar() {
    if (!data) return setErro('Escolha a nova data.')
    if (data < desde) return setErro('Não dá para reagendar para uma data que já passou.')
    if (diaDaSemana(data) === 7) return setErro('Não há atendimento no domingo.')
    if (data === a.data) return setErro('Escolha uma data diferente.')
    setSalvando(true)
    setErro(null)
    try {
      if (quinzena) {
        await mudarQuinzena(a.id, data, atual?.vanId ?? null, atual ? pos : null)
      } else {
        await editarAtendimento(a.id, { data, ...(atual && atual.vanId !== a.van_id ? { van_id: atual.vanId } : {}) }, null)
        // já mudou de data; se só a ordem falhar, ele fica no fim da lista, como antes
        if (atual) await moverAtendimento(a.id, atual.vanId, pos).catch(() => undefined)
      }
      onMudou(data, quinzena)
    } catch (x) {
      setErro((x as Error).message)
      setSalvando(false)
    }
  }

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <label className="flex min-w-0 flex-col gap-1 font-semibold">{quinzena ? 'Nova quinzena a partir de' : 'Nova data'}
        <input type="date" className="campo w-full min-w-0 font-normal" min={desde} value={data}
          onChange={(e) => { setDigitada(e.target.value); setVan(null) }} />
      </label>
      {quinzena && data ? <p className="text-sm text-suave">{diaCurto(a.data).slice(-5)} sai da agenda. Próximas: {datas([0, 14, 28].map((n) => somarDias(data, n)))}</p> : continua}
      {atual && (
        <p className="text-sm">
          <span className="font-semibold">{atual.vanNome}</span> {cheia ? <span className="font-semibold text-erro">passa do limite em {diaCurto(cheia.data)}</span>
            : perto ? perto.motivo : 'tem vaga, mas ninguém perto'}
          {' · '}
          <button type="button" className="min-h-11 font-semibold underline underline-offset-2" aria-expanded={verRota} onClick={() => setVerRota(!verRota)}>
            {verRota ? 'Esconder rota' : 'Ver rota'}
          </button>
        </p>
      )}
      {verRota && atual && (
        <div className="flex flex-col gap-2 rounded-xl bg-fundo p-3 text-sm">
          <ol aria-label="Rota da nova data" className="m-0 list-none p-0">
            {rota.map((r, i) => (
              <li key={r.id} className={r.novo ? 'rounded-lg bg-aviso px-2 py-1 font-semibold' : 'px-2 py-1'}>{i + 1}. {r.nome}</li>
            ))}
          </ol>
          <ListaBusca rotulo="Trocar de van" opcoes={vans.map((v) => ({ valor: v.vanId, rotulo: v.vanNome }))} valor={atual.vanId} onChange={setVan} />
        </div>
      )}
      {(erro || sug.erro) && <p role="alert" className="text-sm font-semibold text-erro">{erro ?? sug.erro}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <Botao disabled={salvando || !data} onClick={() => void salvar()}>
          {salvando ? 'Salvando…' : quinzena ? 'Cancelar e alterar' : 'Reagendar'}
        </Botao>
        <Botao variante="voltar" onClick={onVoltar}>Voltar</Botao>
      </div>
    </div>
  )
}
