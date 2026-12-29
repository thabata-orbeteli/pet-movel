import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import Botao from './Botao'
import { useCarregar } from './Carregavel'
import EscolherEndereco from './EscolherEndereco'
import ListaBusca from './ListaBusca'
import ObservacaoDoDia from './ObservacaoDoDia'
import { editarAtendimento, listarPetsCliente, listarServicosAtivos, type MudancasDia } from '../dados/planejamento'
import { itensMudaram } from '../lib/agendaFixa'
import { mesmaEscolha, validarEscolha, type EscolhaEndereco } from '../lib/enderecoCliente'
import { HORARIOS_JANELA, descreverCliente, formatarHora, validarJanela, type AtendimentoDia, type Van } from '../lib/planejamento'
import { hojeISO } from '../lib/prestadores'
import { segundaDaSemana } from '../lib/frequencia'

type Linha = { chave: number; pet: string | null; servico: string | null }
let seq = 0
const opcoesHora = (lista: string[]) => lista.map((h) => ({ valor: h, rotulo: formatarHora(h) }))
const hhmm = (v: string | null) => (v ? v.slice(0, 5) : null)

/** Domingo não tem atendimento. */
const ehDomingo = (iso: string) => new Date(`${iso}T12:00:00Z`).getUTCDay() === 0

/** "Editar este dia": só este atendimento muda; a posição-padrão do cliente fica como está. */
export default function EditarDia({ a, vans, onFeito, onFechar, desde }: {
  a: AtendimentoDia
  vans: Van[]
  onFeito: (novaData: string | null) => void
  onFechar: () => void
  /** primeiro dia aceito (hoje ou o início dos dados reais) */
  desde?: string
}) {
  const hoje = desde ?? hojeISO()
  const pets = useCarregar(() => listarPetsCliente(a.cliente.id), a.cliente.id)
  const servicos = useCarregar(listarServicosAtivos)
  const [data, setData] = useState(a.data)
  const [van, setVan] = useState<string | null>(a.van_id)
  const [inicio, setInicio] = useState<string | null>(hhmm(a.janela_inicio))
  const [fim, setFim] = useState<string | null>(hhmm(a.janela_fim))
  const [linhas, setLinhas] = useState<Linha[]>(() =>
    a.itens.length
      ? a.itens.map((i) => ({ chave: ++seq, pet: i.pet.id, servico: i.servico.id }))
      : [{ chave: ++seq, pet: null, servico: null }],
  )
  const enderecoAntes: EscolhaEndereco = { endereco_id: a.endereco_id ?? null, endereco_avulso: a.endereco_avulso ?? null }
  const [endereco, setEndereco] = useState<EscolhaEndereco>(enderecoAntes)
  const [avulsoAberto, setAvulsoAberto] = useState(!!a.endereco_avulso)
  const [observacao, setObservacao] = useState(a.observacao_dia ?? '')
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  const nome = descreverCliente(a.cliente)

  const mudarLinha = (chave: number, campo: 'pet' | 'servico', v: string | null) =>
    setLinhas((ls) => ls.map((l) => (l.chave === chave ? { ...l, [campo]: v } : l)))

  async function enviar(e: FormEvent) {
    e.preventDefault()
    if (!data) return setErro('Escolha o dia.')
    if (data !== a.data && data < hoje) return setErro('Não dá para reagendar para um dia que já passou.')
    if (ehDomingo(data)) return setErro('Não há atendimento no domingo.')
    if (!van) return setErro('Escolha a van.')
    const preenchidos = linhas.filter((l) => l.pet || l.servico)
    if (!preenchidos.length) return setErro('Escolha pelo menos um pet e um serviço.')
    if (preenchidos.some((l) => !l.pet || !l.servico)) return setErro('Escolha o pet e o serviço de cada linha.')
    const msgJanela = validarJanela(inicio, fim)
    if (msgJanela) return setErro(msgJanela)
    const msgEndereco = validarEscolha(endereco, avulsoAberto)
    if (msgEndereco) return setErro(msgEndereco)

    const mudancas: MudancasDia = {}
    if (data !== a.data) mudancas.data = data
    if (van !== a.van_id) mudancas.van_id = van
    if (inicio !== hhmm(a.janela_inicio) || fim !== hhmm(a.janela_fim)) {
      mudancas.janela_inicio = inicio
      mudancas.janela_fim = fim
    }
    if (!mesmaEscolha(endereco, enderecoAntes)) {
      mudancas.endereco_id = endereco.endereco_id
      mudancas.endereco_avulso = endereco.endereco_avulso?.trim() || null
    }
    if (observacao.trim() !== (a.observacao_dia ?? '')) mudancas.observacao_dia = observacao.trim() || null
    const itens = preenchidos.map((l) => ({ pet_id: l.pet!, servico_id: l.servico! }))
    const antes = a.itens.map((i) => ({ pet_id: i.pet.id, servico_id: i.servico.id }))
    const novosItens = itensMudaram(antes, itens) ? itens : null
    if (!Object.keys(mudancas).length && !novosItens) return setErro('Nada mudou.')

    setSalvando(true)
    setErro(null)
    try {
      await editarAtendimento(a.id, mudancas, novosItens)
      onFeito(mudancas.data ?? null)
    } catch (x) {
      setErro((x as Error).message)
    } finally {
      setSalvando(false)
    }
  }

  return (
    <form noValidate onSubmit={enviar} aria-label="Editar este dia" className="bg-white rounded-2xl border border-borda p-4 flex flex-col gap-3">
      <h2 className="text-xl font-bold">Editar este dia · {nome}</h2>
      <p className="text-sm text-suave">
        Muda só este dia.
        {a.frequencia && <>{' '}Para mudar sempre, <Link className="font-semibold text-escuro underline"
          to={`/admin/clientes/${a.cliente.id}?voltar=${encodeURIComponent(`/admin?dia=${a.data}`)}&secao=agenda-fixa`}>abra a agenda fixa</Link>.</>}
      </p>
      {(erro || pets.erro || servicos.erro) && <p role="alert" className="text-erro font-semibold">{erro ?? pets.erro ?? servicos.erro}</p>}
      <div className="grid sm:grid-cols-2 gap-3">
        <div className="flex flex-col gap-1">
          <label htmlFor={`dia-${a.id}`} className="font-semibold">Dia</label>
          <input id={`dia-${a.id}`} type="date" className="campo" min={hoje} value={data} onChange={(e) => setData(e.target.value)} />
        </div>
        <ListaBusca rotulo="Van" obrigatorio opcoes={vans.map((v) => ({ valor: v.id, rotulo: v.nome }))} valor={van} onChange={setVan} />
      </div>
      {a.frequencia === 'quinzenal' && data && segundaDaSemana(data) !== segundaDaSemana(a.data) && (
        <p role="note" className="rounded-xl bg-aviso p-3 text-sm">
          <strong>Este dia é de outra semana.</strong> Os próximos banhos não mudam. Se o cliente trocou de quinzena, volte e use
          Cancelar › Mudar a quinzena.
        </p>
      )}
      <EscolherEndereco clienteId={a.cliente.id} valor={endereco} avulsoAberto={avulsoAberto}
        onChange={(v, aberto) => { setEndereco(v); setAvulsoAberto(aberto) }} />
      <fieldset className="flex min-w-0 flex-col gap-2">
        <legend className="font-semibold">Pets e serviços</legend>
        {linhas.map((l, i) => (
          <div key={l.chave} className="grid grid-cols-1 gap-2 items-end sm:grid-cols-[1fr_1fr_auto]">
            <ListaBusca rotulo={`Pet ${i + 1}`} rotuloVisivel="Pet"
              opcoes={(pets.dados ?? []).map((p) => ({ valor: p.id, rotulo: p.porte ? `${p.nome} (${p.porte})` : p.nome }))}
              valor={l.pet} onChange={(v) => mudarLinha(l.chave, 'pet', v)} />
            <ListaBusca rotulo={`Serviço ${i + 1}`} rotuloVisivel="Serviço" opcoes={(servicos.dados ?? []).map((s) => ({ valor: s.id, rotulo: s.nome }))}
              valor={l.servico} onChange={(v) => mudarLinha(l.chave, 'servico', v)} />
            {linhas.length > 1 && (
              <Botao variante="discreto" className="justify-self-start" aria-label={`Tirar a linha ${i + 1}`}
                onClick={() => setLinhas((ls) => ls.filter((x) => x.chave !== l.chave))}>
                Tirar
              </Botao>
            )}
          </div>
        ))}
        <div className="flex flex-wrap gap-2">
          {linhas.some((l) => l.pet) && (
            <Botao variante="discreto"
              onClick={() => setLinhas((ls) => [...ls, { chave: ++seq, pet: [...ls].reverse().find((l) => l.pet)?.pet ?? null, servico: null }])}>
              + Serviço no mesmo pet
            </Botao>
          )}
          <Botao variante="discreto" onClick={() => setLinhas((ls) => [...ls, { chave: ++seq, pet: null, servico: null }])}>
            + Outro pet
          </Botao>
        </div>
      </fieldset>
      <div className="grid grid-cols-2 gap-3 sm:max-w-md">
        <ListaBusca rotulo="Janela: das (opcional)" opcoes={opcoesHora(HORARIOS_JANELA.slice(0, -1))} valor={inicio} onChange={setInicio} />
        <ListaBusca rotulo="até" opcoes={opcoesHora(HORARIOS_JANELA.slice(1))} valor={fim} onChange={setFim} />
      </div>
      <ObservacaoDoDia valor={observacao} onChange={setObservacao} />
      <div className="flex gap-2 justify-end">
        <Botao variante="voltar" onClick={onFechar}>Voltar</Botao>
        <Botao type="submit" disabled={salvando}>{salvando ? 'Salvando…' : 'Salvar este dia'}</Botao>
      </div>
    </form>
  )
}
