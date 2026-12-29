import { useEffect, useState, type FormEvent } from 'react'
import Botao from './Botao'
import EscolherEndereco from './EscolherEndereco'
import { useCarregar } from './Carregavel'
import ListaBusca from './ListaBusca'
import {
  buscarMensal, criarPosicao, dadosReaisDesde, desligarMensal, encerrarPosicao, ligarMensal, listarPosicoes, mudarPosicao, mudarProximoBanho,
} from '../dados/agendaFixa'
import { listarEnderecosExtras } from '../dados/enderecos'
import { listarPetsCliente, listarServicosAtivos } from '../dados/planejamento'
import {
  descreverItens, descreverPeriodo, descreverPosicao, itensMudaram, mudancas, primeiraData, proximoBanho, situacaoPosicao, validarAPartir,
  type CamposPosicao, type Posicao,
} from '../lib/agendaFixa'
import { DIAS_DA_SEMANA, SEMANAS_DO_MES, proximoDiaDaSemana, validarEncaixe } from '../lib/encaixe'
import {
  diaDaSemana, frequenciaDoIntervalo, intervaloDaOpcao, opcaoDaPosicao, opcoesFrequencia, proximasDatas, regraPelaData, segundaDaSemana,
  textoRegra, type OpcaoFrequencia,
} from '../lib/frequencia'
import { HORARIOS_JANELA, formatarHora } from '../lib/planejamento'
import { formatarData } from '../lib/precos'
import { hojeISO } from '../lib/prestadores'
import type { EscolhaEndereco } from '../lib/enderecoCliente'

/** Primeira data aceita em "Nova posição" e "Encerrar": hoje, ou o início dos dados reais (dezembro/2026) se for antes. */
function useMinimo(hoje: string): string {
  const [desde, setDesde] = useState<string | null>(null)
  useEffect(() => {
    let vivo = true
    dadosReaisDesde().then((d) => vivo && setDesde(d), () => {})
    return () => { vivo = false }
  }, [])
  return desde && desde < hoje ? desde : hoje
}

type Linha = { chave: number; pet: string | null; servico: string | null }
let seq = 0
const opcoesHora = (lista: string[]) => lista.map((h) => ({ valor: h, rotulo: formatarHora(h) }))
const hhmm = (v: string | null) => (v ? v.slice(0, 5) : null)

// ---------------------------------------------------------------- formulário (criar ou mudar "para sempre")

/** Item 13 (Thábata 16/12): no "Mudar", o Carlos escolhe o que muda e a tela mostra só aquele campo. */
type Parte = 'dia' | 'itens' | 'endereco' | 'tudo'

/** U102: "Terça, de 2 em 2 semanas" e as próximas 5 datas, embaixo do campo de data. */
function DatasDaRegra({ datas, texto }: { datas: string[]; texto: string }) {
  return (
    <p className="text-sm" aria-label="Próximas datas">
      <span className="font-semibold">{texto}</span>
      {datas.length > 0 && <span className="text-suave"> · {datas.map((d) => formatarData(d).slice(0, 5)).join(' · ')}</span>}
    </p>
  )
}

function FormPosicao({ clienteId, velha, parte = 'tudo', petsNaFixa = [], onFeito, onFechar }: {
  clienteId: string
  /** pets que já estão em posição ativa: no "Mensal, sem dia fixo" ficam desmarcados (Tata 22/12) */
  petsNaFixa?: string[]
  /** undefined = posição nova */
  velha?: Posicao
  parte?: Parte
  onFeito: (texto: string) => void
  onFechar: () => void
}) {
  const hoje = hojeISO()
  // posição nova e "Mudar o dia" aceitam dia passado desde os dados reais (Thábata 16/12: rastreabilidade)
  const minimo = useMinimo(hoje)
  const servicos = useCarregar(listarServicosAtivos)
  const pets = useCarregar(() => listarPetsCliente(clienteId), clienteId)
  const extras = useCarregar(() => listarEnderecosExtras(clienteId), clienteId)
  const [opcao, setOpcao] = useState<OpcaoFrequencia | null>(velha ? opcaoDaPosicao(velha) : null)
  const n = intervaloDaOpcao(opcao)
  // U102: em N semanas, a data é o "Primeiro banho em" (nova) ou o "Próximo banho em" (mudar); o dia da semana sai dela
  const regraPelaDataDoForm = !velha || parte === 'dia' || parte === 'tudo'
  const [data, setData] = useState(() => (velha
    ? (velha.frequencia !== 'mensal' && regraPelaDataDoForm ? proximoBanho(velha, hoje) ?? primeiraData(velha, hoje) : primeiraData(velha, hoje))
    : hoje))
  const [semana, setSemana] = useState<number | null>(velha?.semana_do_mes ?? null)
  const [diaMensal, setDiaMensal] = useState<number | null>(velha?.frequencia === 'mensal' ? velha.dia_semana : null)
  const diaSemana = n != null ? (regraPelaDataDoForm ? (data ? diaDaSemana(data) : null) : velha!.dia_semana) : diaMensal
  // U105: a posição não pede van; a que já existe fica como está (só serve se o cliente não tiver histórico)
  const van = velha?.van_id ?? null
  const [posicao, setPosicao] = useState(velha && velha.posicao < 99 ? String(velha.posicao) : '')
  const [inicio, setInicio] = useState<string | null>(hhmm(velha?.janela_inicio ?? null))
  const [fim, setFim] = useState<string | null>(hhmm(velha?.janela_fim ?? null))
  // Thábata 16/12: cliente atendido sempre em outro endereço (escritório, creche…)
  const [endereco, setEndereco] = useState<EscolhaEndereco>({
    endereco_id: velha?.endereco_id ?? null, endereco_avulso: velha?.endereco_avulso ?? null,
  })
  const [avulsoAberto, setAvulsoAberto] = useState(!!velha?.endereco_avulso)
  const [linhas, setLinhas] = useState<Linha[]>(() =>
    velha?.itens.length
      ? velha.itens.map((i) => ({ chave: ++seq, pet: i.pet_id, servico: i.servico_id }))
      : [{ chave: ++seq, pet: null, servico: null }],
  )
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  // Tata 22/12: mensal sem dia fixo só de alguns pets (os outros seguem na agenda fixa)
  const [petsMensal, setPetsMensal] = useState<string[] | null>(null)
  const petsMensalMarcados = petsMensal ?? (pets.dados ?? []).map((p) => p.id).filter((id) => !petsNaFixa.includes(id))

  // Posição nova: uma linha por pet do cliente, com o primeiro serviço já escolhido
  useEffect(() => {
    if (velha || !pets.dados || !servicos.dados) return
    const padrao = servicos.dados[0]?.id ?? null
    if (pets.dados.length) setLinhas(pets.dados.map((p) => ({ chave: ++seq, pet: p.id, servico: padrao })))
  }, [velha, pets.dados, servicos.dados])

  const mudarLinha = (chave: number, campo: 'pet' | 'servico', v: string | null) =>
    setLinhas((ls) => ls.map((l) => (l.chave === chave ? { ...l, [campo]: v } : l)))

  function escolherDiaMensal(v: string | null) {
    const d = v ? Number(v) : null
    setDiaMensal(d)
    if (d && !velha) setData((x) => proximoDiaDaSemana(x < minimo ? minimo : x, d))
  }

  const regraNova = n != null && data ? regraPelaData(n, data) : null
  const regraMensal = opcao === 'mensal' && semana != null && diaMensal != null
    ? { frequencia: 'mensal' as const, semana_do_mes: semana, dia_semana: diaMensal, intervalo_semanas: null, data_base: null } : null
  const proximas = regraNova ? proximasDatas(regraNova, data, 5) : regraMensal && data ? proximasDatas(regraMensal, data, 4) : []
  const textoRegraNova = regraNova ? textoRegra(regraNova.intervalo_semanas, regraNova.dia_semana)
    : regraMensal ? `${SEMANAS_DO_MES.find((x) => x.valor === semana)?.rotulo.replace(' semana do mês', '')} ${DIAS_DA_SEMANA.find((d) => d.valor === diaMensal)?.rotulo.toLowerCase()} de cada mês` : ''

  async function enviar(e: FormEvent) {
    e.preventDefault()
    // U102 "Mudar › Dia ou data" em N semanas: só a data do próximo banho
    if (velha && parte === 'dia' && velha.frequencia !== 'mensal') {
      if (!data) return setErro('Escolha a data do próximo banho.')
      if (diaDaSemana(data) === 7) return setErro('Escolha um dia de segunda a sábado.')
      const msg = validarAPartir(data, minimo, velha)
      if (msg) return setErro(msg)
      setSalvando(true)
      setErro(null)
      try {
        await mudarProximoBanho(velha.id, data)
        onFeito(`Próximo banho em ${formatarData(data)}; depois, ${textoRegra(velha.intervalo_semanas ?? 1, diaDaSemana(data)).toLowerCase()}.`)
      } catch (x) {
        setErro((x as Error).message)
      } finally {
        setSalvando(false)
      }
      return
    }
    // U102: "Mensal, sem dia fixo" é a lista de Pendências (cliente_mensal)
    if (!velha && opcao === 'mensal_sem_dia') {
      if (!data) return setErro('Escolha a data.')
      const todos = (pets.dados ?? []).map((p) => p.id)
      if (todos.length && !petsMensalMarcados.length) return setErro('Marque pelo menos um pet.')
      const soAlguns = petsNaFixa.length > 0 || petsMensalMarcados.length < todos.length
      setSalvando(true)
      setErro(null)
      try {
        await ligarMensal(clienteId, data, soAlguns ? petsMensalMarcados : [])
        const nomes = (pets.dados ?? []).filter((p) => petsMensalMarcados.includes(p.id)).map((p) => p.nome).join(', ')
        onFeito(`Mensal sem dia fixo${soAlguns && nomes ? ` (${nomes})` : ''}: entra na lista de Pendências a partir de ${formatarData(data)}.`)
      } catch (x) {
        setErro((x as Error).message)
      } finally {
        setSalvando(false)
      }
      return
    }
    if (n != null && data && diaDaSemana(data) === 7) return setErro('O primeiro banho precisa ser de segunda a sábado.')
    const frequencia = n != null ? frequenciaDoIntervalo(n) : opcao === 'mensal' ? 'mensal' : null
    const msg =
      validarEncaixe({
        tipo: 'fixo', data, vanId: van, itens: linhas, janelaInicio: inicio, janelaFim: fim, frequencia,
        quinzena: null,
        semanaDoMes: frequencia === 'mensal' ? semana : null,
        diaSemana, posicao: posicao.trim() ? Number(posicao) : null,
      }, minimo) ?? (velha ? validarAPartir(data, minimo, velha) : null)
    if (msg) return setErro(msg)
    if (avulsoAberto && !endereco.endereco_avulso?.trim()) return setErro('Digite o endereço.')
    const campos: CamposPosicao = {
      frequencia: frequencia!,
      quinzena: null,
      semana_do_mes: frequencia === 'mensal' ? semana : null,
      intervalo_semanas: n,
      data_base: n != null ? (regraPelaDataDoForm ? segundaDaSemana(data) : velha?.data_base ?? null) : null,
      dia_semana: diaSemana!,
      van_id: van,
      posicao: posicao.trim() ? Number(posicao) : 99,
      janela_inicio: inicio,
      janela_fim: fim,
      endereco_id: endereco.endereco_id ?? null,
      endereco_avulso: endereco.endereco_avulso?.trim() || null,
    }
    const itens = linhas.filter((l) => l.pet && l.servico).map((l) => ({ pet_id: l.pet!, servico_id: l.servico! }))
    setSalvando(true)
    setErro(null)
    try {
      if (!velha) {
        await criarPosicao(clienteId, campos, data, itens)
        onFeito(`Posição criada a partir de ${formatarData(data)}.`)
      } else {
        const m = mudancas(velha, campos)
        // quinzenal que continua quinzenal, mas em outra semana ou outro dia
        const mudouQuinzena = velha.frequencia === 'quinzenal' && n === 2 && regraPelaDataDoForm
          && !proximasDatas(velha, data, 1).includes(data)
        // N semanas sem mudar a regra: não reenviar a data-base (a data do formulário é só "a partir de")
        if (!mudouQuinzena && n != null && velha.frequencia !== 'mensal' && m.frequencia === undefined && m.intervalo_semanas === undefined
            && m.dia_semana === undefined) delete m.data_base
        const novosItens = itensMudaram(velha.itens, itens) ? itens : null
        if (!Object.keys(m).length && !novosItens) return setErro('Nada mudou.')
        // mesma regra do "Dia ou data" (os dias antigos saem, mesmo os já mexidos)
        if (mudouQuinzena) {
          await mudarProximoBanho(velha.id, data, m, novosItens)
        } else await mudarPosicao(velha.id, data, m, novosItens)
        onFeito(`Posição mudada a partir de ${formatarData(data)}.`)
      }
    } catch (x) {
      setErro((x as Error).message)
    } finally {
      setSalvando(false)
    }
  }

  const erroCarga = servicos.erro ?? pets.erro
  const ver = (q: Parte) => !velha || parte === 'tudo' || parte === q
  const titulo = !velha ? 'Nova posição' : TITULO_PARTE[parte]
  const nomeEndereco = (extras.dados ?? []).find((e) => e.id === endereco.endereco_id)?.nome ?? velha?.endereco?.nome
  const semDiaFixo = !velha && opcao === 'mensal_sem_dia'
  const soData = !!velha && parte === 'dia' && velha.frequencia !== 'mensal'
  const mostraFrequencia = !velha || parte === 'tudo'
  const mostraMensal = opcao === 'mensal' && (mostraFrequencia || parte === 'dia')
  const rotuloData = semDiaFixo ? 'Entra na lista a partir de'
    : n != null && regraPelaDataDoForm ? (velha ? 'Próximo banho em' : 'Primeiro banho em')
    : velha ? 'Vale a partir de' : 'A partir de'
  // "Antes / Fica": a posição como ficaria, no mesmo texto da lista
  const fica: Posicao | null = velha && diaSemana && opcao && !soData ? {
    ...velha, frequencia: n != null ? frequenciaDoIntervalo(n) : 'mensal', dia_semana: diaSemana, van_id: van,
    intervalo_semanas: n, data_base: n != null && data ? (regraPelaDataDoForm ? segundaDaSemana(data) : velha.data_base ?? null) : null,
    quinzena: null, semana_do_mes: opcao === 'mensal' ? semana : null,
    posicao: posicao.trim() ? Number(posicao) : 99, janela_inicio: inicio, janela_fim: fim,
    endereco_id: endereco.endereco_id ?? null, endereco_avulso: endereco.endereco_avulso?.trim() || null,
    endereco: endereco.endereco_id ? { nome: nomeEndereco ?? 'outro endereço' } : null,
    van: velha.van,
  } : null
  const antesDatas = velha && soData ? proximasDatas(velha, primeiraData(velha, hoje), 3) : []
  const ficaDatas = velha && soData && data ? proximasDatas(regraPelaData(velha.intervalo_semanas ?? 1, data), data, 3) : []
  const nomeDia = (d: string) => DIAS_DA_SEMANA.find((x) => x.valor === diaDaSemana(d))?.rotulo.toLowerCase() ?? ''
  const datasCurtas = (l: string[]) => l.map((d) => formatarData(d).slice(0, 5)).join(' · ')
  return (
    <form noValidate onSubmit={enviar} aria-label={velha ? titulo : 'Nova posição'}
      className="rounded-xl border-2 border-amarelo p-3 flex flex-col gap-3">
      <h3 className="text-lg font-bold">{titulo}</h3>
      {(erro || erroCarga) && <p role="alert" className="text-erro font-semibold">{erro ?? erroCarga}</p>}
      <div className="grid sm:grid-cols-2 gap-3">
        {mostraFrequencia && <ListaBusca rotulo="Frequência" obrigatorio opcoes={opcoesFrequencia(!velha)} valor={opcao}
          onChange={(v) => setOpcao(v as OpcaoFrequencia | null)} />}
        {mostraMensal && (
          <ListaBusca rotulo="Semana do mês" obrigatorio
            opcoes={SEMANAS_DO_MES.map((s) => ({ valor: String(s.valor), rotulo: s.rotulo }))}
            valor={semana == null ? null : String(semana)} onChange={(v) => setSemana(v == null ? null : Number(v))} />
        )}
        {mostraMensal && <ListaBusca rotulo="Dia" obrigatorio
          opcoes={DIAS_DA_SEMANA.map((d) => ({ valor: String(d.valor), rotulo: d.rotulo }))}
          valor={diaMensal == null ? null : String(diaMensal)} onChange={escolherDiaMensal} />}
        {mostraFrequencia && !semDiaFixo && <div className="flex flex-col gap-1">
          <label htmlFor={`pos-${velha?.id ?? 'nova'}`} className="font-semibold">Posição na lista (opcional)</label>
          <input id={`pos-${velha?.id ?? 'nova'}`} type="number" inputMode="numeric" min={1} className="campo"
            placeholder="Em branco = no fim" value={posicao} onChange={(e) => setPosicao(e.target.value)} />
        </div>}
      </div>

      {(opcao || velha) && (
        <div className="flex flex-col gap-1 sm:max-w-md">
          <label htmlFor={`data-${velha?.id ?? 'nova'}`} className="font-semibold">{rotuloData}</label>
          <input id={`data-${velha?.id ?? 'nova'}`} type="date" className="campo sm:max-w-xs" min={velha ? primeiraData(velha, minimo) : minimo}
            value={data} onChange={(e) => setData(e.target.value)} />
          {n != null && !soData && regraPelaDataDoForm && <p className="text-sm text-suave">O dia da semana sai desta data.</p>}
          {!soData && regraPelaDataDoForm && (regraNova || regraMensal) && <DatasDaRegra texto={textoRegraNova} datas={proximas} />}
          {semDiaFixo && <p className="text-sm text-suave">Vai para Pendências todo mês. O Carlos escolhe o dia ao agendar.</p>}
          {semDiaFixo && (pets.dados?.length ?? 0) > 1 && (
            <fieldset className="flex flex-col gap-1 mt-2">
              <legend className="font-semibold">Quais pets são mensais?</legend>
              {(pets.dados ?? []).map((p) => (
                <label key={p.id} className="flex items-center gap-2 min-h-11">
                  <input type="checkbox" className="size-5" checked={petsMensalMarcados.includes(p.id)}
                    onChange={(e) => setPetsMensal(e.target.checked ? [...petsMensalMarcados, p.id] : petsMensalMarcados.filter((x) => x !== p.id))} />
                  {p.nome}{petsNaFixa.includes(p.id) ? ' (está na agenda fixa)' : ''}
                </label>
              ))}
              {petsNaFixa.length > 0 && <p className="text-sm text-suave">Os pets da agenda fixa seguem nela; só os marcados entram em Pendências todo mês.</p>}
            </fieldset>
          )}
        </div>
      )}

      {!semDiaFixo && !soData && ver('itens') && <fieldset className="flex flex-col gap-2">
        <legend className="font-semibold">Pets e serviços</legend>
        {pets.dados?.length === 0 && <p className="text-sm text-suave">Este cliente não tem pet ativo cadastrado.</p>}
        {linhas.map((l, i) => (
          <div key={l.chave} className="grid grid-cols-[1fr_1fr_auto] gap-2 items-end">
            <ListaBusca rotulo={`Pet ${i + 1}`} rotuloVisivel="Pet"
              opcoes={(pets.dados ?? []).map((p) => ({ valor: p.id, rotulo: p.porte ? `${p.nome} (${p.porte})` : p.nome }))}
              valor={l.pet} onChange={(v) => mudarLinha(l.chave, 'pet', v)} />
            <ListaBusca rotulo={`Serviço ${i + 1}`} rotuloVisivel="Serviço" opcoes={(servicos.dados ?? []).map((s) => ({ valor: s.id, rotulo: s.nome }))}
              valor={l.servico} onChange={(v) => mudarLinha(l.chave, 'servico', v)} />
            <Botao variante="secundario" aria-label={`Tirar a linha ${i + 1}`} disabled={linhas.length === 1}
              onClick={() => setLinhas((ls) => ls.filter((x) => x.chave !== l.chave))}>
              ×
            </Botao>
          </div>
        ))}
        <div className="flex flex-wrap gap-2">
          {linhas.some((l) => l.pet) && (
            <Botao variante="secundario"
              onClick={() => setLinhas((ls) => [...ls, { chave: ++seq, pet: [...ls].reverse().find((l) => l.pet)?.pet ?? null, servico: null }])}>
              + Serviço no mesmo pet
            </Botao>
          )}
          <Botao variante="secundario" onClick={() => setLinhas((ls) => [...ls, { chave: ++seq, pet: null, servico: null }])}>
            + Outro pet
          </Botao>
        </div>
      </fieldset>}

      {!semDiaFixo && !soData && ver('endereco') && <div className="sm:max-w-md">
        <EscolherEndereco clienteId={clienteId} valor={endereco} avulsoAberto={avulsoAberto} paraSempre
          onChange={(v, aberto) => { setEndereco(v); setAvulsoAberto(aberto) }} />
        {parte === 'endereco' && (
          <p className="text-sm text-suave mt-1">Vale para todos os dias desta posição. Lugar fixo (creche, escritório)?
            Cadastre em "Outros endereços".</p>
        )}
      </div>}

      {!semDiaFixo && mostraFrequencia && <div className="grid grid-cols-2 gap-3 sm:max-w-md">
        <ListaBusca rotulo="Janela: das (opcional)" opcoes={opcoesHora(HORARIOS_JANELA.slice(0, -1))} valor={inicio} onChange={setInicio} />
        <ListaBusca rotulo="até" opcoes={opcoesHora(HORARIOS_JANELA.slice(1))} valor={fim} onChange={setFim} />
      </div>}

      {soData && velha && (
        <div className="text-sm rounded-xl bg-fundo p-2" aria-label="Antes e depois">
          {antesDatas.length > 0 && <p><span className="font-semibold">Antes:</span> {nomeDia(antesDatas[0])}, {datasCurtas(antesDatas)}</p>}
          {ficaDatas.length > 0 && <p><span className="font-semibold">Fica:</span> {nomeDia(ficaDatas[0])}, {datasCurtas(ficaDatas)}</p>}
          <p className="text-suave">{velha.frequencia === 'quinzenal'
            ? 'Os dias da quinzena antiga saem da Agenda, mesmo os já mudados.' : 'Dias já mudados na Agenda ficam como estão.'}</p>
        </div>
      )}
      {velha && fica && parte !== 'itens' && (
        <div className="text-sm rounded-xl bg-fundo p-2" aria-label="Antes e depois">
          <p><span className="font-semibold">Antes:</span> {descreverPosicao(velha)}</p>
          <p><span className="font-semibold">Fica:</span> {descreverPosicao(fica)}{data ? `, a partir de ${formatarData(data)}` : ''}</p>
        </div>
      )}

      <div className="flex gap-2 justify-end">
        <Botao variante="voltar" onClick={onFechar}>Voltar</Botao>
        <Botao type="submit" disabled={salvando}>{salvando ? 'Salvando…' : velha ? 'Confirmar' : semDiaFixo ? 'Passar a mensal' : 'Criar posição'}</Botao>
      </div>
    </form>
  )
}

const TITULO_PARTE: Record<Parte, string> = {
  dia: 'Mudar o dia ou a data', itens: 'Mudar pets ou serviços', endereco: 'Mudar o endereço',
  tudo: 'Mudar outra coisa',
}

// ---------------------------------------------------------------- trocar quinzena / encerrar (só a data)

function FormData({ p, acao, onFeito, onFechar }: {
  p: Posicao
  acao: 'encerrar'
  onFeito: (texto: string) => void
  onFechar: () => void
}) {
  const hoje = hojeISO()
  // encerrar aceita dia passado desde os dados reais (refaz os dias que ninguém mexeu)
  const minimo = useMinimo(hoje)
  const [data, setData] = useState(primeiraData(p, hoje))
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  const rotulo = 'Encerrar posição'

  async function enviar(e: FormEvent) {
    e.preventDefault()
    const msg = validarAPartir(data, minimo, p)
    if (msg) return setErro(msg)
    setSalvando(true)
    setErro(null)
    try {
      await encerrarPosicao(p.id, data)
      onFeito(`Posição encerrada: sem visitas a partir de ${formatarData(data)}.`)
    } catch (x) {
      setErro((x as Error).message)
    } finally {
      setSalvando(false)
    }
  }

  return (
    <form noValidate onSubmit={enviar} aria-label={rotulo} className="mt-2 rounded-xl border-2 border-amarelo p-3 flex flex-col gap-3">
      {erro && <p role="alert" className="text-erro font-semibold">{erro}</p>}
      <div className="flex flex-col gap-1 sm:max-w-xs">
        <label htmlFor={`${acao}-${p.id}`} className="font-semibold">Sem visitas a partir de</label>
        <input id={`${acao}-${p.id}`} type="date" className="campo" min={primeiraData(p, minimo)} value={data}
          onChange={(e) => setData(e.target.value)} />
      </div>
      <p className="text-sm text-suave">Dias já mudados na Agenda ficam como estão.</p>
      <div className="flex gap-2 justify-end">
        <Botao variante="voltar" onClick={onFechar}>Voltar</Botao>
        <Botao type="submit" disabled={salvando}>{salvando ? 'Salvando…' : rotulo}</Botao>
      </div>
    </form>
  )
}

// ---------------------------------------------------------------- mensal sem dia fixo (U63)

/**
 * Cliente que já é mensal sem dia fixo (U63). Tata 22/12: o "+ Mensal sem dia fixo" separado saiu; agora entra pela
 * lista de Frequência da "+ Posição". Quem já está cadastrado continua aparecendo aqui (e em Pendências).
 */
function MensalSemDia({ clienteId }: { clienteId: string }) {
  const mensal = useCarregar(() => buscarMensal(clienteId), clienteId)
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  const m = mensal.dados?.registro ?? null
  if (!m?.ativo && !mensal.erro && !erro) return null

  async function deixar(id: string) {
    setSalvando(true)
    setErro(null)
    try {
      await desligarMensal(id)
      mensal.recarregar()
    } catch (x) {
      setErro((x as Error).message)
    } finally {
      setSalvando(false)
    }
  }

  return (
    <div aria-label="Mensal sem dia fixo" role="group" className="rounded-xl border border-borda p-3 bg-fundo flex flex-col gap-2">
      <p className="font-semibold">Mensal sem dia fixo</p>
      {(erro || mensal.erro) && <p role="alert" className="text-erro font-semibold">{erro ?? mensal.erro}</p>}
      {m?.ativo && (
        <>
          {m.pets.length > 0 && <p className="text-sm font-semibold">Só {m.pets.map((p) => p.nome).join(', ')}</p>}
          <p className="text-sm">
            {m.vence ? `Volta para Pendências a partir de ${formatarData(m.vence)}.` : 'Volta para Pendências no mês seguinte ao último banho.'}
          </p>
          <Botao variante="secundario" className="self-start" disabled={salvando} onClick={() => void deixar(m.id)}>
            Deixar de ser mensal
          </Botao>
        </>
      )}
    </div>
  )
}

// ---------------------------------------------------------------- seção

type Aberto = { tipo: 'nova' } | { tipo: 'escolher' | 'encerrar'; id: string } | { tipo: 'mudar'; id: string; parte: Parte } | null

export default function AgendaFixa({ clienteId, destacar, novo }: { clienteId: string; destacar?: boolean; novo?: boolean }) {
  // vindo do "Cancelar → reagendar → mudar a agenda fixa" da Agenda: rola até aqui (Thábata 16/12)
  useEffect(() => {
    if (destacar || novo) setTimeout(() => document.getElementById('titulo-agenda-fixa')?.scrollIntoView?.({ behavior: 'smooth' }), 0)
  }, [destacar, novo])
  const hoje = hojeISO()
  const posicoes = useCarregar(() => listarPosicoes(clienteId), clienteId)
  // U101: "Agendar › Agenda fixa" da ficha abre direto a nova posição
  const [aberto, setAberto] = useState<Aberto>(novo ? { tipo: 'nova' } : null)
  const [aviso, setAviso] = useState<string | null>(null)
  const [verEncerradas, setVerEncerradas] = useState(false)

  const feito = (texto: string) => {
    setAberto(null)
    setAviso(texto)
    posicoes.recarregar()
  }
  const lista = posicoes.dados ?? []
  const ativas = lista.filter((p) => situacaoPosicao(p, hoje) !== 'encerrada')
    .sort((a, b) => a.dia_semana - b.dia_semana || a.vigencia_inicio.localeCompare(b.vigencia_inicio))
  const encerradas = lista.filter((p) => situacaoPosicao(p, hoje) === 'encerrada')
  const abrir = (a: Aberto) => {
    setAviso(null)
    setAberto(a)
  }

  return (
    <section className="bg-white rounded-2xl border border-borda p-4 flex flex-col gap-3 mt-4" aria-labelledby="titulo-agenda-fixa">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="titulo-agenda-fixa" className="text-xl font-bold">Agenda fixa</h2>
        {aberto?.tipo !== 'nova' && <Botao variante="secundario" onClick={() => abrir({ tipo: 'nova' })}>+ Posição</Botao>}
      </div>
      {posicoes.erro && <p role="alert" className="rounded-xl bg-aviso p-3 text-erro">{posicoes.erro}</p>}
      {aviso && <p role="status" className="rounded-xl bg-aviso border border-amarelo p-3 font-semibold">{aviso}</p>}
      {posicoes.dados && ativas.length === 0 && <p className="text-suave">Nenhuma posição fixa.</p>}
      <ul className="flex flex-col gap-2">
        {ativas.map((p) => {
          const situacao = situacaoPosicao(p, hoje)
          const este = aberto && aberto.tipo !== 'nova' && aberto.id === p.id ? aberto.tipo : null
          const parte = aberto?.tipo === 'mudar' ? aberto.parte : 'tudo'
          return (
            <li key={p.id} aria-label={`Posição ${descreverPosicao(p)}`} className="rounded-xl border border-borda p-3 bg-fundo">
              <p className="font-semibold">{descreverPosicao(p)}</p>
              <p className="text-sm text-suave">
                {descreverPeriodo(p, hoje)}
                {proximoBanho(p, hoje) && <> · Próximo banho: {formatarData(proximoBanho(p, hoje)!).slice(0, 5)}</>}
                {situacao === 'futura' && <span className="ml-2 rounded-lg bg-aviso px-2">ainda não começou</span>}
              </p>
              {p.itens.length > 0 && <p className="text-sm">{descreverItens(p.itens)}</p>}
              {!este && (
                <div className="flex flex-wrap gap-2 mt-2">
                  <Botao variante="secundario" onClick={() => abrir({ tipo: 'escolher', id: p.id })}>Mudar</Botao>
                  <Botao variante="secundario" onClick={() => abrir({ tipo: 'encerrar', id: p.id })}>Encerrar</Botao>
                </div>
              )}
              {este === 'escolher' && (
                <div role="group" aria-label="O que muda?" className="mt-2 rounded-xl border-2 border-amarelo p-3 flex flex-col gap-2">
                  <p className="font-semibold">O que muda?</p>
                  <div className="flex flex-wrap gap-2">
                    <Botao variante="secundario" onClick={() => abrir({ tipo: 'mudar', id: p.id, parte: 'dia' })}>Dia ou data</Botao>
                    <Botao variante="secundario" onClick={() => abrir({ tipo: 'mudar', id: p.id, parte: 'itens' })}>Pets ou serviços</Botao>
                    <Botao variante="secundario" onClick={() => abrir({ tipo: 'mudar', id: p.id, parte: 'endereco' })}>Endereço</Botao>
                    <Botao variante="secundario" onClick={() => abrir({ tipo: 'mudar', id: p.id, parte: 'tudo' })}>Outra coisa (frequência, horário)</Botao>
                  </div>
                  <Botao variante="voltar" className="self-end" onClick={() => setAberto(null)}>Voltar</Botao>
                </div>
              )}
              {este === 'mudar' && (
                <div className="mt-2">
                  <FormPosicao key={parte} clienteId={clienteId} velha={p} parte={parte} onFeito={feito} onFechar={() => setAberto(null)} />
                </div>
              )}
              {este === 'encerrar' && (
                <FormData p={p} acao={este} onFeito={feito} onFechar={() => setAberto(null)} />
              )}
            </li>
          )
        })}
      </ul>

      {aberto?.tipo === 'nova' && <FormPosicao clienteId={clienteId} petsNaFixa={[...new Set(ativas.flatMap((p) => p.itens.map((i) => i.pet_id)))]} onFeito={feito} onFechar={() => setAberto(null)} />}

      <MensalSemDia key={aviso ?? ''} clienteId={clienteId} />

      {encerradas.length > 0 && (
        <div>
          <Botao variante="secundario" onClick={() => setVerEncerradas((v) => !v)} aria-expanded={verEncerradas}>
            {verEncerradas ? 'Esconder encerradas' : `Ver encerradas (${encerradas.length})`}
          </Botao>
          {verEncerradas && (
            <ul className="flex flex-col gap-2 mt-2">
              {encerradas.map((p) => (
                <li key={p.id} className="rounded-xl border border-borda p-3 text-suave">
                  <p>{descreverPosicao(p)}</p>
                  <p className="text-sm">{descreverPeriodo(p, hoje)}{p.itens.length > 0 && ` · ${descreverItens(p.itens)}`}</p>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  )
}
