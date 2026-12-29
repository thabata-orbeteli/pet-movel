import { useEffect, useMemo, useState } from 'react'
import Botao from './Botao'
import ListaBusca from './ListaBusca'
import { useCarregar } from './Carregavel'
import { carregarSugestoesEncaixe } from '../dados/capacidade'
import { carregarDia, mudarQuinzena, regraDoAtendimento } from '../dados/planejamento'
import { diaCurto } from '../lib/agendaTela'
import { cargaItens, formatarCarga } from '../lib/capacidade'
import { diaDaSemana, proximasDatas } from '../lib/frequencia'
import { melhoresDias, posicaoNaRota, vansDaQuinzena } from '../lib/mudarQuinzena'
import { localDoAtendimento } from '../lib/ordemDia'
import { descreverCliente, somarDias, type AtendimentoDia } from '../lib/planejamento'
import { hojeISO } from '../lib/prestadores'

const lista = (l: string[]) => l.map(diaCurto).join(' · ')

/**
 * Tata 29/12: cancelar um quinzenal pergunta uma coisa só: sai só este dia ou muda a quinzena? Na segunda, o Carlos
 * escolhe o dia novo vendo as próximas datas e a rota da van; nada grava antes do botão amarelo.
 */
export default function CancelarQuinzenal({ a, onSoEste, onMudou, onVoltar }: {
  a: AtendimentoDia
  onSoEste: () => void
  onMudou: (data: string) => void
  onVoltar: () => void
}) {
  const [escolha, setEscolha] = useState<'dia' | 'quinzena' | null>(null)
  const regra = useCarregar(() => regraDoAtendimento(a.id), a.id)
  const seguintes = regra.dados ? proximasDatas(regra.dados, somarDias(a.data_projetada ?? a.data, 1), 3) : []
  const opcao = (valor: 'dia' | 'quinzena', titulo: string, texto: string) => (
    <label className={`flex cursor-pointer items-start gap-2 rounded-xl border p-3 ${escolha === valor ? 'border-amarelo bg-aviso' : 'border-borda'}`}>
      <input type="radio" name={`cancelar-${a.id}`} className="mt-1 size-5 shrink-0" checked={escolha === valor} onChange={() => setEscolha(valor)} />
      <span><span className="font-semibold">{titulo}</span><span className="block text-sm text-suave">{texto}</span></span>
    </label>
  )
  return (
    <div role="group" aria-label={`Cancelar ${descreverCliente(a.cliente)}`} className="flex flex-col gap-3 rounded-xl border border-borda bg-white p-3">
      <p className="font-semibold">Cancelar {diaCurto(a.data)}: e a quinzena?</p>
      {regra.erro && <p role="alert" className="text-sm font-semibold text-erro">{regra.erro}</p>}
      {opcao('dia', 'Só este dia', seguintes.length ? `A quinzena continua: ${lista(seguintes)}` : 'A quinzena continua igual.')}
      {opcao('quinzena', 'Mudar a quinzena', 'Este dia sai e a quinzena passa a contar do dia que você escolher.')}
      {escolha === 'quinzena'
        ? <MudarQuinzena a={a} onMudou={onMudou} onVoltar={onVoltar} />
        : (
          <div className="flex flex-wrap items-center gap-2">
            <Botao disabled={!escolha} onClick={onSoEste}>Cancelar só este dia</Botao>
            <Botao variante="voltar" onClick={onVoltar}>Voltar</Botao>
          </div>
        )}
    </div>
  )
}

function MudarQuinzena({ a, onMudou, onVoltar }: { a: AtendimentoDia; onMudou: (data: string) => void; onVoltar: () => void }) {
  const hoje = hojeISO()
  const primeiro = a.data < hoje ? hoje : somarDias(a.data, 1)
  const [data, setData] = useState('')
  const [van, setVan] = useState<string | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  // 14 dias para escolher + as 2 datas seguintes de cada um
  const sug = useCarregar(() => carregarSugestoesEncaixe(a.cliente.id, primeiro, 43, true), a.id)
  const d = sug.dados
  const carga = d ? Math.max(cargaItens(a.itens.map((i) => ({ pet: i.pet.id, servico: i.servico.id })), d.pesos), 1) : 1
  const melhores = useMemo(() => {
    if (!d) return []
    return melhoresDias(d.opcoes, d.local, carga, d.limite, Array.from({ length: 14 }, (_, i) => somarDias(primeiro, i)))
  }, [d, carga, primeiro])
  // abre já no melhor dia para a rota
  useEffect(() => { if (melhores.length && !data) setData(melhores[0].data) }, [melhores, data])
  const vans = d && data ? vansDaQuinzena(d.opcoes, d.local, carga, d.limite, data) : []
  const atual = vans.find((v) => v.vanId === van) ?? vans[0]
  const dia = useCarregar(() => (data ? carregarDia(data) : Promise.resolve(null)), data)
  const paradas = (dia.dados?.data === data ? dia.dados.atendimentos : [])
    .filter((x) => x.van_id === atual?.vanId && x.situacao !== 'cancelado' && x.cliente.id !== a.cliente.id)
  const pos = d && atual ? posicaoNaRota(paradas.map(localDoAtendimento), d.local) : 1
  const nome = descreverCliente(a.cliente)
  const rota = [...paradas.slice(0, pos - 1).map((p) => ({ id: p.id, nome: descreverCliente(p.cliente), novo: false })),
    { id: 'novo', nome, novo: true },
    ...paradas.slice(pos - 1).map((p) => ({ id: p.id, nome: descreverCliente(p.cliente), novo: false }))]

  async function salvar() {
    if (!data || diaDaSemana(data) === 7) return setErro('Escolha um dia de segunda a sábado.')
    setSalvando(true)
    setErro(null)
    try {
      await mudarQuinzena(a.id, data, atual?.vanId ?? null, atual ? pos : null)
      onMudou(data)
    } catch (x) {
      setErro((x as Error).message)
      setSalvando(false)
    }
  }

  return (
    <div className="flex flex-col gap-3">
      {(erro || sug.erro) && <p role="alert" className="text-sm font-semibold text-erro">{erro ?? sug.erro}</p>}
      <fieldset className="flex min-w-0 flex-col gap-2">
        <legend className="mb-1 text-sm font-semibold">Melhores dias para a rota</legend>
        {!d && !sug.erro && <p className="text-sm text-suave">Procurando os melhores dias…</p>}
        {d && melhores.length === 0 && <p className="text-sm text-suave">Nenhuma van com vaga nos próximos 14 dias.</p>}
        {melhores.map((m) => (
          <button key={m.data} type="button" aria-pressed={data === m.data} onClick={() => { setData(m.data); setVan(null) }}
            className={`min-h-11 rounded-xl border px-3 py-2 text-left text-sm ${data === m.data ? 'border-amarelo bg-aviso' : 'border-borda bg-white'}`}>
            <span className="font-semibold">{diaCurto(m.data)} · {m.vanNome}</span>
            <span className="block text-suave">{m.perto ? `${m.datas.find((x) => x.proximidade < 4)!.motivo} (${m.perto} de ${m.datas.length} datas)` : 'tem vaga, mas é lugar novo na rota'}</span>
          </button>
        ))}
      </fieldset>
      <div className="grid grid-cols-1 gap-2">
        <label className="flex min-w-0 flex-col gap-1 text-sm font-semibold">Outro dia
          <input type="date" className="campo w-full min-w-0" min={hoje} value={data} onChange={(e) => { setData(e.target.value); setVan(null) }} />
        </label>
        <ListaBusca rotulo="Van" opcoes={vans.map((v) => ({ valor: v.vanId, rotulo: v.vanNome }))} valor={atual?.vanId ?? null} onChange={setVan} />
      </div>
      {atual && (
        <section aria-label="Como fica" className="rounded-xl bg-fundo p-3 text-sm">
          <p className="font-semibold">Como fica</p>
          <p className="text-suave"><s>{diaCurto(a.data)}</s> sai da agenda</p>
          <ul className="m-0 list-none p-0">
            {atual.datas.map((x) => (
              <li key={x.data} className="border-t border-borda py-1">
                <span className="font-semibold">{diaCurto(x.data)}</span> · {x.proximidade < 4 ? x.motivo : 'ninguém perto ainda'}
                <span className={x.cabe ? 'text-suave' : 'font-semibold text-erro'}> · fica {formatarCarga(x.cargaDepois)} de {x.limite}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {atual && dia.dados?.data === data && (
        <section aria-label="Rota do dia novo" className="rounded-xl bg-fundo p-3 text-sm">
          <p className="font-semibold">Rota de {diaCurto(data)} · {atual.vanNome}</p>
          <ol className="m-0 list-none p-0">
            {rota.map((r, i) => (
              <li key={r.id} className={`py-1 ${r.novo ? 'rounded-lg bg-aviso px-2 font-semibold' : 'px-2'}`}>
                {i + 1}. {r.nome}{r.novo && ' (entra aqui)'}
              </li>
            ))}
          </ol>
        </section>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Botao disabled={salvando || !data} onClick={() => void salvar()}>{salvando ? 'Salvando…' : 'Mudar a quinzena'}</Botao>
        <Botao variante="voltar" onClick={onVoltar}>Voltar</Botao>
      </div>
    </div>
  )
}
