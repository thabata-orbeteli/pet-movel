import CampoCidade from '../componentes/CampoCidade'
import { rotuloVoltar, voltarSeguro } from '../lib/voltar'
import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import Botao from '../componentes/Botao'
import CampoCep from '../componentes/CampoCep'
import CampoWhatsApp from '../componentes/CampoWhatsApp'
import AgendaFixa from '../componentes/AgendaFixa'
import ViagensCliente from '../componentes/ViagensCliente'
import EnderecosCliente from '../componentes/EnderecosCliente'
import SaldoAnterior from '../componentes/SaldoAnterior'
import AtendimentosCliente from '../componentes/AtendimentosCliente'
import { useCarregar } from '../componentes/Carregavel'
import CondominioForm from '../componentes/CondominioForm'
import HistoricoCliente from '../componentes/HistoricoCliente'
import PetForm from '../componentes/PetForm'
import PrecosCliente from '../componentes/PrecosCliente'
import ListaBusca from '../componentes/ListaBusca'
import ApagarPetTemporario from '../componentes/ApagarPetTemporario'
import {
  buscarCliente, buscarNfCliente, clientesParecidos, emAbertoCliente, anteciparFatura, juntarClientes, listarBairrosAtendidos, listarCondominios,
  listarEnderecosClientes, salvarCliente, salvarNfCliente, type Cliente, type ClienteParecido,
} from '../dados/clientes'
import { listarClientesAtivos } from '../dados/planejamento'
import { detalheCliente } from '../lib/planejamento'
import { erroDocumento, mascararDocumento, nfVazia, tipoDocumento, type NotaFiscalCliente } from '../lib/notaFiscal'
import { agruparAreas, bairroNovo } from '../lib/areas'
import { formatarReais, formatarWhatsApp } from '../lib/formatos'
import { listarEspecies, listarPets, listarRacas, type PetCadastrado } from '../dados/pets'
import { condominiosDaForma, formaDoCondominio, rotulosUnidade } from '../lib/condominio'
import { ehIdoso, textoInativo } from '../lib/pets'
import {
  PAPEIS, QUEM_E, ajustarPrincipais, contatoEmBranco, contatoVazio, faltaCompletar, tornarPrincipal, validarCliente,
  type Contato, type Papel, type Pendencias, type QuemE,
} from '../lib/contatos'
import ObservacoesEquipe from '../componentes/ObservacoesEquipe'
import { listarPosicoes } from '../dados/agendaFixa'
import { listarEnderecosExtras } from '../dados/enderecos'

const clienteVazio: Cliente = {
  nome: '', condominio_id: null, torre: null, apto: null, cep: null, rua: null, numero: null,
  bairro: null, cidade: null, empresa_nome: null, restricao_horario: null, recado_equipe: null, demora_descer: false, forma_cobranca: 'plano',
  cliente_desde: null, ativo: true,
}

let sequencia = 0
const novaChave = () => `novo-${++sequencia}`

/** Contato 1 já com o nome do cliente e os 3 papéis (paga, agenda, leva e busca); falta só o WhatsApp. */
const contatoSugerido = (chave: string, nome: string): Contato =>
  ajustarPrincipais([{ ...contatoVazio(chave), nome, paga: true, agenda: true, leva_busca: true }])[0]

function Texto({ rotulo, valor, onChange, ...resto }: {
  rotulo: string
  valor: string | null
  onChange: (v: string | null) => void
  placeholder?: string
  inputMode?: 'numeric' | 'text'
}) {
  return (
    <label className="flex flex-col gap-1 font-semibold">
      {rotulo}
      <input className="campo" value={valor ?? ''} onChange={(e) => onChange(e.target.value || null)} {...resto} />
    </label>
  )
}

function SecaoPets({ clienteId, abrirPet, onPetSalvo }: {
  clienteId: string
  /** pet aberto já em edição (clique no nome do pet na Agenda; Thábata 16/12) */
  abrirPet?: string | null
  onPetSalvo?: () => void
}) {
  const pets = useCarregar(() => listarPets(clienteId))
  const especies = useCarregar(listarEspecies)
  const racas = useCarregar(listarRacas)
  // undefined = formulário fechado; null = pet novo; objeto = editando
  const [editando, setEditando] = useState<PetCadastrado | null | undefined>(undefined)
  const [abriu, setAbriu] = useState(false)
  useEffect(() => {
    if (abriu || !abrirPet || !pets.dados) return
    const p = pets.dados.find((x) => x.id === abrirPet)
    if (p) {
      setEditando(p)
      setTimeout(() => document.getElementById('titulo-pets')?.scrollIntoView?.({ behavior: 'smooth' }), 0)
    }
    setAbriu(true)
  }, [abrirPet, abriu, pets.dados])

  const nomeRaca = (id: string | null) => racas.dados?.find((r) => r.id === id)?.nome
  const erro = pets.erro ?? especies.erro ?? racas.erro
  const pronto = especies.dados && racas.dados

  return (
    <section className="bg-white rounded-2xl border border-borda p-4 flex flex-col gap-3 mt-4" aria-labelledby="titulo-pets">
      <h2 id="titulo-pets" className="text-xl font-bold">Pets</h2>
      {erro && <p role="alert" className="rounded-xl bg-aviso p-3 text-erro">{erro}</p>}
      {pets.dados?.length === 0 && editando === undefined && <p className="text-suave">Nenhum pet cadastrado ainda.</p>}
      <ul className="flex flex-col gap-2">
        {pets.dados?.map((p) => (
          <li key={p.id}>
            <button type="button" onClick={() => setEditando(p)}
              className={`w-full min-h-11 text-left rounded-xl border border-borda px-3 py-2 bg-fundo ${p.ativo ? '' : 'opacity-60'}`}>
              <span className="font-semibold">
                {[p.nome, nomeRaca(p.raca_id), `porte ${p.porte}`].filter(Boolean).join(' · ')}
              </span>
              {ehIdoso(p) && <span className="ml-2 rounded-lg bg-amarelo px-2 text-sm">idoso</span>}
              {!p.ativo && <span className="ml-2 rounded-lg bg-aviso px-2 text-sm">{textoInativo(p)}</span>}
              {p.observacoes && <span className="block text-sm text-suave">{p.observacoes}</span>}
              {p.nota_equipe && <span className="block text-sm"><strong>Equipe:</strong> {p.nota_equipe}</span>}
            </button>
          </li>
        ))}
      </ul>
      {editando !== undefined && pronto && (
        <PetForm
          key={editando?.id ?? 'novo'}
          clienteId={clienteId}
          pet={editando ?? undefined}
          especies={especies.dados!}
          racas={racas.dados!}
          onSalvo={() => { setEditando(undefined); pets.recarregar(); onPetSalvo?.() }}
          onCancelar={() => setEditando(undefined)}
        />
      )}
      {editando === undefined && (
        <Botao variante="secundario" className="self-start" disabled={!pronto} onClick={() => setEditando(null)}>
          + Adicionar pet
        </Botao>
      )}
    </section>
  )
}

/** Tipo do endereço (U20): lista suspensa, como toda escolha (Thábata 09/12). */
type TipoEndereco = 'condominio' | 'casa' | 'comercial'
/** Thábata 16/12: primeiro "Casa, prédio ou comercial?"; casa e prédio perguntam "É em condomínio?". */
type Forma = 'casa' | 'predio' | 'comercial'

/** Botões de escolha única (grandes, um toque). */
function Escolha<T extends string>({ rotulo, opcoes, valor, onChange }: {
  rotulo: string; opcoes: { valor: T; rotulo: string }[]; valor: T; onChange: (v: T) => void
}) {
  return (
    <fieldset className="flex flex-col gap-1">
      <legend className="font-semibold mb-1">{rotulo}</legend>
      <div className="flex flex-wrap gap-2">
        {opcoes.map((o) => (
          <label key={o.valor} className={`min-h-11 px-4 inline-flex items-center gap-2 rounded-xl border cursor-pointer ${valor === o.valor ? 'border-escuro bg-amarelo font-semibold' : 'border-borda bg-white'}`}>
            <input type="radio" className="sr-only" name={rotulo} checked={valor === o.valor} onChange={() => onChange(o.valor)} />
            {o.rotulo}
          </label>
        ))}
      </div>
    </fieldset>
  )
}

/**
 * U101 (Tata 22/12, prévia v2): cada seção da ficha é uma linha leve de 44 px (nome, resumo cinza, ›) que abre ali
 * mesmo. O conteúdo só é montado quando abre (a ficha abre rápido e não busca o que ninguém vai ver).
 */
function Linha({ titulo, resumo, aberto, onTrocar, children }: {
  titulo: string; resumo?: ReactNode; aberto: boolean; onTrocar: () => void; children: ReactNode
}) {
  return (
    <li className="border-t border-borda first:border-t-0">
      <button type="button" aria-expanded={aberto} onClick={onTrocar}
        className="w-full min-h-11 px-4 py-2 flex items-center justify-between gap-2 text-left">
        <span className="font-semibold">{titulo}</span>
        <span className="flex items-center gap-2 text-suave text-sm">
          {resumo}
          <span aria-hidden="true" className={`text-lg transition-transform ${aberto ? 'rotate-90' : ''}`}>›</span>
        </span>
      </button>
      {aberto && <div className="px-2 pb-3">{children}</div>}
    </li>
  )
}

function Grupo({ titulo, children }: { titulo?: string; children: ReactNode }) {
  return (
    <div className="mt-4">
      {titulo && <h2 className="px-1 pb-1 text-sm font-semibold uppercase text-suave">{titulo}</h2>}
      <ul className="bg-white rounded-2xl border border-borda">{children}</ul>
    </div>
  )
}

const DIAS = ['', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado']
const FREQ: Record<string, string> = { semanal: 'Semanal', quinzenal: 'Quinzenal', mensal: 'Mensal' }

/** "Agendar ▾" (U101): os 3 jeitos de agendar num botão só. */
function Agendar({ clienteId, onAgendaFixa }: { clienteId: string; onAgendaFixa: () => void }) {
  const [aberto, setAberto] = useState(false)
  const item = 'block min-h-11 px-4 py-2 text-left no-underline text-escuro hover:bg-fundo'
  return (
    <div className="relative ml-auto">
      <Botao aria-expanded={aberto} onClick={() => setAberto((a) => !a)}>Agendar {aberto ? '▴' : '▾'}</Botao>
      {aberto && (
        <div role="menu" className="absolute right-0 z-30 mt-1 w-72 bg-white border border-borda rounded-xl shadow-lg py-1">
          <Link role="menuitem" to={`/admin?avulso=${clienteId}`} className={item}>
            <span className="font-semibold">Um dia</span>
            <span className="block text-sm text-suave">Abre a Agenda com este cliente escolhido</span>
          </Link>
          <Link role="menuitem" to={`/admin/encaixar?cliente=${clienteId}`} className={item}>
            <span className="font-semibold">Pôr em Pendências</span>
            <span className="block text-sm text-suave">Sem dia ainda; o Carlos escolhe depois</span>
          </Link>
          <button type="button" role="menuitem" className={`${item} w-full`} onClick={() => { setAberto(false); onAgendaFixa() }}>
            <span className="font-semibold">Agenda fixa</span>
            <span className="block text-sm text-suave">Toda semana, quinzenal, mensal…</span>
          </button>
        </div>
      )}
    </div>
  )
}

/** Thábata 16/12: logo no alto da ficha, quanto o cliente deve e o botão de dar baixa. */
function EmAbertoNoTopo({ clienteId }: { clienteId: string }) {
  const aberto = useCarregar(useCallback(() => emAbertoCliente(clienteId), [clienteId]))
  const navegar = useNavigate()
  const [erro, setErro] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  // Thábata 16/12: cobrança antecipada (viagem, pet faleceu, quer adiantar) = só o que já foi feito no mês
  async function cobrarAgora() {
    if (!window.confirm('Cobrar agora o que já foi feito neste mês? Abre a cobrança deste cliente para enviar.')) return
    setOcupado(true)
    setErro(null)
    try {
      await anteciparFatura(clienteId)
      const hoje = new Date()
      // Thábata 19/12: abre direto a cobrança deste cliente (a lista de todos fica a um link)
      navegar(`/admin/cobrar?enviar=1&mes=${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}&cliente=${clienteId}`)
    } catch (x) {
      setErro((x as Error).message)
      setOcupado(false)
    }
  }
  const a = aberto.dados
  if (aberto.erro || a === undefined) return null
  const deve = !!a && a.valor > 0
  // U101: faixa fina, borda vermelha se deve, verde se em dia; "Ver fatura" e "Cobrar agora" são links
  return (
    <div className={`mb-3 rounded-xl border border-borda border-l-4 bg-white px-3 py-2 flex flex-wrap items-center justify-between gap-2 ${deve ? 'border-l-erro' : 'border-l-verde'}`}>
      <p className="font-semibold">
        {!a ? 'Sem fatura ainda' : a.valor > 0 ? `Em aberto: ${formatarReais(a.valor)}` : a.valor < 0 ? `Crédito: ${formatarReais(-a.valor)}` : 'Em dia'}
        {a && <span className="ml-2 text-sm font-normal text-suave">até a fatura de {a.mes.slice(5, 7)}/{a.mes.slice(0, 4)}</span>}
      </p>
      <div className="flex flex-wrap gap-4">
        {a && <Link to={`/admin/faturas/${a.faturaId}`} className="min-h-11 inline-flex items-center font-semibold">Ver fatura</Link>}
        <button type="button" disabled={ocupado} onClick={() => void cobrarAgora()}
          className="min-h-11 inline-flex items-center font-semibold underline text-escuro disabled:opacity-50">Cobrar agora</button>
      </div>
      {erro && <p role="alert" className="w-full text-erro font-semibold">{erro}</p>}
    </div>
  )
}

/** Junta um cadastro repetido neste (Thábata 16/12): tudo do outro vem para cá e o outro some. */
function JuntarRepetido({ clienteId, nome }: { clienteId: string; nome: string }) {
  const [aberto, setAberto] = useState(false)
  const clientes = useCarregar(listarClientesAtivos)
  const [outro, setOutro] = useState<string | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [juntando, setJuntando] = useState(false)
  const escolhido = clientes.dados?.find((c) => c.id === outro)
  async function juntar() {
    if (!escolhido) return
    if (!window.confirm(`Trazer para ${nome} tudo de ${escolhido.nome} (pets, contatos, agenda, atendimentos, preços, faturas) e apagar o cadastro repetido? Fatura do mesmo mês nos dois vira uma só.`)) return
    setJuntando(true)
    setErro(null)
    try {
      await juntarClientes(clienteId, escolhido.id)
      window.location.reload()
    } catch (x) {
      setErro((x as Error).message)
      setJuntando(false)
    }
  }
  return (
    <section className="bg-white rounded-2xl border border-borda p-4 flex flex-col gap-3 mt-4" aria-labelledby="titulo-juntar">
      <h2 id="titulo-juntar" className="text-xl font-bold">Cadastro repetido?</h2>
      {!aberto ? (
        <Botao variante="secundario" className="self-start" onClick={() => setAberto(true)}>Juntar outro cadastro neste</Botao>
      ) : (
        <>
          <ListaBusca rotulo="Cadastro repetido" placeholder="Nome, pet ou condomínio"
            opcoes={(clientes.dados ?? []).filter((c) => c.id !== clienteId).map((c) => ({ valor: c.id, rotulo: c.nome, detalhe: detalheCliente(c) }))}
            valor={outro} onChange={setOutro} />
          <p className="text-sm text-suave">
            Tudo do cadastro escolhido vem para este (pets de mesmo nome viram um só). Depois o repetido é apagado.
          </p>
          {erro && <p role="alert" className="text-erro font-semibold">{erro}</p>}
          <div className="flex gap-2">
            <Botao disabled={!escolhido || juntando} onClick={juntar}>{juntando ? 'Juntando…' : 'Juntar'}</Botao>
            <Botao variante="secundario" onClick={() => { setAberto(false); setOutro(null) }}>Voltar</Botao>
          </div>
        </>
      )}
      <ApagarPetTemporario clienteId={clienteId} />
    </section>
  )
}

export default function ClienteEditar() {
  const { id } = useParams()
  const navegar = useNavigate()
  // U72: aberta pela Agenda (nome do cliente no cartão) volta para o mesmo dia da Agenda
  const [busca] = useSearchParams()
  // Thábata 16/12: aberta de qualquer tela (nome do cliente ou do pet) volta para ela, ao salvar ou no "Voltar"
  const voltarAgenda = voltarSeguro(busca.get('voltar'))
  const voltarPara = voltarAgenda ?? '/admin/clientes'
  const rotuloVolta = voltarAgenda ? rotuloVoltar(voltarAgenda) : null
  // volta pelo histórico quando dá (o "voltar" do navegador continua certo); senão, abre a tela de origem
  const voltar = () => {
    if (!voltarAgenda) return
    if (((window.history.state as { idx?: number } | null)?.idx ?? 0) > 0) navegar(-1)
    else navegar(voltarAgenda, { replace: true })
  }
  const aoClicarVoltar = (e: { preventDefault: () => void }) => {
    if (!voltarAgenda) return
    e.preventDefault()
    voltar()
  }
  const condominios = useCarregar(listarCondominios)
  // U19: bairros onde já há cliente; bairro novo só gera aviso (sem trava)
  const enderecos = useCarregar(listarEnderecosClientes)
  const bairrosManuais = useCarregar(listarBairrosAtendidos) // U53: condomínios e bairros cadastrados à mão também contam
  const [cliente, setCliente] = useState<Cliente>(clienteVazio)
  const [forma, setForma] = useState<Forma>('predio')
  const [emCondominio, setEmCondominio] = useState(true)
  const tipo: TipoEndereco = forma === 'comercial' ? 'comercial' : emCondominio ? 'condominio' : 'casa'
  // Thábata 16/12: cliente novo já vem com o Contato 1 fazendo os 3 papéis (o Carlos desmarca se precisar)
  // Thábata 18/12: vale também para o cliente salvo sem nenhum contato (os que vieram da migração)
  const [contatos, setContatos] = useState<Contato[]>(() => id ? [contatoVazio(novaChave())] : [contatoSugerido(novaChave(), '')])
  // chave do Contato 1 sugerido num cliente salvo sem contatos (null = não há sugestão)
  const [sugerido, setSugerido] = useState<string | null>(null)
  const [carregando, setCarregando] = useState(!!id)
  const [novoCondominio, setNovoCondominio] = useState<string | null>(null)
  const [erros, setErros] = useState<string[]>([])
  const [salvando, setSalvando] = useState(false)
  // Pendências com que o cliente existente chegou da migração (só vale para quem já está salvo)
  const [pendencias, setPendencias] = useState<Pendencias | undefined>(undefined)
  // U60: nota fiscal (tabela à parte, só o admin); nfExiste = o cliente já tem a linha no banco
  const [nf, setNf] = useState<NotaFiscalCliente>(nfVazia)
  const [nfExiste, setNfExiste] = useState(false)
  // Thábata 16/12: antes de criar, pergunta se já não existe (mesmo nome e unidade, ou mesmo WhatsApp)
  const [parecidos, setParecidos] = useState<ClienteParecido[] | null>(null)
  // U101: ficha salva abre com o resumo; "Editar" abre o formulário de dados
  const [editandoDados, setEditandoDados] = useState(false)
  const [linha, setLinha] = useState<string | null>(busca.get('secao') === 'agenda-fixa' ? 'agenda' : busca.get('pet') ? 'pets' : null)
  const [fixaNova, setFixaNova] = useState(false)
  const trocarLinha = (nome: string) => () => setLinha((l) => (l === nome ? null : nome))
  const posicoes = useCarregar(() => (id ? listarPosicoes(id) : Promise.resolve([])), `${id}-${linha === 'agenda'}`)
  const petsResumo = useCarregar(() => (id ? listarPets(id) : Promise.resolve([])), `${id}-${linha === 'pets'}`)
  const extras = useCarregar(() => (id ? listarEnderecosExtras(id) : Promise.resolve([])), `${id}-${linha === 'enderecos'}`)

  const aplicar = (c: Cliente, lista: Contato[]) => {
    setCliente(c)
    setForma(c.empresa_nome && !c.condominio_id ? 'comercial' : c.condominio_id || c.apto ? 'predio' : 'casa')
    setEmCondominio(!!c.condominio_id)
    const chave = lista.length ? null : novaChave()
    setContatos(chave ? [contatoSugerido(chave, c.nome)] : lista)
    setSugerido(chave)
    setPendencias({ endereco: !!c.completar_endereco, contatos: lista.length === 0 })
  }

  useEffect(() => {
    if (!id) return
    Promise.all([buscarCliente(id), buscarNfCliente(id)]).then(
      ([{ cliente, contatos }, notaFiscal]) => {
        aplicar(cliente, contatos)
        setNf(notaFiscal ? { ...notaFiscal, nf_documento: mascararDocumento(notaFiscal.nf_documento ?? '') } : nfVazia)
        setNfExiste(!!notaFiscal)
        setCarregando(false)
      },
      (e: Error) => {
        setErros([e.message])
        setCarregando(false)
      },
    )
  }, [id])

  const muda = <K extends keyof Cliente>(campo: K) => (v: Cliente[K]) => setCliente((c) => ({ ...c, [campo]: v }))
  const dadosTela = { nome: cliente.nome, tipo, condominio_id: cliente.condominio_id, cep: cliente.cep ?? '', rua: cliente.rua ?? '', empresa_nome: cliente.empresa_nome ?? '' }
  // O Contato 1 sugerido sem WhatsApp ainda não foi preenchido: não vai e não trava o "Salvar" do cliente com pendência
  const naoPreenchido = (c: Contato) =>
    c.chave === sugerido && !c.whatsapp && !c.email?.trim() && (!c.nome.trim() || c.nome.trim() === cliente.nome.trim())
  const contatosValidos = pendencias?.contatos ? contatos.filter((c) => !naoPreenchido(c)) : contatos
  const falta = id ? faltaCompletar(dadosTela, contatosValidos, pendencias) : []
  const condominio = condominios.dados?.find((c) => c.id === cliente.condominio_id)
  // Thábata 19/12: em condomínio, Casa/Prédio vem do tipo do condomínio (antes voltava para Prédio ao salvar)
  useEffect(() => {
    if (emCondominio && forma !== 'comercial' && condominio) setForma(formaDoCondominio(condominio.tipo))
  }, [condominio?.id, condominio?.tipo]) // eslint-disable-line react-hooks/exhaustive-deps
  function mudaForma(nova: Forma) {
    setForma(nova)
    // trocou Casa/Prédio com um condomínio do outro tipo escolhido: limpa para escolher de novo
    if (nova !== 'comercial' && condominio && formaDoCondominio(condominio.tipo) !== nova) muda('condominio_id')(null)
  }
  const [bairroAtual, cidadeAtual] = tipo === 'condominio' ? [condominio?.bairro, condominio?.cidade] : [cliente.bairro, cliente.cidade]
  const avisoBairro = !!enderecos.dados && !!condominios.dados && !!bairrosManuais.dados &&
    bairroNovo(agruparAreas(enderecos.dados, condominios.dados, bairrosManuais.dados), bairroAtual, cidadeAtual, id,
      tipo === 'condominio' ? cliente.condominio_id : null)

  function mudaContato(chave: string, mudanca: Partial<Contato>) {
    setContatos((lista) => ajustarPrincipais(lista.map((c) => (c.chave === chave ? { ...c, ...mudanca } : c))))
  }

  async function enviar(e: FormEvent) {
    e.preventDefault()
    const erroNf = nf.emite_nf ? erroDocumento(nf.nf_documento) : null
    const encontrados = [...validarCliente(dadosTela, contatosValidos, pendencias), ...(erroNf ? [erroNf] : [])]
    setErros(encontrados)
    if (encontrados.length) return
    setSalvando(true)
    try {
      const dados: Cliente =
        tipo === 'condominio'
          ? { ...cliente, cep: null, rua: null, numero: null, bairro: null, cidade: null, empresa_nome: null }
          // prédio baixo sem condomínio (Thábata 16/12): o apto fica com o endereço da rua
          : { ...cliente, condominio_id: null, torre: null, apto: tipo === 'casa' ? cliente.apto?.trim() || null : null,
              empresa_nome: tipo === 'comercial' ? cliente.empresa_nome?.trim() || null : null }
      // Cliente com pendência: contato em branco não vai; CEP vazio vai como nulo (já estava sem CEP)
      const contatosEnviados = pendencias?.contatos ? contatosValidos.filter((c) => !contatoEmBranco(c)) : contatos
      if (!id && parecidos === null) {
        let achados: ClienteParecido[] = []
        try {
          achados = (await clientesParecidos(dados, contatosEnviados.map((c) => c.whatsapp).filter((w): w is string => !!w))) ?? []
        } catch {
          achados = [] // a conferência não pode travar o cadastro
        }
        setParecidos(achados)
        if (achados.length) return
      }
      const novoId = await salvarCliente({ ...dados, nome: dados.nome.trim(), cep: dados.cep || null }, contatosEnviados)
      // Com "não", o CPF/CNPJ e o nome ficam guardados (voltam se marcar "sim" de novo)
      // (um CPF/CNPJ inválido escondido pelo "não" não vai, para não travar o cadastro)
      await salvarNfCliente(novoId, !nf.emite_nf && erroDocumento(nf.nf_documento) ? { ...nf, nf_documento: null } : nf, nfExiste)
      if (nf.emite_nf || nfExiste) setNfExiste(true)
      // aberto pela Agenda: salvou, volta para o dia em que estava (Thábata 16/12)
      if (voltarAgenda) return voltar()
      // U101: cliente novo abre a ficha com a faixa "Cliente salvo"
      navegar(id ? `/admin/clientes/${novoId}` : `/admin/clientes/${novoId}?salvo=1`, { replace: true })
      if (id) {
        setErros([])
        setEditandoDados(false)
        // recarrega: o banco pode ter tirado a marca "completar endereço"
        buscarCliente(id).then(({ cliente, contatos }) => aplicar(cliente, contatos), () => {})
      }
    } catch (x) {
      setErros([(x as Error).message])
    } finally {
      setSalvando(false)
    }
  }

  if (carregando) return <p className="p-6 text-suave">Carregando…</p>

  // cadastro com pendência (veio da migração sem contato ou endereço) já abre o formulário
  const mostrarForm = !id || editandoDados || erros.length > 0 || falta.length > 0 || !!pendencias?.contatos || !!pendencias?.endereco
  const contato1 = contatos.find((c) => c.whatsapp) ?? contatos[0]
  const r = rotulosUnidade(condominio?.tipo)
  const enderecoPrincipal = cliente.condominio_id
    ? [[cliente.torre && `${r.torre} ${cliente.torre}`, cliente.apto && `${r.apto.toLowerCase()} ${cliente.apto}`].filter(Boolean).join(', '), condominio?.nome]
      .filter(Boolean).join(' · ')
    : [[cliente.rua, cliente.numero].filter(Boolean).join(', '), cliente.apto, cliente.bairro].filter(Boolean).join(' · ')
  const ativasFixa = (posicoes.dados ?? []).filter((p) => !p.vigencia_fim || p.vigencia_fim > new Date().toLocaleDateString('sv-SE'))
  const resumoFixa = ativasFixa.length === 0 ? 'sem'
    : `${FREQ[ativasFixa[0].frequencia] ?? ''}, ${DIAS[ativasFixa[0].dia_semana] ?? ''}${ativasFixa.length > 1 ? ` +${ativasFixa.length - 1}` : ''}`
  const petsAtivos = (petsResumo.dados ?? []).filter((p) => p.ativo)
  const contatosSalvos = contatos.filter((c) => !contatoEmBranco(c))
  const editar = () => { setEditandoDados(true); window.scrollTo?.({ top: 0 }) }

  return (
    <main className="p-4 sm:p-6 max-w-3xl w-full mx-auto">
      <div className="flex items-center gap-2 mb-4">
        <Link to={voltarPara} onClick={aoClicarVoltar} aria-label={rotuloVolta ?? 'Voltar para clientes'} className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl border border-borda bg-white text-escuro">
          ‹
        </Link>
        <h1 className="font-titulo font-bold text-3xl uppercase">{id ? cliente.nome || 'Cliente' : 'Novo cliente'}</h1>
        {id && <Agendar clienteId={id} onAgendaFixa={() => { setFixaNova(true); setLinha('agenda') }} />}
      </div>
      {id && <EmAbertoNoTopo clienteId={id} />}
      {id && busca.get('salvo') && (
        <p role="status" className="mb-3 rounded-xl border border-verde bg-verde-fundo p-3">
          <strong>Cliente salvo.</strong> Agora cadastre os pets e use "Agendar" quando quiser.
        </p>
      )}

      {id && !mostrarForm && (
        <section aria-label="Resumo do cliente" className="bg-white rounded-2xl border border-borda p-4 flex items-start justify-between gap-3">
          <div className="flex flex-col gap-1">
            <p className="font-semibold">{cliente.nome}{cliente.tratamento && <span className="font-normal text-suave"> · "{cliente.tratamento}"</span>}</p>
            {enderecoPrincipal && <p>{enderecoPrincipal}</p>}
            {contato1?.whatsapp && <p className="text-suave">{formatarWhatsApp(contato1.whatsapp)}{contato1.nome && ` · ${contato1.nome}`}</p>}
            {!cliente.ativo && <p className="text-sm font-semibold text-erro">Cliente inativo</p>}
          </div>
          <Botao variante="discreto" onClick={editar}>Editar</Botao>
        </section>
      )}

      {mostrarForm && (
      <form onSubmit={enviar} className="flex flex-col gap-4">
        <section className="bg-white rounded-2xl border border-borda p-4 flex flex-col gap-3">
          <h2 className="text-xl font-bold">Cliente</h2>
          <Texto rotulo="Nome" valor={cliente.nome} onChange={(v) => {
            const novo = v ?? ''
            // o nome do cliente vai junto para o Contato 1 enquanto ninguém mudou o nome dele (Thábata 16/12)
            if (!id || sugerido) {
              setContatos((l) => l.map((c, i) => (i === 0 && (!id || c.chave === sugerido) && c.nome === cliente.nome ? { ...c, nome: novo } : c)))
            }
            muda('nome')(novo)
          }} />
          <Texto rotulo="Como chamar (opcional)" valor={cliente.tratamento ?? null} onChange={(v) => muda('tratamento')(v)} />
          <p className="-mt-2 text-sm text-suave">Ex.: Dona Lola, Sr. Rafael. Vai no "Olá, …" da cobrança.</p>
          {id && (
            <label className="flex items-center gap-2 min-h-11">
              <input type="checkbox" className="size-5" checked={cliente.ativo} onChange={(e) => muda('ativo')(e.target.checked)} />
              Cliente ativo
            </label>
          )}
        </section>

        <section className="bg-white rounded-2xl border border-borda p-4 flex flex-col gap-3">
          <h2 className="text-xl font-bold">Contatos</h2>
          <p className="text-sm text-suave">
            <strong>Paga:</strong> recebe a cobrança. <strong>Agenda:</strong> marca e remarca.{' '}
            <strong>Leva e busca:</strong> entrega o pet (a van vê só o nome).
          </p>
          {contatos.map((c, i) => (
            <fieldset key={c.chave} className="rounded-xl border border-borda p-3 flex flex-col gap-3">
              <legend className="px-1 font-semibold">Contato {i + 1}</legend>
              <div className="grid sm:grid-cols-2 gap-3">
                <Texto rotulo="Nome" valor={c.nome} onChange={(v) => mudaContato(c.chave, { nome: v ?? '' })} />
                <CampoWhatsApp key={`${c.chave}-wa`} valor={c.whatsapp} onChange={(w) => mudaContato(c.chave, { whatsapp: w })} />
                <label className="flex flex-col gap-1 font-semibold">
                  E-mail (opcional)
                  <input className="campo" type="email" inputMode="email" autoComplete="off" value={c.email ?? ''}
                    onChange={(e) => mudaContato(c.chave, { email: e.target.value.trim() || null })} />
                </label>
              </div>
              <ListaBusca
                rotulo="Quem é"
                opcoes={QUEM_E.map((q) => ({ valor: q.valor, rotulo: q.rotulo }))}
                valor={c.quem_e}
                onChange={(v) => mudaContato(c.chave, { quem_e: v as QuemE | null })}
                placeholder="Dono(a), familiar, funcionária…"
              />
              <div className="flex flex-col gap-1">
                <span className="font-semibold">Papéis</span>
                {PAPEIS.map((p) => (
                  <div key={p.valor} className="flex flex-wrap items-center gap-x-4">
                    <label className="flex items-center gap-2 min-h-11">
                      <input type="checkbox" className="size-5" checked={c[p.valor]}
                        onChange={(e) => mudaContato(c.chave, { [p.valor]: e.target.checked } as Partial<Contato>)} />
                      {p.rotulo} <span className="text-sm text-suave">({p.ajuda})</span>
                    </label>
                    {c[p.valor] && contatos.filter((o) => o[p.valor]).length > 1 && (
                      <label className="flex items-center gap-2 min-h-11 text-sm">
                        <input type="radio" className="size-5" name={`principal-${p.valor}`}
                          checked={c[`principal_${p.valor}` as `principal_${Papel}`]}
                          onChange={() => setContatos((l) => tornarPrincipal(l, c.chave, p.valor))} />
                        principal
                      </label>
                    )}
                  </div>
                ))}
              </div>
              {contatos.length > 1 && (
                <Botao variante="secundario" className="self-start"
                  onClick={() => setContatos((l) => ajustarPrincipais(l.filter((o) => o.chave !== c.chave)))}>
                  Remover contato
                </Botao>
              )}
            </fieldset>
          ))}
          <Botao variante="secundario" className="self-start" onClick={() => setContatos((l) => [...l, contatoVazio(novaChave())])}>
            + Adicionar contato
          </Botao>
        </section>

        <section className="bg-white rounded-2xl border border-borda p-4 flex flex-col gap-3">
          <h2 className="text-xl font-bold">Endereço</h2>
          <Escolha rotulo="Casa, prédio ou comercial?" valor={forma} onChange={mudaForma}
            opcoes={[{ valor: 'casa', rotulo: 'Casa' }, { valor: 'predio', rotulo: 'Prédio' }, { valor: 'comercial', rotulo: 'Comercial' }]} />
          {forma !== 'comercial' && (
            <Escolha rotulo="É em condomínio?" valor={emCondominio ? 'sim' : 'nao'} onChange={(v) => setEmCondominio(v === 'sim')}
              opcoes={[{ valor: 'sim', rotulo: 'Sim' }, { valor: 'nao', rotulo: 'Não' }]} />
          )}
          {tipo === 'comercial' && (
            <Texto rotulo="Nome da empresa" valor={cliente.empresa_nome ?? null} onChange={muda('empresa_nome')} />
          )}

          {tipo === 'condominio' ? (
            <>
              <ListaBusca
                rotulo="Condomínio"
                opcoes={condominiosDaForma(condominios.dados ?? [], forma, cliente.condominio_id)
                  .map((c) => ({ valor: c.id, rotulo: c.nome, detalhe: c.bairro ?? undefined }))}
                valor={cliente.condominio_id}
                onChange={muda('condominio_id')}
                onCriar={(nome) => setNovoCondominio(nome)}
                placeholder="Digite o nome ou o bairro"
              />
              {novoCondominio !== null && (
                <div className="rounded-2xl border-2 border-amarelo p-4">
                  <h3 className="text-lg font-bold mb-2">Novo condomínio</h3>
                  <CondominioForm
                    inicial={{ nome: novoCondominio, tipo: forma === 'casa' ? 'casas' : 'predios' }}
                    complexos={[...new Set((condominios.dados ?? []).map((c) => c.complexo).filter((x): x is string => !!x))]}
                    onSalvo={(novo) => {
                      setNovoCondominio(null)
                      muda('condominio_id')(novo)
                      condominios.recarregar()
                    }}
                    onCancelar={() => setNovoCondominio(null)}
                  />
                </div>
              )}
              {condominio && (
                <p className="text-suave">
                  {[condominio.rua && `${condominio.rua}${condominio.numero ? `, ${condominio.numero}` : ''}`, condominio.bairro, condominio.cidade]
                    .filter(Boolean).join(' · ')}
                </p>
              )}
              <div className="grid grid-cols-2 gap-3">
                <Texto rotulo={rotulosUnidade(condominio?.tipo).torre} valor={cliente.torre} onChange={muda('torre')} />
                <Texto rotulo={rotulosUnidade(condominio?.tipo).apto} valor={cliente.apto} onChange={muda('apto')} />
              </div>
            </>
          ) : (
            <>
              <CampoCep
                valor={cliente.cep ?? ''}
                onChange={(cep) => muda('cep')(cep || null)}
                onEndereco={(e) => setCliente((c) => ({ ...c, rua: e.rua, bairro: e.bairro, cidade: e.cidade }))}
              />
              <div className="grid grid-cols-[1fr_7rem] gap-3">
                <Texto rotulo="Rua" valor={cliente.rua} onChange={muda('rua')} />
                <Texto rotulo="Número" valor={cliente.numero} onChange={muda('numero')} inputMode="numeric" />
              </div>
              {tipo === 'casa' && (
                forma === 'predio'
                  ? <Texto rotulo="Apto e bloco" valor={cliente.apto} onChange={muda('apto')} placeholder="apto 42, bloco B" />
                  : <Texto rotulo="Complemento (opcional)" valor={cliente.apto} onChange={muda('apto')} placeholder="fundos, casa 2…" />
              )}
              <div className="grid grid-cols-2 gap-3">
                <Texto rotulo="Bairro" valor={cliente.bairro} onChange={muda('bairro')} />
                <CampoCidade valor={cliente.cidade} onChange={(c) => setCliente((x) => ({ ...x, cidade: c }))} />
              </div>
            </>
          )}
          {avisoBairro && (
            <p role="status" aria-label="Bairro novo" className="rounded-lg bg-aviso p-3 text-sm">
              <strong>Bairro novo:</strong> ainda não há cliente em {bairroAtual}{cidadeAtual ? ` (${cidadeAtual})` : ''}. Confira se a van atende. É só um aviso: dá para salvar.
            </p>
          )}
          <Texto rotulo="Restrição de horário" valor={cliente.restricao_horario} onChange={muda('restricao_horario')}
            placeholder="a partir das 13h, pronto até 11h…" />
          <label className="flex flex-col gap-1 font-semibold">
            Recado para a equipe
            <textarea className="campo py-2" rows={2} value={cliente.recado_equipe ?? ''}
              placeholder="portaria, interfone, vaga…"
              onChange={(e) => muda('recado_equipe')(e.target.value || null)} />
          </label>
        </section>

        <section className="bg-white rounded-2xl border border-borda p-4 flex flex-col gap-3" aria-labelledby="titulo-nf">
          <h2 id="titulo-nf" className="text-xl font-bold">Nota fiscal</h2>
          <ListaBusca
            rotulo="Emitir NF"
            opcoes={[{ valor: 'nao', rotulo: 'Não' }, { valor: 'sim', rotulo: 'Sim' }]}
            valor={nf.emite_nf ? 'sim' : 'nao'}
            onChange={(v) => {
              if (!v) return
              const emite = v === 'sim'
              // o nome da nota vem do nome do cliente (PJ troca pela razão social)
              setNf((x) => ({ ...x, emite_nf: emite, nf_nome: emite && !x.nf_nome ? cliente.nome.trim() || null : x.nf_nome }))
            }}
            obrigatorio
          />
          {nf.emite_nf && (
            <>
              <div className="grid sm:grid-cols-2 gap-3">
                <label className="flex flex-col gap-1 font-semibold">
                  <span>CPF ou CNPJ <span className="font-normal text-sm text-suave">(opcional)</span></span>
                  <input className="campo" inputMode="numeric" value={nf.nf_documento ?? ''}
                    placeholder="000.000.000-00"
                    onChange={(e) => setNf((x) => ({ ...x, nf_documento: mascararDocumento(e.target.value) || null }))} />
                </label>
                <Texto rotulo="Nome para a nota" valor={nf.nf_nome}
                  onChange={(v) => setNf((x) => ({ ...x, nf_nome: v }))}
                  placeholder={tipoDocumento(nf.nf_documento) === 'PJ' ? 'Razão social' : 'Nome do cliente'} />
              </div>
              {!nf.nf_documento && (
                <p className="text-sm text-suave">Sem CPF/CNPJ, a nota sai com o aviso “sem CPF”.</p>
              )}
              <p className="text-sm text-suave">A van não vê estes dados.</p>
            </>
          )}
        </section>

        {falta.length > 0 && (
          <div role="status" className="rounded-xl bg-aviso border border-amarelo p-3">
            <p className="font-semibold">Falta completar: {falta.join('; ')}.</p>
            <p className="text-sm text-suave">Dá para salvar assim e completar depois.</p>
          </div>
        )}
        {erros.length > 0 && (
          <div role="alert" className="rounded-xl bg-aviso p-3">
            <p className="font-semibold">Falta acertar:</p>
            <ul className="list-disc pl-5">
              {erros.map((e) => <li key={e}>{e}</li>)}
            </ul>
          </div>
        )}
        {parecidos && parecidos.length > 0 && (
          <div role="alert" className="rounded-xl bg-aviso border border-amarelo p-3 flex flex-col gap-2">
            <p className="font-semibold">Este cliente já parece cadastrado:</p>
            <ul className="flex flex-col gap-1">
              {parecidos.map((p) => (
                <li key={p.id}>
                  <Link to={`/admin/clientes/${p.id}`}>{p.nome}</Link> <span className="text-sm text-suave">({p.motivo})</span>
                </li>
              ))}
            </ul>
            <p className="text-sm">Se for a mesma pessoa, abra o cadastro dela. Se for outra, toque em "Salvar cliente" de novo.</p>
          </div>
        )}
        <div className="flex justify-end gap-2 sticky bottom-[calc(3.5rem+env(safe-area-inset-bottom))] lg:bottom-0 bg-fundo py-3">
          {id
            ? <Botao variante="secundario" onClick={() => { setEditandoDados(false); setErros([]) }}>Cancelar</Botao>
            : <Link to={voltarPara} onClick={aoClicarVoltar} className="botao-secundario inline-flex items-center no-underline">{rotuloVolta ?? 'Cancelar'}</Link>}
          <Botao type="submit" disabled={salvando}>{salvando ? 'Salvando…' : 'Salvar cliente'}</Botao>
        </div>
      </form>
      )}

      {id ? (
        <>
          <Grupo>
            <Linha titulo="Pets" resumo={petsAtivos.length ? petsAtivos.map((p) => p.nome).join(', ') : 'nenhum ainda'} aberto={linha === 'pets'} onTrocar={trocarLinha('pets')}>
              <SecaoPets clienteId={id} abrirPet={busca.get('pet')} onPetSalvo={voltarAgenda && busca.get('pet') ? voltar : undefined} />
            </Linha>
            <Linha titulo="Agenda fixa" resumo={posicoes.dados ? resumoFixa : undefined} aberto={linha === 'agenda'} onTrocar={trocarLinha('agenda')}>
              <AgendaFixa key={String(fixaNova)} clienteId={id} destacar={busca.get('secao') === 'agenda-fixa'} novo={fixaNova} />
            </Linha>
            <Linha titulo="Contatos" resumo={contatosSalvos.length || undefined} aberto={linha === 'contatos'} onTrocar={trocarLinha('contatos')}>
              <ul className="px-2 flex flex-col gap-1">
                {contatosSalvos.map((c) => (
                  <li key={c.chave}>
                    <span className="font-semibold">{c.nome}</span>
                    {c.whatsapp && <span> · {formatarWhatsApp(c.whatsapp)}</span>}
                    <span className="text-sm text-suave"> · {PAPEIS.filter((p) => c[p.valor]).map((p) => p.rotulo).join(', ') || 'sem papel'}</span>
                  </li>
                ))}
              </ul>
              <Botao variante="secundario" className="mt-2 ml-2" onClick={editar}>Editar contatos</Botao>
            </Linha>
            <Linha titulo="Endereços" resumo={extras.dados ? (extras.dados.length ? `principal + ${extras.dados.length}` : 'principal') : undefined}
              aberto={linha === 'enderecos'} onTrocar={trocarLinha('enderecos')}>
              <p className="px-2"><span className="font-semibold">Principal:</span> {enderecoPrincipal || 'sem endereço'}</p>
              <Botao variante="secundario" className="mt-2 ml-2" onClick={editar}>Editar endereço principal</Botao>
              <EnderecosCliente clienteId={id} />
            </Linha>
            <Linha titulo="Preços" aberto={linha === 'precos'} onTrocar={trocarLinha('precos')}>
              <PrecosCliente clienteId={id} />
            </Linha>
          </Grupo>
          <Grupo titulo="Histórico">
            <Linha titulo="Atendimentos" aberto={linha === 'atendimentos'} onTrocar={trocarLinha('atendimentos')}>
              <AtendimentosCliente clienteId={id} />
            </Linha>
            <Linha titulo="Viagens" aberto={linha === 'viagens'} onTrocar={trocarLinha('viagens')}>
              <ViagensCliente clienteId={id} />
            </Linha>
            <Linha titulo="Observações da equipe" aberto={linha === 'observacoes'} onTrocar={trocarLinha('observacoes')}>
              <ObservacoesEquipe clienteId={id} />
            </Linha>
          </Grupo>
          <Grupo titulo="Mais">
            <Linha titulo="Nota fiscal" resumo={nf.emite_nf ? 'emite' : 'não emite'} aberto={linha === 'nf'} onTrocar={trocarLinha('nf')}>
              <p className="px-2">
                {nf.emite_nf ? `Emite NF${nf.nf_nome ? ` para ${nf.nf_nome}` : ''}${nf.nf_documento ? ` (${nf.nf_documento})` : ' (sem CPF/CNPJ)'}.` : 'Não emite NF.'}
              </p>
              <Botao variante="secundario" className="mt-2 ml-2" onClick={editar}>Editar nota fiscal</Botao>
            </Linha>
            <Linha titulo="Saldo de antes do sistema" aberto={linha === 'saldo'} onTrocar={trocarLinha('saldo')}>
              <SaldoAnterior clienteId={id} />
            </Linha>
            <Linha titulo="Histórico de alterações" aberto={linha === 'historico'} onTrocar={trocarLinha('historico')}>
              <HistoricoCliente clienteId={id} />
            </Linha>
            <Linha titulo="Cadastro repetido?" aberto={linha === 'repetido'} onTrocar={trocarLinha('repetido')}>
              <JuntarRepetido clienteId={id} nome={cliente.nome} />
            </Linha>
          </Grupo>
        </>
      ) : (
        <p className="mt-4 text-suave">Salve o cliente para cadastrar os pets.</p>
      )}
    </main>
  )
}
