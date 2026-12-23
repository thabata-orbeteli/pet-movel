import { useEffect, useState, type FormEvent } from 'react'
import Botao from './Botao'
import { useCarregar } from './Carregavel'
import EscolherEndereco from './EscolherEndereco'
import ListaBusca from './ListaBusca'
import ObservacaoCliente from './ObservacaoCliente'
import ObservacaoDoDia from './ObservacaoDoDia'
import ValorAoAgendar from './ValorAoAgendar'
import SugestoesEncaixe from './SugestoesEncaixe'
import { guardarValoresDigitados } from '../dados/precos'
import { ultimaVanCliente } from '../dados/encaixe'
import { criarAvulso, listarClientesAtivos, listarPetsCliente, listarServicosAtivos } from '../dados/planejamento'
import { HORARIOS_JANELA, formatarHora, detalheCliente, validarJanela, type Van } from '../lib/planejamento'
import { formatarData } from '../lib/precos'
import { ENDERECO_PRINCIPAL, validarEscolha, type EscolhaEndereco } from '../lib/enderecoCliente'

/** `valor`: digitado pelo Carlos ao agendar (undefined = vale o preço do dia; Thábata 17/12) */
type Linha = { chave: number; pet: string | null; servico: string | null; valor?: number | null }
let seq = 0

/** Formulário do atendimento avulso: entra no fim da lista da van escolhida. */
export default function AtendimentoAvulso({ data, vans, jaNoDia, onCriado, onFechar, clienteInicial }: {
  data: string
  vans: Van[]
  /**
   * o que cada cliente já tem no dia (não cancelado), por cliente: "pet|serviço" → "Pet: Serviço" (Thábata 16/12).
   * Mesmo pet e mesmo serviço: pergunta antes. Mesmo cliente com outro pet ou serviço: só avisa (banho de manhã, tosa depois).
   */
  jaNoDia?: ReadonlyMap<string, ReadonlyMap<string, string>>
  onCriado: () => void
  onFechar: () => void
  /** U101: cliente já escolhido (vindo da ficha do cliente) */
  clienteInicial?: string | null
}) {
  const clientes = useCarregar(listarClientesAtivos)
  const servicos = useCarregar(listarServicosAtivos)
  const [cliente, setCliente] = useState<string | null>(clienteInicial ?? null)
  const [van, setVan] = useState<string | null>(vans[0]?.id ?? null)
  const [pets, setPets] = useState<{ id: string; nome: string; porte: string | null }[]>([])
  const [linhas, setLinhas] = useState<Linha[]>([{ chave: ++seq, pet: null, servico: null }])
  const [inicio, setInicio] = useState<string | null>(null)
  const [fim, setFim] = useState<string | null>(null)
  const [endereco, setEndereco] = useState<EscolhaEndereco>(ENDERECO_PRINCIPAL)
  const [avulsoAberto, setAvulsoAberto] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  const [observacao, setObservacao] = useState('')

  // Ao escolher o cliente: uma linha por pet, com o primeiro serviço (o mais comum) já escolhido
  useEffect(() => {
    if (!cliente) return
    let vivo = true
    listarPetsCliente(cliente).then(
      (lista) => {
        if (!vivo) return
        setPets(lista)
        const padrao = servicos.dados?.[0]?.id ?? null
        setLinhas(lista.length ? lista.map((p) => ({ chave: ++seq, pet: p.id, servico: padrao })) : [{ chave: ++seq, pet: null, servico: null }])
      },
      (e: Error) => vivo && setErro(e.message),
    )
    return () => {
      vivo = false
    }
  }, [cliente, servicos.dados])

  // U105: ao escolher o cliente, a van vem com a última em que ele foi atendido (o Carlos troca à vontade)
  useEffect(() => {
    if (!cliente) return
    let vivo = true
    Promise.resolve().then(() => ultimaVanCliente(cliente)).then((v) => { if (vivo && v && vans.some((x) => x.id === v)) setVan(v) }, () => {})
    return () => { vivo = false }
  }, [cliente]) // eslint-disable-line react-hooks/exhaustive-deps

  // trocou o pet ou o serviço: o valor volta a ser o do dia
  const mudarLinha = (chave: number, campo: 'pet' | 'servico', v: string | null) =>
    setLinhas((ls) => ls.map((l) => (l.chave === chave ? { ...l, [campo]: v, valor: undefined } : l)))
  const mudarValor = (chave: number, v: number | null) =>
    setLinhas((ls) => ls.map((l) => (l.chave === chave ? { ...l, valor: v } : l)))

  async function enviar(e: FormEvent) {
    e.preventDefault()
    if (!cliente) return setErro('Escolha o cliente.')
    if (!van) return setErro('Escolha a van.')
    const itens = linhas.filter((l) => l.pet || l.servico)
    if (!itens.length || itens.some((l) => !l.pet || !l.servico)) return setErro('Escolha o pet e o serviço de cada linha.')
    const msgJanela = validarJanela(inicio, fim)
    if (msgJanela) return setErro(msgJanela)
    const msgEndereco = validarEscolha(endereco, avulsoAberto)
    if (msgEndereco) return setErro(msgEndereco)
    const repetidos = itens.map((l) => jaNoDia?.get(cliente)?.get(`${l.pet}|${l.servico}`)).filter((x): x is string => !!x)
    if (repetidos.length
        && !window.confirm(`${repetidos.join(', ')} já está agendado neste dia. Tem certeza que quer agendar de novo?`)) return
    setSalvando(true)
    try {
      await criarAvulso({
        data, van_id: van, cliente_id: cliente, janela_inicio: inicio, janela_fim: fim,
        endereco_id: endereco.endereco_id, endereco_avulso: endereco.endereco_avulso?.trim() || null,
        observacao_dia: observacao.trim() || null,
        itens: itens.map((l) => ({ pet_id: l.pet!, servico_id: l.servico! })),
      })
    } catch (x) {
      setErro((x as Error).message)
      setSalvando(false)
      return
    }
    try {
      // valor mudado ao agendar vira o preço do pet a partir deste dia (Thábata 17/12)
      await guardarValoresDigitados(data, itens)
      onCriado()
    } catch (x) {
      setErro(`Incluído no dia, mas o valor não foi guardado: ${(x as Error).message}`)
    } finally {
      setSalvando(false)
    }
  }

  const opcoesHora = (lista: string[]) => lista.map((h) => ({ valor: h, rotulo: formatarHora(h) }))

  return (
    <form onSubmit={enviar} aria-label="Atendimento avulso" className="bg-white rounded-2xl border-2 border-amarelo p-4 flex flex-col gap-3">
      <h2 className="text-xl font-bold">Atendimento avulso · {formatarData(data)}</h2>
      {(erro || clientes.erro || servicos.erro) && (
        <p role="alert" className="text-erro font-semibold">{erro ?? clientes.erro ?? servicos.erro}</p>
      )}
      <div className="grid sm:grid-cols-2 gap-3">
        <ListaBusca
          rotulo="Cliente"
          obrigatorio
          placeholder="Nome, pet ou condomínio"
          opcoes={(clientes.dados ?? []).map((c) => ({ valor: c.id, rotulo: c.nome, detalhe: detalheCliente(c) }))}
          valor={cliente}
          onChange={(v) => { setCliente(v); setEndereco(ENDERECO_PRINCIPAL); setAvulsoAberto(false) }}
        />
        <ListaBusca rotulo="Van" obrigatorio opcoes={vans.map((v) => ({ valor: v.id, rotulo: v.nome }))} valor={van} onChange={setVan} />
      </div>
      {cliente && <ObservacaoCliente soLer clienteId={cliente} />}
      {/* U82: qual van do dia já passa perto e tem vaga; "Encaixar aí" só escolhe a van */}
      {cliente && <SugestoesEncaixe clienteId={cliente} inicio={data} soNoDia linhas={linhas} onEscolher={(_, v) => setVan(v)} />}
      {cliente && (
        <EscolherEndereco clienteId={cliente} valor={endereco} avulsoAberto={avulsoAberto}
          onChange={(v, aberto) => { setEndereco(v); setAvulsoAberto(aberto) }} />
      )}
      {cliente && jaNoDia?.get(cliente) && (
        <p role="status" className="text-sm rounded-xl bg-aviso p-2">
          Este cliente já está neste dia ({[...jaNoDia.get(cliente)!.values()].join(', ')}). Pode seguir se for outro pet ou outra visita.
        </p>
      )}
      {cliente && (
        <fieldset className="flex flex-col gap-2 min-w-0">
          <legend className="font-semibold">Pets e serviços</legend>
          {pets.length === 0 && <p className="text-sm text-suave">Este cliente não tem pet ativo cadastrado.</p>}
          {linhas.map((l, i) => (
            <div key={l.chave} className="linha-servico">
              <ListaBusca
                rotulo={`Pet ${i + 1}`} rotuloVisivel="Pet"
                opcoes={pets.map((p) => ({ valor: p.id, rotulo: p.porte ? `${p.nome} (${p.porte})` : p.nome }))}
                valor={l.pet}
                onChange={(v) => mudarLinha(l.chave, 'pet', v)}
              />
              <ListaBusca
                rotulo={`Serviço ${i + 1}`} rotuloVisivel="Serviço"
                opcoes={(servicos.dados ?? []).map((s) => ({ valor: s.id, rotulo: s.nome }))}
                valor={l.servico}
                onChange={(v) => mudarLinha(l.chave, 'servico', v)}
              />
              <ValorAoAgendar rotulo={`Valor ${i + 1}`} pet={l.pet} servico={l.servico} data={data}
                digitado={l.valor} onChange={(v) => mudarValor(l.chave, v)} />
              <Botao
                variante="secundario"
                aria-label={`Tirar a linha ${i + 1}`}
                disabled={linhas.length === 1}
                onClick={() => setLinhas((ls) => ls.filter((x) => x.chave !== l.chave))}
              >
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
          <p className="text-xs text-suave">Valor da tabela. Se mudar, vale também para as próximas vezes deste pet.</p>
        </fieldset>
      )}
      <div className="grid grid-cols-2 gap-3 sm:max-w-md">
        <ListaBusca rotulo="Janela: das (opcional)" opcoes={opcoesHora(HORARIOS_JANELA.slice(0, -1))} valor={inicio} onChange={setInicio} />
        <ListaBusca rotulo="até" opcoes={opcoesHora(HORARIOS_JANELA.slice(1))} valor={fim} onChange={setFim} />
      </div>
      <ObservacaoDoDia valor={observacao} onChange={setObservacao} />
      <div className="flex gap-2 justify-end">
        <Botao variante="voltar" onClick={onFechar}>Cancelar</Botao>
        <Botao type="submit" disabled={salvando}>{salvando ? 'Salvando…' : 'Incluir no dia'}</Botao>
      </div>
    </form>
  )
}
