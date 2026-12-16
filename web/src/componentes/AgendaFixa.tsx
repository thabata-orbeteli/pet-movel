import { useEffect, useState, type FormEvent } from 'react'
import Botao from './Botao'
import EscolherEndereco from './EscolherEndereco'
import { useCarregar } from './Carregavel'
import ListaBusca from './ListaBusca'
import {
  buscarMensal, criarPosicao, dadosReaisDesde, desligarMensal, encerrarPosicao, ligarMensal, listarPosicoes, mudarPosicao, trocarQuinzena,
} from '../dados/agendaFixa'
import { listarVans } from '../dados/encaixe'
import { listarEnderecosExtras } from '../dados/enderecos'
import { listarPetsCliente, listarServicosAtivos } from '../dados/planejamento'
import {
  descreverItens, descreverPeriodo, descreverPosicao, itensMudaram, mudancas, primeiraData, situacaoPosicao, validarAPartir,
  type CamposPosicao, type Posicao,
} from '../lib/agendaFixa'
import {
  DIAS_DA_SEMANA, FREQUENCIAS, QUINZENAS, SEMANAS_DO_MES, proximoDiaDaSemana, validarEncaixe,
  type FrequenciaFixa, type Quinzena,
} from '../lib/encaixe'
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
type Parte = 'dia' | 'van' | 'itens' | 'endereco' | 'tudo'

function FormPosicao({ clienteId, velha, parte = 'tudo', onFeito, onFechar }: {
  clienteId: string
  /** undefined = posição nova */
  velha?: Posicao
  parte?: Parte
  onFeito: (texto: string) => void
  onFechar: () => void
}) {
  const hoje = hojeISO()
  // posição nova e "Mudar o dia" aceitam dia passado desde os dados reais (Thábata 16/12: rastreabilidade)
  const minimo = useMinimo(hoje)
  const vans = useCarregar(listarVans)
  const servicos = useCarregar(listarServicosAtivos)
  const pets = useCarregar(() => listarPetsCliente(clienteId), clienteId)
  const extras = useCarregar(() => listarEnderecosExtras(clienteId), clienteId)
  const [data, setData] = useState(velha ? primeiraData(velha, hoje) : hoje)
  const [frequencia, setFrequencia] = useState<FrequenciaFixa | null>(velha?.frequencia ?? null)
  const [quinzena, setQuinzena] = useState<Quinzena | null>(velha?.quinzena ?? null)
  const [semana, setSemana] = useState<number | null>(velha?.semana_do_mes ?? null)
  const [diaSemana, setDiaSemana] = useState<number | null>(velha?.dia_semana ?? null)
  const [van, setVan] = useState<string | null>(velha?.van_id ?? null)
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

  // Posição nova: uma linha por pet do cliente, com o primeiro serviço já escolhido
  useEffect(() => {
    if (velha || !pets.dados || !servicos.dados) return
    const padrao = servicos.dados[0]?.id ?? null
    if (pets.dados.length) setLinhas(pets.dados.map((p) => ({ chave: ++seq, pet: p.id, servico: padrao })))
  }, [velha, pets.dados, servicos.dados])

  const mudarLinha = (chave: number, campo: 'pet' | 'servico', v: string | null) =>
    setLinhas((ls) => ls.map((l) => (l.chave === chave ? { ...l, [campo]: v } : l)))

  function escolherDiaSemana(v: string | null) {
    const n = v ? Number(v) : null
    setDiaSemana(n)
    if (n && !velha) setData((d) => proximoDiaDaSemana(d < minimo ? minimo : d, n))
  }

  async function enviar(e: FormEvent) {
    e.preventDefault()
    const msg =
      validarEncaixe({
        tipo: 'fixo', data, vanId: van, itens: linhas, janelaInicio: inicio, janelaFim: fim, frequencia,
        quinzena: frequencia === 'quinzenal' ? quinzena : null,
        semanaDoMes: frequencia === 'mensal' ? semana : null,
        diaSemana, posicao: posicao.trim() ? Number(posicao) : null,
      }, minimo) ?? (velha ? validarAPartir(data, minimo, velha) : null)
    if (msg) return setErro(msg)
    if (avulsoAberto && !endereco.endereco_avulso?.trim()) return setErro('Digite o endereço.')
    const campos: CamposPosicao = {
      frequencia: frequencia!,
      quinzena: frequencia === 'quinzenal' ? quinzena : null,
      semana_do_mes: frequencia === 'mensal' ? semana : null,
      dia_semana: diaSemana!,
      van_id: van!,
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
        const novosItens = itensMudaram(velha.itens, itens) ? itens : null
        if (!Object.keys(m).length && !novosItens) return setErro('Nada mudou.')
        await mudarPosicao(velha.id, data, m, novosItens)
        onFeito(`Posição mudada a partir de ${formatarData(data)}.`)
      }
    } catch (x) {
      setErro((x as Error).message)
    } finally {
      setSalvando(false)
    }
  }

  const erroCarga = vans.erro ?? servicos.erro ?? pets.erro
  const ver = (q: Parte) => !velha || parte === 'tudo' || parte === q
  const titulo = !velha ? 'Nova posição' : TITULO_PARTE[parte]
  const nomeEndereco = (extras.dados ?? []).find((e) => e.id === endereco.endereco_id)?.nome ?? velha?.endereco?.nome
  // "Antes / Fica": a posição como ficaria, no mesmo texto da lista
  const fica: Posicao | null = velha && diaSemana && van && frequencia ? {
    ...velha, frequencia, dia_semana: diaSemana, van_id: van,
    quinzena: frequencia === 'quinzenal' ? quinzena : null, semana_do_mes: frequencia === 'mensal' ? semana : null,
    posicao: posicao.trim() ? Number(posicao) : 99, janela_inicio: inicio, janela_fim: fim,
    endereco_id: endereco.endereco_id ?? null, endereco_avulso: endereco.endereco_avulso?.trim() || null,
    endereco: endereco.endereco_id ? { nome: nomeEndereco ?? 'outro endereço' } : null,
    van: { nome: (vans.dados ?? []).find((v) => v.id === van)?.nome ?? velha.van?.nome ?? '' },
  } : null
  return (
    <form noValidate onSubmit={enviar} aria-label={velha ? titulo : 'Nova posição'}
      className="rounded-xl border-2 border-amarelo p-3 flex flex-col gap-3">
      <h3 className="text-lg font-bold">{titulo}</h3>
      {(erro || erroCarga) && <p role="alert" className="text-erro font-semibold">{erro ?? erroCarga}</p>}
      <div className="grid sm:grid-cols-2 gap-3">
        {(!velha || parte === 'tudo') && <ListaBusca rotulo="Frequência" obrigatorio opcoes={FREQUENCIAS} valor={frequencia}
          onChange={(v) => setFrequencia(v as FrequenciaFixa | null)} />}
        {(!velha || parte === 'tudo') && frequencia === 'quinzenal' && (
          <ListaBusca rotulo="Quinzena" obrigatorio opcoes={QUINZENAS} valor={quinzena} onChange={(v) => setQuinzena(v as Quinzena | null)} />
        )}
        {(!velha || parte === 'tudo') && frequencia === 'mensal' && (
          <ListaBusca rotulo="Semana do mês" obrigatorio
            opcoes={SEMANAS_DO_MES.map((s) => ({ valor: String(s.valor), rotulo: s.rotulo }))}
            valor={semana == null ? null : String(semana)} onChange={(v) => setSemana(v == null ? null : Number(v))} />
        )}
        {ver('dia') && <ListaBusca rotulo="Dia da semana" obrigatorio
          opcoes={DIAS_DA_SEMANA.map((d) => ({ valor: String(d.valor), rotulo: d.rotulo }))}
          valor={diaSemana == null ? null : String(diaSemana)} onChange={escolherDiaSemana} />}
        {ver('van') && <ListaBusca rotulo="Van sugerida" obrigatorio opcoes={(vans.dados ?? []).map((v) => ({ valor: v.id, rotulo: v.nome }))}
          valor={van} onChange={setVan} />}
        {(ver('van') || ver('dia')) && <div className="flex flex-col gap-1">
          <label htmlFor={`pos-${velha?.id ?? 'nova'}`} className="font-semibold">Posição na lista (opcional)</label>
          <input id={`pos-${velha?.id ?? 'nova'}`} type="number" inputMode="numeric" min={1} className="campo"
            placeholder="Em branco = no fim" value={posicao} onChange={(e) => setPosicao(e.target.value)} />
        </div>}
      </div>

      {ver('itens') && <fieldset className="flex flex-col gap-2">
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

      {ver('endereco') && <div className="sm:max-w-md">
        <EscolherEndereco clienteId={clienteId} valor={endereco} avulsoAberto={avulsoAberto} paraSempre
          onChange={(v, aberto) => { setEndereco(v); setAvulsoAberto(aberto) }} />
        {parte === 'endereco' && (
          <p className="text-sm text-suave mt-1">Vale para todos os dias desta posição. Se for um lugar fixo (escritório, creche),
            cadastre em "Outros endereços" na ficha: a van vê o condomínio e o GPS certinho.</p>
        )}
      </div>}

      {(!velha || parte === 'tudo') && <div className="grid grid-cols-2 gap-3 sm:max-w-md">
        <ListaBusca rotulo="Janela: das (opcional)" opcoes={opcoesHora(HORARIOS_JANELA.slice(0, -1))} valor={inicio} onChange={setInicio} />
        <ListaBusca rotulo="até" opcoes={opcoesHora(HORARIOS_JANELA.slice(1))} valor={fim} onChange={setFim} />
      </div>}

      <div className="flex flex-col gap-1 sm:max-w-xs">
        <label htmlFor={`data-${velha?.id ?? 'nova'}`} className="font-semibold">{velha ? 'Vale a partir de' : 'A partir de'}</label>
        <input id={`data-${velha?.id ?? 'nova'}`} type="date" className="campo" min={velha ? primeiraData(velha, minimo) : minimo}
          value={data} onChange={(e) => setData(e.target.value)} />
      </div>

      {velha && fica && parte !== 'itens' && (
        <div className="text-sm rounded-xl bg-fundo p-2" aria-label="Antes e depois">
          <p><span className="font-semibold">Antes:</span> {descreverPosicao(velha)}</p>
          <p><span className="font-semibold">Fica:</span> {descreverPosicao(fica)}{data ? `, a partir de ${formatarData(data)}` : ''}</p>
        </div>
      )}

      <div className="flex gap-2 justify-end">
        <Botao variante="secundario" onClick={onFechar}>Voltar</Botao>
        <Botao type="submit" disabled={salvando}>{salvando ? 'Salvando…' : velha ? 'Confirmar' : 'Criar posição'}</Botao>
      </div>
    </form>
  )
}

const TITULO_PARTE: Record<Parte, string> = {
  dia: 'Mudar o dia da semana', van: 'Mudar a van', itens: 'Mudar pets ou serviços', endereco: 'Mudar o endereço',
  tudo: 'Mudar outra coisa',
}

// ---------------------------------------------------------------- trocar quinzena / encerrar (só a data)

function FormData({ p, acao, onFeito, onFechar }: {
  p: Posicao
  acao: 'quinzena' | 'encerrar'
  onFeito: (texto: string) => void
  onFechar: () => void
}) {
  const hoje = hojeISO()
  // encerrar e trocar quinzena aceitam dia passado desde os dados reais (refaz os dias que ninguém mexeu)
  const minimo = useMinimo(hoje)
  const [data, setData] = useState(primeiraData(p, hoje))
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  const outra = p.quinzena === 'AC' ? 'semanas B e D' : 'semanas A e C'
  const rotulo = acao === 'quinzena' ? `Trocar para ${outra}` : 'Encerrar posição'

  async function enviar(e: FormEvent) {
    e.preventDefault()
    const msg = validarAPartir(data, minimo, p)
    if (msg) return setErro(msg)
    setSalvando(true)
    setErro(null)
    try {
      if (acao === 'quinzena') {
        await trocarQuinzena(p.id, data)
        onFeito(`Quinzena trocada para ${outra} a partir de ${formatarData(data)}.`)
      } else {
        await encerrarPosicao(p.id, data)
        onFeito(`Posição encerrada: sem visitas a partir de ${formatarData(data)}.`)
      }
    } catch (x) {
      setErro((x as Error).message)
    } finally {
      setSalvando(false)
    }
  }

  return (
    <form noValidate onSubmit={enviar} aria-label={rotulo} className="mt-2 rounded-xl border-2 border-amarelo p-3 flex flex-col gap-3">
      {erro && <p role="alert" className="text-erro font-semibold">{erro}</p>}
      {acao === 'quinzena' && <p className="font-semibold">Passa para as {outra}.</p>}
      <div className="flex flex-col gap-1 sm:max-w-xs">
        <label htmlFor={`${acao}-${p.id}`} className="font-semibold">{acao === 'quinzena' ? 'A partir de' : 'Sem visitas a partir de'}</label>
        <input id={`${acao}-${p.id}`} type="date" className="campo" min={primeiraData(p, minimo)} value={data}
          onChange={(e) => setData(e.target.value)} />
      </div>
      <p className="text-sm text-suave">Os dias que você já mexeu na Agenda (só naquele dia) ficam como estão.</p>
      <div className="flex gap-2 justify-end">
        <Botao variante="secundario" onClick={onFechar}>Voltar</Botao>
        <Botao type="submit" disabled={salvando}>{salvando ? 'Salvando…' : rotulo}</Botao>
      </div>
    </form>
  )
}

// ---------------------------------------------------------------- mensal sem dia fixo (U63)

function MensalSemDia({ clienteId, temPosicao }: { clienteId: string; temPosicao: boolean }) {
  const hoje = hojeISO()
  const mensal = useCarregar(() => buscarMensal(clienteId), clienteId)
  const [abrindo, setAbrindo] = useState(false)
  const [inicio, setInicio] = useState(hoje)
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  const m = mensal.dados?.registro ?? null

  async function salvar(acao: () => Promise<void>) {
    setSalvando(true)
    setErro(null)
    try {
      await acao()
      setAbrindo(false)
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
      {mensal.carregando ? (
        <p className="text-sm text-suave">Carregando…</p>
      ) : m?.ativo ? (
        <>
          <p className="text-sm">
            Faz cerca de um banho por mês, sem dia nem van. Entra na lista "Pendências" no mês seguinte ao do último
            banho{m.vence ? ` (próxima vez: a partir de ${formatarData(m.vence)})` : ''}.
          </p>
          <Botao variante="secundario" className="self-start" disabled={salvando}
            onClick={() => salvar(() => desligarMensal(m.id))}>
            Deixar de ser mensal
          </Botao>
        </>
      ) : abrindo ? (
        <form noValidate aria-label="Passar a mensal sem dia fixo" className="flex flex-col gap-2"
          onSubmit={(e: FormEvent) => {
            e.preventDefault()
            if (!inicio) return setErro('Escolha a data.')
            void salvar(() => ligarMensal(clienteId, inicio))
          }}>
          <div className="flex flex-col gap-1 sm:max-w-xs">
            <label htmlFor={`mensal-${clienteId}`} className="font-semibold">Entra na lista a partir de</label>
            <input id={`mensal-${clienteId}`} type="date" className="campo" value={inicio} onChange={(e) => setInicio(e.target.value)} />
          </div>
          <p className="text-sm text-suave">Depois, volta para a lista no mês seguinte ao de cada banho.</p>
          {temPosicao && (
            <p role="note" className="rounded-xl bg-aviso p-2 text-sm font-semibold">
              Este cliente tem agenda fixa. Enquanto ela existir, ele não aparece em Pendências (sempre há uma próxima data marcada).
              Se ele passou a mensal, encerre a posição na agenda fixa acima.
            </p>
          )}
          <div className="flex gap-2 justify-end">
            <Botao variante="secundario" onClick={() => setAbrindo(false)}>Voltar</Botao>
            <Botao type="submit" disabled={salvando}>{salvando ? 'Salvando…' : 'Passar a mensal'}</Botao>
          </div>
        </form>
      ) : (
        <>
          <p className="text-sm text-suave">Para quem faz cerca de um banho por mês sem dia fixo: o Carlos encaixa pela lista "Pendências".</p>
          <Botao variante="secundario" className="self-start"
            onClick={() => setAbrindo(true)}>
            + Mensal sem dia fixo
          </Botao>
        </>
      )}
    </div>
  )
}

// ---------------------------------------------------------------- seção

type Aberto = { tipo: 'nova' } | { tipo: 'escolher' | 'quinzena' | 'encerrar'; id: string } | { tipo: 'mudar'; id: string; parte: Parte } | null

export default function AgendaFixa({ clienteId, destacar }: { clienteId: string; destacar?: boolean }) {
  // vindo do "Cancelar → reagendar → mudar a agenda fixa" da Agenda: rola até aqui (Thábata 16/12)
  useEffect(() => {
    if (destacar) setTimeout(() => document.getElementById('titulo-agenda-fixa')?.scrollIntoView?.({ behavior: 'smooth' }), 0)
  }, [destacar])
  const hoje = hojeISO()
  const posicoes = useCarregar(() => listarPosicoes(clienteId), clienteId)
  const [aberto, setAberto] = useState<Aberto>(null)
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
      <h2 id="titulo-agenda-fixa" className="text-xl font-bold">Agenda fixa</h2>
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
                    <Botao variante="secundario" onClick={() => abrir({ tipo: 'mudar', id: p.id, parte: 'dia' })}>Dia da semana</Botao>
                    {p.frequencia === 'quinzenal' && (
                      <Botao variante="secundario" onClick={() => abrir({ tipo: 'quinzena', id: p.id })}>Quinzena</Botao>
                    )}
                    <Botao variante="secundario" onClick={() => abrir({ tipo: 'mudar', id: p.id, parte: 'van' })}>Van</Botao>
                    <Botao variante="secundario" onClick={() => abrir({ tipo: 'mudar', id: p.id, parte: 'itens' })}>Pets ou serviços</Botao>
                    <Botao variante="secundario" onClick={() => abrir({ tipo: 'mudar', id: p.id, parte: 'endereco' })}>Endereço</Botao>
                    <Botao variante="secundario" onClick={() => abrir({ tipo: 'mudar', id: p.id, parte: 'tudo' })}>Outra coisa (frequência, horário)</Botao>
                  </div>
                  <Botao variante="secundario" className="self-end" onClick={() => setAberto(null)}>Voltar</Botao>
                </div>
              )}
              {este === 'mudar' && (
                <div className="mt-2">
                  <FormPosicao key={parte} clienteId={clienteId} velha={p} parte={parte} onFeito={feito} onFechar={() => setAberto(null)} />
                </div>
              )}
              {(este === 'quinzena' || este === 'encerrar') && (
                <FormData p={p} acao={este} onFeito={feito} onFechar={() => setAberto(null)} />
              )}
            </li>
          )
        })}
      </ul>

      {aberto?.tipo === 'nova' ? (
        <FormPosicao clienteId={clienteId} onFeito={feito} onFechar={() => setAberto(null)} />
      ) : (
        <Botao variante="secundario" className="self-start" onClick={() => abrir({ tipo: 'nova' })}>+ Nova posição</Botao>
      )}

      <MensalSemDia clienteId={clienteId} temPosicao={ativas.length > 0} />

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
