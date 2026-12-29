import { BotaoIcone, Icone } from '../componentes/IconesEmail'
import { dataCurta, diaDaSemana } from '../lib/lembretes'
import { COR_TIPO } from '../lib/coresCard'
import { CoresDosCartoes, DiaOuSemana } from '../componentes/CabecalhoAgenda'
import { dadosReaisDesde } from '../dados/agendaFixa'
import {
  DndContext, DragOverlay, KeyboardSensor, PointerSensor, TouchSensor, closestCorners, pointerWithin, useDroppable, useSensor, useSensors,
  type Announcements, type CollisionDetection, type DragEndEvent,
} from '@dnd-kit/core'
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import AtendimentoAvulso from '../componentes/AtendimentoAvulso'
import { cabeMaisUm, cargaItens, chaveDupla, formatarCarga, rotuloCarga, temMeioExpediente } from '../lib/capacidade'
import { useAtualizar } from '../lib/useAtualizar'
import { carregarTemposReais } from '../dados/capacidade'
import { ordemSugerida, sugerirTrocas } from '../lib/ordemDia'
import BotaoFlutuante from '../componentes/BotaoFlutuante'
import Botao from '../componentes/Botao'
import CampoDinheiro from '../componentes/CampoDinheiro'
import MetaDaVan, { useMetaDoDia, type MetaDoDia } from '../componentes/MetaDaVan'
import CancelarQuinzenal from '../componentes/CancelarQuinzenal'
import EditarDia from '../componentes/EditarDia'
import ListaBusca from '../componentes/ListaBusca'
import ObservacaoCliente from '../componentes/ObservacaoCliente'
import ObservacoesAtendimento from '../componentes/ObservacoesAtendimento'
import ValoresAtendimento, { EtiquetasValor } from '../componentes/ValoresAtendimento'
import {
  assinarDia, carregarDia, conferirAtendimento, finalizarPeloCarlos, gerarAvisosPareceErro, itemDoAtendimento, listarPetsCliente, listarServicosAtivos, precoDoDia,
  atualizarContasAPagar, gerarAvisosVans, listarAvisos, marcarAvisoVisto, marcarNaoAtendido, moverAtendimento, mudarSituacao,
  projetarAgenda, puxarEscala, salvarEscala, buscarAgendados, type AgendadoAchado, type AvisoBanco, type Dia,
} from '../dados/planejamento'
import { buscaConfere, diaCurto, preferirSobPonteiro, trechoBusca } from '../lib/agendaTela'
import { excluirRegistro, removerFotos } from '../dados/faseTestes'
import { contarFotos } from '../lib/fotosFaseTestes'
import { guardarPrecoPet } from '../dados/precos'
import { ajustarValor, carregarValores } from '../dados/valores'
import type { ValorItem } from '../lib/valores'
import {
  ROTULO_ANDAMENTO, agruparPorVan, andamento, avisosDoDia, descreverCliente, diaSemTrabalho, formatarJanela, gruposItens, motivoAlerta,
  horaCurta, moverLocal, numerarParadas, papelDaFuncao, posicaoNoBanco, somarDias, tituloDia, totalPets,
  ROTULO_TIPO_CARD, mudouDeDia, tipoDoCard, type AtendimentoDia, type Papel, type Van,
} from '../lib/planejamento'
import { hojeISO, rotuloFuncao } from '../lib/prestadores'
import { assuntoAviso, rotuloVisto, textoDaVan, textoSino } from '../lib/sino'
import { opcaoDoAviso } from '../lib/avisosVan'
import { marcarSuporteVisto, useSuporteAberto } from '../lib/suporte'
import RespostaSuporte from '../componentes/RespostaSuporte'
import { oResponsavel } from '../lib/empresa'

/** Serviço a mais lançado pelo Carlos no "Finalizar" (Thábata 16/12): valor da tabela, que ele pode mudar. */
type ServicoAMais = { pet: { id: string; nome: string }; servico: { id: string; nome: string }; valor: number | null; tabela: number | null }

type Acoes = {
  mover: (a: AtendimentoDia, vanId: string, posicaoNaTela: number) => void
  /** finalizado para outra van, com motivo (R68) */
  trocarVanFinalizado: (a: AtendimentoDia, vanId: string, motivo: string) => Promise<string | null>
  /** avulso/encaixe lançado por engano (ex.: repetido): exclui de vez, na fase de testes (Thábata 16/12) */
  excluirAvulso: (a: AtendimentoDia) => void
  quinzenaMudou: (a: AtendimentoDia, data: string) => void
  cancelar: (a: AtendimentoDia) => void
  reativar: (a: AtendimentoDia) => void
  editar: (a: AtendimentoDia) => void
  /**
   * `valores`: valor digitado ao finalizar, por item (só os que mudaram do previsto; U70). `guardar`: vira o preço
   * daquele pet para aquele serviço nas próximas vezes (U71).
   */
  finalizar: (a: AtendimentoDia, itensFeitos: string[],
              valores: { item: string; valor: number; guardar: boolean; pet: string; servico: string }[],
              aMais: ServicoAMais[]) => Promise<void>
  naoAtendido: (a: AtendimentoDia, motivo: string) => void
  conferido: (a: AtendimentoDia) => void
  /** valores mudaram (ajuste ou correção): recarrega */
  valoresMudaram: () => void
  /** primeiro dia que "Editar este dia" aceita: hoje, ou o início dos dados reais (Thábata 16/12, item 2) */
  editarDesde: string
}

const ETIQUETA = 'text-xs font-semibold px-2 py-0.5 rounded-full'
const COR_ANDAMENTO: Record<string, string> = {
  a_caminho: 'bg-azul-fundo text-azul',
  no_local: 'bg-laranja-fundo text-laranja',
  iniciado: 'bg-laranja-fundo text-laranja',
  finalizado: 'bg-verde-fundo text-verde',
  entregue: 'bg-verde-fundo text-verde',
  cancelado: 'bg-neutro-fundo text-suave',
}

// ---------------------------------------------------------------- card

function Card({ a, posicao, mesmaParada, alerta, vans, acoes, valores, achado = null }: {
  a: AtendimentoDia
  /** busca rápida (Thábata 17/12): true = achado (destaca), false = não é este (apaga), null = sem busca */
  achado?: boolean | null
  /** previsto ou gravado de cada serviço (só o Carlos lê) */
  valores: ValorItem[] | undefined
  posicao: number
  mesmaParada: boolean
  /** motivo do alerta (nulo = sem alerta) */
  alerta: string | null
  vans: Van[]
  acoes: Acoes
}) {
  const cancelado = a.situacao === 'cancelado'
  // Thábata 19/12 (item 9): pedido de suporte da van ainda sem "Visto" pisca (e o som repete, no layout)
  const suporteAberto = useSuporteAberto().filter((n) => n.atendimentoId === a.id)
  const piscar = suporteAberto.length > 0
  const zonaAzul = suporteAberto.some((n) => n.tipo === 'zona_azul')
  const desligarZona = suporteAberto.some((n) => n.tipo === 'zona_azul_desligar')
  const pediuCliente = suporteAberto.some((n) => opcaoDoAviso(n.tipo)?.tipo === 'chamar_cliente')
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: a.id,
    disabled: cancelado,
  })
  const [opcoes, setOpcoes] = useState(false)
  const [finalizando, setFinalizando] = useState(false)
  // Tata 19/12 ("demora muito"): enquanto grava, o card mostra "Finalizando…" em vez de parecer que nada aconteceu
  const [gravando, setGravando] = useState(false)
  const [feitos, setFeitos] = useState<Set<string>>(() => new Set())
  // U70 (Thábata 15/12): o Carlos já acerta o valor de cada serviço ao finalizar (vem o previsto)
  const [precos, setPrecos] = useState<Record<string, number | null>>({})
  const mudou = (id: string) => precos[id] != null && !Number.isNaN(precos[id]) && precos[id] !== previsto(id)
  const previsto = (id: string) => valores?.find((v) => v.atendimento_item_id === id)?.valor ?? null
  // serviço a mais no Finalizar (Thábata 16/12): pet do cliente + serviço, com o valor da tabela
  const [aMais, setAMais] = useState<ServicoAMais[]>([])
  const [adicionando, setAdicionando] = useState(false)
  const [petsCliente, setPetsCliente] = useState<{ id: string; nome: string }[] | null>(null)
  const [servicos, setServicos] = useState<{ id: string; nome: string }[] | null>(null)
  const [novoPet, setNovoPet] = useState<string | null>(null)
  const [erroAMais, setErroAMais] = useState<string | null>(null)
  async function abrirAdicionar() {
    setErroAMais(null)
    setAdicionando(true)
    try {
      const [p, sv] = await Promise.all([petsCliente ?? listarPetsCliente(a.cliente.id), servicos ?? listarServicosAtivos()])
      setPetsCliente(p)
      setServicos(sv)
      if (p.length === 1) setNovoPet(p[0].id)
    } catch (x) {
      setErroAMais((x as Error).message)
    }
  }
  async function adicionar(servicoId: string | null) {
    const pet = petsCliente?.find((p) => p.id === novoPet)
    const servico = servicos?.find((sv) => sv.id === servicoId)
    if (!pet || !servico) return
    setErroAMais(null)
    // já está no atendimento: só marca como feito
    const ja = a.itens.find((i) => i.pet.id === pet.id && i.servico.id === servico.id)
    if (ja) {
      setFeitos((f) => new Set(f).add(ja.id))
    } else if (!aMais.some((x) => x.pet.id === pet.id && x.servico.id === servico.id)) {
      let tabela: number | null = null
      try {
        tabela = await precoDoDia(pet.id, servico.id, a.data)
      } catch {
        tabela = null   // sem preço: o Carlos digita
      }
      setAMais((l) => [...l, { pet, servico, valor: tabela, tabela }])
    }
    setAdicionando(false)
    setNovoPet(null)
  }
  const [motivo, setMotivo] = useState<string | null>(null)
  const [perguntaCancelar, setPerguntaCancelar] = useState(false)
  // com uma pergunta aberta no card, os outros botões somem: uma coisa por vez, um botão amarelo só (Tata 23/12)
  const [mexendoValor, setMexendoValor] = useState(false)
  const perguntando = mexendoValor || perguntaCancelar || finalizando || gravando || motivo !== null
  const podeEditar = a.situacao === 'agendado' && a.data >= acoes.editarDesde
  const [vanNova, setVanNova] = useState<string | null>(null)
  const [motivoVan, setMotivoVan] = useState('')
  const [erroVan, setErroVan] = useState<string | null>(null)
  const nome = descreverCliente(a.cliente)
  const janela = formatarJanela(a.janela_inicio, a.janela_fim)
  const and = andamento(a)
  const frequencia = a.frequencia ?? (a.origem === 'encaixe' ? 'encaixe' : 'avulso')
  const tipo = tipoDoCard(a)
  function excluir() {
    if (!window.confirm(`Excluir de vez este ${frequencia} de ${nome}? Some da agenda, da fatura e das comissões.`)) return
    setPerguntaCancelar(false)
    setOpcoes(false)
    acoes.excluirAvulso(a)
  }
  // agenda fixa mudada de dia: laranja como o adiantado (Tata 20/12), etiqueta da frequência continua
  const corFundo = mudouDeDia(a) ? COR_TIPO.adiantado : COR_TIPO[tipo]
  const fundo = alerta || piscar
    ? `bg-erro-fundo border-erro border-2 ${piscar ? 'motion-safe:animate-pulse' : ''}`
    : cancelado
      ? 'bg-fundo border-borda opacity-70'
      : and.etapa === 'finalizado' || and.etapa === 'entregue'
        ? corFundo.finalizado
        : corFundo.fundo

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      aria-label={nome}
      data-id={a.id}
      data-achado={achado ?? undefined}
      className={`rounded-xl border p-2 flex gap-1 ${fundo} ${isDragging ? 'opacity-40' : ''} ${mesmaParada ? 'ml-3' : ''} ${
        achado === true ? 'ring-4 ring-amarelo' : achado === false ? 'opacity-30' : ''}`}
    >
      {cancelado ? (
        <span className="min-w-11" aria-hidden="true" />
      ) : (
        <button
          ref={setActivatorNodeRef}
          type="button"
          className="min-w-11 min-h-11 flex items-start justify-center pt-2 text-suave touch-none cursor-grab"
          aria-label={`Arrastar ${nome}`}
          {...attributes}
          {...listeners}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <circle cx="9" cy="6" r="1.5" /><circle cx="15" cy="6" r="1.5" /><circle cx="9" cy="12" r="1.5" />
            <circle cx="15" cy="12" r="1.5" /><circle cx="9" cy="18" r="1.5" /><circle cx="15" cy="18" r="1.5" />
          </svg>
        </button>
      )}
      <div className="min-w-0 flex-1 flex flex-col gap-1">
        {/* Tata 20/12: "Mais" no canto de cima do card, estreito, ao lado do nome */}
        <div className="flex items-start justify-between gap-2">
        <p className={`font-semibold ${cancelado ? 'line-through' : ''}`}>
          {!cancelado && <span className="font-titulo font-bold mr-1">{posicao}.</span>}
          {/* U72 (Thábata 15/12): o nome abre o cadastro do cliente; "Voltar para a Agenda" volta para este dia.
              Tata 23/12: sem a linha amarela, que brigava com a cor do card */}
          <Link to={`/admin/clientes/${a.cliente.id}?voltar=${encodeURIComponent(`/admin?dia=${a.data}`)}`}
            className="text-escuro! no-underline underline-offset-4 hover:underline" title="Abrir o cadastro do cliente">
            {nome}
          </Link>
        </p>
          <Botao variante="discreto" className="shrink-0 text-sm px-2 min-w-0" aria-expanded={opcoes} onClick={() => setOpcoes(!opcoes)}>
            {opcoes ? 'Fechar' : <>Mais<span aria-hidden="true"> ▾</span></>}
          </Botao>
        </div>
        {cancelado && a.motivo_cancelamento && <p className="text-sm font-semibold">{a.motivo_cancelamento}</p>}
        {a.itens.length > 0 && (
          <p className={`text-sm text-suave ${cancelado ? 'line-through' : ''}`}>
            {/* Thábata 16/12: o nome do pet abre o cadastro dele (ajustar "Pet 1", raça); ao salvar, volta para este dia */}
            {gruposItens(a.itens).map((g, i) => (
              <span key={g.petId}>
                {i > 0 && ' · '}
                <Link to={`/admin/clientes/${a.cliente.id}?voltar=${encodeURIComponent(`/admin?dia=${a.data}`)}&pet=${g.petId}`}
                  className="underline decoration-borda underline-offset-2 hover:decoration-escuro text-suave" title="Editar o pet">
                  {g.rotulo}
                </Link>: {g.servicos}
              </span>
            ))}
          </p>
        )}
        <div className="flex flex-wrap gap-1">
          {mesmaParada && <span className={`${ETIQUETA} bg-escuro text-amarelo`}>mesma parada</span>}
          {a.local && <span className={`${ETIQUETA} bg-aviso text-escuro`}>📍 {a.local}</span>}
          {janela && <span className={`${ETIQUETA} bg-white border border-borda`}>{janela}</span>}
          {a.cliente.restricao_horario && <span className={`${ETIQUETA} bg-erro-fundo text-erro`}>{a.cliente.restricao_horario}</span>}
          <span className={`${ETIQUETA} ${COR_TIPO[tipo].etiqueta}`}>{ROTULO_TIPO_CARD[tipo]}</span>
          {and.etapa !== 'agendado' && (
            <span className={`${ETIQUETA} ${COR_ANDAMENTO[and.etapa]}`}>
              {ROTULO_ANDAMENTO[and.etapa]}{and.hora ? ` ${horaCurta(and.hora)}` : ''}
            </span>
          )}
          {mudouDeDia(a) && a.data_projetada
            ? <span className={`${ETIQUETA} bg-white text-laranja-texto`}>veio de {diaDaSemana(a.data_projetada).replace('-feira', '')} {dataCurta(a.data_projetada)}</span>
            : a.alterado_manualmente && <span className={`${ETIQUETA} bg-aviso text-amarelo-escuro`}>alterado</span>}
          {a.conflito_conferir && <span className={`${ETIQUETA} bg-erro-fundo text-erro`}>conferir</span>}
          {!cancelado && <EtiquetasValor valores={valores} />}
        </div>
        {alerta && (
          <p role="alert" className="text-sm font-bold text-erro">
            Alerta{a.alerta_em && alerta === (a.alerta_motivo ?? `a equipe pediu para avisar ${oResponsavel()}`) ? ` ${horaCurta(a.alerta_em)}` : ''}: {alerta}
          </p>
        )}
        {a.observacao_dia && <p className="text-sm"><strong>Só neste dia:</strong> {a.observacao_dia}</p>}
        <ObservacoesAtendimento a={a} />
        {piscar && (
          <Botao variante="secundario" className="self-start text-sm" onClick={() => marcarSuporteVisto(a.id)}>Visto</Botao>
        )}
        {/* U119: respostas de um toque; a van vê no card dela e o pedido fecha nos dois lados */}
        {!cancelado && (alerta || pediuCliente) && <RespostaSuporte atendimentoId={a.id} tipo="chamar_cliente" />}
        {!cancelado && zonaAzul && <RespostaSuporte atendimentoId={a.id} tipo="zona_azul" />}
        {desligarZona && (
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm font-bold text-erro">Desative a zona azul</p>
            <RespostaSuporte atendimentoId={a.id} tipo="zona_azul_desligar" />
          </div>
        )}
        {!cancelado && a.resposta_suporte && a.resposta_suporte_em && (
          <p className="text-sm font-semibold text-verde">Você respondeu às {horaCurta(a.resposta_suporte_em)}: {a.resposta_suporte}</p>
        )}
        {a.conflito_conferir && (
          <Botao variante="secundario" className="self-start text-sm" onClick={() => acoes.conferido(a)}>Conferido</Botao>
        )}
        {/* Thábata 17 e 19/12: sem setas nem Subir/Descer; a ordem e a van mudam só arrastando (no teclado: espaço + setas) */}
        {opcoes && (
          <div className="flex flex-col gap-2 border-t border-borda pt-2">
            {/* no Finalizar os valores já estão no quadro: não repete aqui */}
            {!finalizando && <ValoresAtendimento a={a} valores={valores} onMudou={acoes.valoresMudaram} onAberto={setMexendoValor} />}
            {/* Tata 23/12: um caminho só. Agendado troca de van arrastando ou no Reagendar ou editar; aqui, só quem não abre a edição */}
            {!cancelado && a.situacao !== 'finalizado' && !podeEditar && !perguntando && (
              <ListaBusca
                rotulo="Mover para"
                opcoes={vans.filter((v) => v.id !== a.van_id).map((v) => ({ valor: v.id, rotulo: v.nome, detalhe: 'no fim da lista' }))}
                valor={null}
                onChange={(v) => v && acoes.mover(a, v, Number.MAX_SAFE_INTEGER)}
              />
            )}
            {a.situacao === 'finalizado' && !perguntando && (
              <div role="group" aria-label={`Trocar ${nome} de van`} className="flex flex-col gap-2">
                <ListaBusca
                  rotulo="Trocar de van"
                  opcoes={vans.filter((v) => v.id !== a.van_id).map((v) => ({ valor: v.id, rotulo: v.nome, detalhe: 'comissões refeitas pela escala dela' }))}
                  valor={vanNova}
                  onChange={(v) => setVanNova(v)}
                />
                {vanNova && (
                  <>
                    <label className="flex flex-col gap-1 text-sm">
                      Motivo da troca (opcional)
                      <input className="campo" maxLength={200} value={motivoVan} onChange={(e) => setMotivoVan(e.target.value)} />
                    </label>
                    <Botao onClick={async () => {
                      setErroVan(null)
                      // motivo opcional para o Carlos (Thábata 16/12); o banco guarda um texto padrão
                      const falha = await acoes.trocarVanFinalizado(a, vanNova, motivoVan.trim() || 'Trocado na Agenda')
                      // o erro aparece aqui, junto do botão (no alto da tela ninguém via)
                      if (falha) { setErroVan(falha); return }
                      setVanNova(null)
                      setMotivoVan('')
                      setOpcoes(false)
                    }}>Trocar de van</Botao>
                  </>
                )}
                {erroVan && <p role="alert" className="text-sm font-bold text-erro">Não trocou de van: {erroVan}</p>}
              </div>
            )}
            {cancelado ? (
              <Botao variante="secundario" onClick={() => acoes.reativar(a)}>Reativar</Botao>
            ) : a.situacao === 'agendado' ? (
              <>
                {podeEditar && !perguntando && (
                  <Botao variante="secundario" onClick={() => { setOpcoes(false); acoes.editar(a) }}>Reagendar ou editar</Botao>
                )}
                {/* Tata 23/12: só confirma; mudar o dia é no Reagendar ou editar (antes perguntava, 16/12) */}
                {perguntaCancelar && a.frequencia === 'quinzenal' ? (
                  <CancelarQuinzenal a={a} onVoltar={() => setPerguntaCancelar(false)}
                    onSoEste={() => { setPerguntaCancelar(false); acoes.cancelar(a) }}
                    onMudou={(data) => { setPerguntaCancelar(false); acoes.quinzenaMudou(a, data) }} />
                ) : perguntaCancelar ? (
                  <div role="group" aria-label={`Cancelar ${nome}`} className="flex flex-col gap-2 rounded-xl border border-borda bg-white p-3">
                    <p className="font-semibold">Cancelar este atendimento?</p>
                    {a.frequencia && <p className="text-sm text-suave">Só este dia. A agenda fixa continua igual.</p>}
                    <div className="flex flex-wrap items-center gap-2">
                      <Botao onClick={() => { setPerguntaCancelar(false); acoes.cancelar(a) }}>Sim, cancelar</Botao>
                      <Botao variante="voltar" onClick={() => setPerguntaCancelar(false)}>Voltar</Botao>
                    </div>
                    {!a.frequencia && (
                      <Botao variante="discreto" className="self-start" onClick={excluir}>Foi lançado por engano: excluir</Botao>
                    )}
                  </div>
                ) : null}
              </>
            ) : a.situacao === 'em_andamento' ? (
              motivo === null ? (
                finalizando || gravando || mexendoValor ? null : <Botao variante="secundario" onClick={() => setMotivo('Cliente não trouxe o pet')}>Não atendido</Botao>
              ) : (
                <div className="flex flex-col gap-2 rounded-xl border border-borda bg-white p-3">
                  <label className="flex flex-col gap-1 text-sm">
                    <span className="font-semibold">Motivo (opcional)</span>
                    <input className="campo" value={motivo} onChange={(e) => setMotivo(e.target.value)} />
                  </label>
                  <div className="flex gap-1">
                    <Botao onClick={() => { acoes.naoAtendido(a, motivo.trim() || 'Não atendido'); setMotivo(null); setOpcoes(false) }}>
                      Confirmar não atendido
                    </Botao>
                    <Botao variante="voltar" onClick={() => setMotivo(null)}>Voltar</Botao>
                  </div>
                </div>
              )
            ) : null}
            {!cancelado && a.situacao !== 'finalizado' && a.data <= hojeISO() && !perguntaCancelar && !mexendoValor && motivo === null && (
              finalizando ? (
                <fieldset className="flex min-w-0 flex-col gap-2 rounded-xl border border-borda bg-white p-3">
                  <legend className="float-left text-sm font-semibold">Finalizar: o que foi feito?</legend>
                  {a.itens.map((i) => (
                    <div key={i.id} className="flex items-center gap-2">
                      <label className="min-h-11 flex flex-1 items-center gap-2 text-sm">
                        <input type="checkbox" className="size-5 shrink-0" checked={feitos.has(i.id)}
                          onChange={() => setFeitos((f) => { const n = new Set(f); if (n.has(i.id)) n.delete(i.id); else n.add(i.id); return n })} />
                        {i.pet.nome} · {i.servico.nome}
                      </label>
                      {feitos.has(i.id) && (
                        <div className="w-28">
                          <CampoDinheiro semRotulo rotulo={`Valor ${i.pet.nome} · ${i.servico.nome}`} valor={precos[i.id] ?? null}
                            onChange={(v) => setPrecos((p) => ({ ...p, [i.id]: v }))} />
                        </div>
                      )}
                    </div>
                  ))}
                  {aMais.map((x, n) => (
                    <div key={`${x.pet.id}|${x.servico.id}`} className="flex flex-wrap items-center gap-2">
                      <p className="min-h-11 flex min-w-24 flex-1 items-center text-sm">
                        <span><span className="font-semibold">A mais:</span> {x.pet.nome} · {x.servico.nome}</span>
                      </p>
                      <div className="w-28">
                        <CampoDinheiro semRotulo rotulo={`Valor ${x.pet.nome} · ${x.servico.nome}`} valor={x.valor}
                          onChange={(v) => setAMais((l) => l.map((y, k) => (k === n ? { ...y, valor: v } : y)))} />
                      </div>
                      <Botao variante="discreto" aria-label={`Tirar ${x.pet.nome} · ${x.servico.nome}`}
                        onClick={() => setAMais((l) => l.filter((_, k) => k !== n))}>
                        Tirar
                      </Botao>
                    </div>
                  ))}
                  {adicionando ? (
                    <div role="group" aria-label="Adicionar serviço" className="flex flex-col gap-2">
                      <ListaBusca rotulo="Pet" opcoes={(petsCliente ?? []).map((p) => ({ valor: p.id, rotulo: p.nome }))}
                        valor={novoPet} onChange={setNovoPet} placeholder={petsCliente ? 'Escolha o pet' : 'Carregando…'} />
                      {novoPet && (
                        <ListaBusca rotulo="Serviço" opcoes={(servicos ?? []).map((sv) => ({ valor: sv.id, rotulo: sv.nome }))}
                          valor={null} onChange={(v) => void adicionar(v)} placeholder="Escolha o serviço" />
                      )}
                      <Botao variante="voltar" className="self-start" onClick={() => { setAdicionando(false); setNovoPet(null) }}>
                        Não adicionar
                      </Botao>
                    </div>
                  ) : (
                    <Botao variante="discreto" className="self-start" onClick={() => void abrirAdicionar()}>+ Adicionar serviço</Botao>
                  )}
                  {erroAMais && <p role="alert" className="text-sm text-erro">{erroAMais}</p>}
                  {!adicionando && <>
                  <p className="text-xs text-suave">Valor da tabela. Se mudar, vale também para as próximas vezes deste pet.</p>
                  <div className="flex gap-1">
                    <Botao disabled={feitos.size === 0 && aMais.length === 0} onClick={() => {
                      const mudados = a.itens
                        .filter((i) => feitos.has(i.id) && mudou(i.id))
                        .map((i) => ({ item: i.id, valor: precos[i.id] as number, guardar: true, pet: i.pet.id, servico: i.servico.id }))
                      setGravando(true); setFinalizando(false)
                      void acoes.finalizar(a, [...feitos], mudados, aMais).finally(() => { setGravando(false); setOpcoes(false); setAMais([]) })
                    }}>
                      Confirmar
                    </Botao>
                    <Botao variante="voltar" onClick={() => setFinalizando(false)}>Voltar</Botao>
                  </div>
                  </>}
                </fieldset>
              ) : gravando ? (
                <Botao variante="secundario" className="bg-verde border-verde text-white opacity-70" disabled>
                  Finalizando…
                </Botao>
              ) : (
                // Thábata 17/12: Finalizar num tom mais escuro, para achar rápido
                <Botao variante="secundario" className="bg-verde border-verde text-white" onClick={() => {
                  setFeitos(new Set(a.itens.map((i) => i.id)))
                  setPrecos(Object.fromEntries(a.itens.map((i) => [i.id, previsto(i.id)])))
                  setAMais([])
                  setAdicionando(false)
                  setFinalizando(true)
                }}>
                  Finalizar
                </Botao>
              )
            )}
            {/* Tata 23/12: nada de contorno vermelho; o que tira da agenda fica discreto, no fim */}
            {!perguntando && (a.situacao === 'agendado' || !a.frequencia) && (
              <div className="flex flex-wrap gap-2">
                {a.situacao === 'agendado'
                  ? <Botao variante="discreto" onClick={() => setPerguntaCancelar(true)}>Cancelar</Botao>
                  : <Botao variante="discreto" onClick={excluir}>Excluir {frequencia}</Botao>}
              </div>
            )}
          </div>
        )}
      </div>
    </li>
  )
}

// ---------------------------------------------------------------- sino de avisos

/**
 * Avisos da agenda (Thábata 19/12): só o que a van pede ao Carlos e os problemas do dia. Contas, caixa, ponto etc.
 * ficam no Painel e na tela do assunto (lib/sino assuntoAviso). Recarrega com o dia.
 */
function Sino({ versao }: { versao: unknown }) {
  const [avisos, setAvisos] = useState<AvisoBanco[]>([])
  const [aberto, setAberto] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  /** aviso com o "Guardar na ficha" aberto */
  const [guardando, setGuardando] = useState<string | null>(null)
  const carregar = useCallback(() => {
    listarAvisos().then((l) => { setAvisos((l ?? []).filter((x) => assuntoAviso(x.tipo) === 'agenda')); setErro(null) }, (e: Error) => setErro(e.message))
  }, [])
  useEffect(() => { carregar() }, [carregar, versao])
  // Ao abrir: avisos de licenciamento e multas das vans (U10); nascendo algum, recarrega
  useEffect(() => {
    Promise.resolve(gerarAvisosVans()).then(
      (n) => { if (n) carregar() },
      (e: unknown) => console.error('gerar_avisos_vans falhou', e),
    )
    // o que parece erro, para o Carlos decidir (Thábata 16/12)
    Promise.resolve(gerarAvisosPareceErro()).then(
      (n) => { if (n) carregar() },
      (e: unknown) => console.error('gerar_avisos_parece_erro falhou', e),
    )
    // contas fixas do mês e avisos de contas a pagar (U23)
    Promise.resolve(atualizarContasAPagar()).then(
      (n) => { if (n) carregar() },
      (e: unknown) => console.error('atualizar_contas_a_pagar falhou', e),
    )
  }, [carregar])
  async function visto(id: string) {
    try {
      await marcarAvisoVisto(id)
      setAvisos((l) => l.filter((a) => a.id !== id))
    } catch (e) {
      setErro((e as Error).message)
    }
  }
  async function todosVistos(lista: AvisoBanco[]) {
    try {
      for (const a of lista) await marcarAvisoVisto(a.id)
      const ids = new Set(lista.map((a) => a.id))
      setAvisos((l) => l.filter((a) => !ids.has(a.id)))
    } catch (e) {
      setErro((e as Error).message)
    }
  }
  // Tata 19/12: sem "Prioridade / Pode esperar": o som é só do Suporte; aqui é uma lista só, do mais novo ao mais antigo
  return (
    <div className="relative">
      {/* Tata 23/12: sininho com o número, no lugar do botão "Avisos da agenda" */}
      <BotaoIcone icone="sino" rotulo={textoSino(avisos.length)} aria-expanded={aberto} onClick={() => setAberto(!aberto)} />
      {avisos.length > 0 && (
        <span aria-hidden="true" className="absolute -top-0.5 -right-0.5 rounded-full px-1.5 text-xs font-bold bg-amarelo text-escuro pointer-events-none">{avisos.length}</span>
      )}
      {aberto && (
        <section aria-label="Avisos para conferir" className="absolute right-0 z-20 mt-1 w-80 max-w-[90vw] max-h-[75vh] overflow-y-auto rounded-xl border border-borda bg-white p-3 shadow-lg flex flex-col gap-2">
          {erro && <p role="alert" className="text-sm text-erro">{erro}</p>}
          {avisos.length === 0 && <p className="text-sm text-suave">Nenhum aviso da agenda.</p>}
          {avisos.length > 1 && (
            <button type="button" className="self-end min-h-11 px-2 text-sm underline" onClick={() => void todosVistos(avisos)}>Marcar todos como vistos</button>
          )}
          {avisos.map((a) => {
            const daVan = textoDaVan(a.tipo, a.texto)
            return (
            <div key={a.id} className="border-b border-borda pb-2 flex flex-col gap-1">
              <p className="text-sm">{a.texto}</p>
              {/* Tata 23/12: a observação da van vale para o dia; o Carlos guarda na ficha o que deve ficar */}
              {daVan && a.atendimento && guardando === a.id ? (
                <ObservacaoCliente clienteId={a.atendimento.cliente_id} acrescentar={daVan}
                  onSalvo={() => { setGuardando(null); void visto(a.id) }} onVoltar={() => setGuardando(null)} />
              ) : (
              <div className="flex flex-wrap gap-2">
                {a.link && (
                  <Link to={a.link} className="min-h-11 px-3 rounded-xl border-2 border-borda bg-white text-sm font-semibold no-underline inline-flex items-center">
                    Abrir
                  </Link>
                )}
                {daVan && a.atendimento && (
                  <Botao variante="secundario" className="text-sm" onClick={() => setGuardando(a.id)}>Guardar na ficha</Botao>
                )}
                <Botao variante="secundario" className="text-sm" onClick={() => void visto(a.id)}>{rotuloVisto(a.tipo)}</Botao>
              </div>
              )}
            </div>
            )
          })}
        </section>
      )}
    </div>
  )
}

/** Links da linha fina do cabeçalho. */
const LINK_FAIXA = 'min-h-11 inline-flex items-center gap-1.5 font-semibold text-escuro! no-underline hover:underline'

// ---------------------------------------------------------------- escala

function Escala({ dia, van, onTrocar }: { dia: Dia; van: Van; onTrocar: (papel: Papel, prestador: string | null) => void }) {
  const lugares: { papel: Papel; rotulo: string }[] = [
    { papel: 'motorista', rotulo: 'Motorista' },
    { papel: 'banho', rotulo: 'Profissional' },
  ]
  return (
    <div className="flex flex-col gap-2">
      {lugares.map(({ papel, rotulo }) => {
        const atual = dia.escala.find((s) => s.van_id === van.id && papelDaFuncao(s.funcao) === papel)
        const opcoes = dia.prestadores
          // administrador que trabalha na van (0191): entra nas funções marcadas em Acessos
          .filter((p) => (p.funcoes?.length ? p.funcoes.some((f) => papelDaFuncao(f) === papel) : papelDaFuncao(p.funcao) === papel))
          // Thábata 16/12: quem marcou "não vem" no dia some da lista (só fica se já estiver escalado aqui)
          .filter((p) => p.id === atual?.prestador_id || !dia.disponibilidade.some((d) => d.prestador_id === p.id && !d.vem))
          .map((p) => {
            const outra = dia.escala.find((s) => s.prestador_id === p.id && s.van_id !== van.id)
            const naoVem = dia.disponibilidade.some((d) => d.prestador_id === p.id && !d.vem)
            const detalhe = [
              p.funcoes?.length ? 'sem custo' : rotuloFuncao(p.funcao),
              outra && `está na ${dia.vans.find((v) => v.id === outra.van_id)?.nome ?? 'outra van'}`,
              naoVem && 'marcou que não vem',
            ].filter(Boolean).join(' · ')
            return { valor: p.id, rotulo: p.nome, detalhe }
          })
        return (
          <div key={papel} className="flex flex-col gap-1 text-sm min-w-0">
            <ListaBusca rotulo={rotulo} opcoes={opcoes} valor={atual?.prestador_id ?? null} placeholder="Ninguém"
              onChange={(v) => onTrocar(papel, v)} />
          </div>
        )
      })}
    </div>
  )
}

// ---------------------------------------------------------------- coluna

function Coluna({ dia, van, lista, acoes, onTrocarEscala, agora, valores, busca, onAplicarOrdem, sugeridoDupla, metaDia, aFinalizar }: {
  dia: Dia
  metaDia: MetaDoDia | null
  /** previsto do que ainda não foi finalizado nesta van */
  aFinalizar?: number
  /** U90: limite que a dupla do dia costuma render (20 dias ou mais de dados) */
  sugeridoDupla?: number | null
  /** U89: grava a ordem sugerida (ids dos ativos na ordem nova) */
  onAplicarOrdem?: (ids: string[]) => void
  /** busca rápida: o card acha o texto? (vazio = sem busca) */
  busca: string
  valores: Map<string, ValorItem[]>
  agora: number
  van: Van
  lista: AtendimentoDia[]
  acoes: Acoes
  onTrocarEscala: (papel: Papel, prestador: string | null) => void
}) {
  const { setNodeRef, isOver } = useDroppable({ id: `van:${van.id}` })
  const ativos = lista.filter((a) => a.situacao !== 'cancelado')
  // Thábata 23/12: cancelado é imprevisto do dia; o que saiu antes foi o Carlos montando a agenda e não aparece
  const cancelados = lista.filter((a) => a.situacao === 'cancelado' && a.cancelado_no_dia !== false)
  const paradas = numerarParadas(lista)
  const nParadas = new Set(paradas.values()).size
  const pets = totalPets(lista)
  // U89: ordem sugerida (só mostra; grava no "Aceitar")
  const [proposta, setProposta] = useState<string[] | null>(null)
  const igual = proposta != null && proposta.every((id, i) => id === ativos[i]?.id)
  const nomeAtd = (id: string) => ativos.find((a) => a.id === id)?.cliente.nome ?? ''
  // U82: carga da van (pet = 1 + peso dos serviços) contra o limite de Configurações › Empresa
  const cargaNum = dia.capacidade
    ? ativos.reduce((t, a) => t + cargaItens(a.itens.map((i) => ({ pet: i.pet.id, servico: i.servico.id })), dia.capacidade!.pesos), 0)
    : 0
  const limiteVan = van.limite_pets ?? dia.capacidade?.limite ?? 0
  const carga = dia.capacidade ? rotuloCarga(cargaNum, limiteVan) : null
  // o costume da dupla é de dia inteiro: não vale no meio expediente
  const meio = temMeioExpediente(dia.feriados)
  const cabeMais = dia.capacidade && !meio ? cabeMaisUm(cargaNum, limiteVan, sugeridoDupla) : false

  return (
    <section aria-label={van.nome} className="bg-white border border-borda rounded-2xl flex flex-col min-w-[300px] flex-1 snap-start">
      <div className="p-3 border-b border-borda flex flex-col gap-2">
        <div className="flex justify-between items-baseline gap-2">
          <h2 className="text-xl font-bold">{van.nome}</h2>
          <span className="text-sm text-suave">
            {ativos.length} {ativos.length === 1 ? 'atendimento' : 'atendimentos'} · {nParadas} {nParadas === 1 ? 'parada' : 'paradas'} · {pets} {pets === 1 ? 'pet' : 'pets'}
          </span>
        </div>
        {carga && (
          <span role={carga.acima ? 'status' : undefined}
            className={`text-sm ${carga.acima ? 'rounded-xl bg-aviso px-2 py-1 font-semibold' : 'text-suave'}`}
            title="Capacidade do dia: cada pet conta 1, tosa da raça/trimming/stripping somam +1, desembolo +0,6 (Configurações › Empresa)">
            {carga.acima ? `${van.nome}: ${carga.texto} (acima do limite)` : `Capacidade: ${carga.texto}`}{meio ? ' · meio expediente' : ''}
          </span>
        )}
        <MetaDaVan meta={metaDia} vanId={van.id} aFinalizar={aFinalizar} />
        {cabeMais && (
          <span className="text-sm text-verde font-semibold">Cabe mais 1 pet: esta dupla costuma dar conta de {sugeridoDupla}.</span>
        )}
        {onAplicarOrdem && ativos.length > 1 && !proposta && (
          <Botao variante="discreto" className="self-start" onClick={() => setProposta(ordemSugerida(ativos))}>Ordem sugerida</Botao>
        )}
        {proposta && (
          <div role="region" aria-label={`Ordem sugerida ${van.nome}`} className="rounded-xl border border-amarelo p-2 flex flex-col gap-2 text-sm">
            {igual ? <p>A ordem de hoje já segue a sugestão.</p> : (
              <>
                <p className="text-suave">Agrupa o mesmo condomínio e bairro e respeita janela e restrição de horário.</p>
                <ol className="m-0 pl-5">{proposta.map((id) => <li key={id}>{nomeAtd(id)}</li>)}</ol>
              </>
            )}
            <div className="flex gap-2 justify-end">
              <Botao variante="secundario" onClick={() => setProposta(null)}>{igual ? 'Fechar' : 'Manter'}</Botao>
              {!igual && <Botao onClick={() => { onAplicarOrdem?.(proposta); setProposta(null) }}>Aceitar</Botao>}
            </div>
          </div>
        )}
        <Escala dia={dia} van={van} onTrocar={onTrocarEscala} />
      </div>
      <SortableContext id={van.id} items={ativos.map((a) => a.id)} strategy={verticalListSortingStrategy}>
        <ol ref={setNodeRef} className={`list-none m-0 p-2 flex flex-col gap-2 min-h-24 flex-1 ${isOver ? 'bg-aviso rounded-b-2xl' : ''}`}>
          {ativos.map((a, i) => (
            <Card
              key={a.id}
              a={a}
              posicao={i + 1}
              mesmaParada={i > 0 && paradas.get(a.id) === paradas.get(ativos[i - 1].id)}
              alerta={motivoAlerta(a, lista, dia.minutosAlerta, agora)}
              vans={dia.vans}
              acoes={acoes}
              valores={valores.get(a.id)}
              achado={busca.trim() ? buscaConfere(busca, camposBusca(a)) : null}
            />
          ))}
          {ativos.length === 0 && <li className="text-suave p-2">Nenhum atendimento. Arraste um card para cá.</li>}
        </ol>
      </SortableContext>
      {/* Thábata 16/12: cancelados saem da lista do dia e ficam recolhidos no fim da van (histórico mantido) */}
      {cancelados.length > 0 && (
        <details className="px-2 pb-2">
          <summary className="min-h-11 flex items-center cursor-pointer text-suave font-semibold">Cancelados ({cancelados.length})</summary>
          <ol className="list-none m-0 p-0 flex flex-col gap-2">
            {cancelados.map((a) => (
              <Card key={a.id} a={a} posicao={0} mesmaParada={false} alerta={null} vans={dia.vans} acoes={acoes} valores={undefined} />
            ))}
          </ol>
        </details>
      )}
    </section>
  )
}

/** Onde a busca rápida procura: cliente com o lugar (condomínio, apto, bairro) e os nomes dos pets. */
function camposBusca(a: AtendimentoDia): string[] {
  return [descreverCliente(a.cliente), ...a.itens.map((i) => i.pet.nome)]
}

/** O que cada cliente já tem no dia (não cancelado): cliente → "pet|serviço" → "Pet: Serviço" (Thábata 16/12). */
function itensNoDia(atendimentos: AtendimentoDia[]): Map<string, Map<string, string>> {
  const m = new Map<string, Map<string, string>>()
  for (const a of atendimentos) {
    if (a.situacao === 'cancelado') continue
    const doCliente = m.get(a.cliente.id) ?? new Map<string, string>()
    for (const i of a.itens) doCliente.set(`${i.pet.id}|${i.servico.id}`, `${i.pet.nome}: ${i.servico.nome}`)
    m.set(a.cliente.id, doCliente)
  }
  return m
}

// ---------------------------------------------------------------- página

export default function Planejamento() {
  const [params, setParams] = useSearchParams()
  const hoje = hojeISO()
  // dados reais desde (01/12): "Editar este dia" vale também nos dias passados desde essa data
  const [desde, setDesde] = useState<string | null>(null)
  useEffect(() => {
    let vivo = true
    Promise.resolve().then(dadosReaisDesde).then((d) => { if (vivo) setDesde(d) }, () => {})
    return () => { vivo = false }
  }, [])
  const data = /^\d{4}-\d{2}-\d{2}$/.test(params.get('dia') ?? '') ? params.get('dia')! : hoje
  const [dia, setDia] = useState<Dia | null>(null)
  // relógio da tela: o alerta de espera é calculado aqui, não gravado
  const [agora, setAgora] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setAgora(Date.now()), 30_000)
    return () => clearInterval(t)
  }, [])
  const [erro, setErro] = useState<string | null>(null)
  const [versao, setVersao] = useState(0)
  // U101: "Agendar › Um dia" da ficha do cliente abre o avulso com o cliente escolhido (?avulso=<id>)
  const clienteAvulso = params.get('avulso')
  const [avulso, setAvulso] = useState(!!clienteAvulso)
  const [editando, setEditando] = useState<AtendimentoDia | null>(null)
  const [aviso, setAviso] = useState<{ texto: string; dia: string; desfazer?: () => void } | null>(null)
  const recarregar = useCallback(() => setVersao((v) => v + 1), [])
  // busca rápida (Thábata 17/12): destaca no dia e lista os próximos dias em que o cliente está agendado
  const [busca, setBusca] = useState('')
  const [buscaAberta, setBuscaAberta] = useState(false) // só no celular
  const campoBusca = useRef<HTMLInputElement | null>(null)
  const [outrosDias, setOutrosDias] = useState<{ trecho: string; lista: AgendadoAchado[] } | null>(null)
  const trecho = trechoBusca(busca)
  useEffect(() => {
    if (trecho.length < 3) return
    let vivo = true
    const t = setTimeout(() => {
      Promise.resolve(buscarAgendados(trecho, hoje)).then(
        (lista) => vivo && setOutrosDias({ trecho, lista: lista ?? [] }),
        () => vivo && setOutrosDias({ trecho, lista: [] }),
      )
    }, 350)
    return () => { vivo = false; clearTimeout(t) }
  }, [trecho, hoje])
  const main = useRef<HTMLElement | null>(null)
  const escolherDia = useRef<HTMLInputElement | null>(null)
  const metaDia = useMetaDoDia(data)
  const diaOuSemana = <DiaOuSemana atual="dia" linkDia={`/admin?dia=${data}`} linkSemana={`/admin/semana?dia=${data}`} />

  const irPara = (d: string) => setParams(d === hoje ? {} : { dia: d })

  useEffect(() => {
    let vivo = true
    carregarDia(data).then(
      (d) => vivo && (setDia(d), setErro(null)),
      (e: Error) => vivo && setErro(e.message),
    )
    return () => {
      vivo = false
    }
  }, [data, versao])

  // Tempo real: qualquer mudança do dia recarrega a lista (a RLS esconde o UPDATE de quem perdeu o atendimento)
  useEffect(() => assinarDia(data, recarregar), [data, recarregar])
  useAtualizar(recarregar) // o que o aviso do banco não cobre (feriado, celular que ficou em segundo plano)

  // Ao abrir: completa as próximas 8 semanas (silencioso)
  useEffect(() => {
    projetarAgenda().then(
      (n) => n > 0 && recarregar(),
      (e: unknown) => console.error('projetar_agenda falhou', e),
    )
    puxarEscala().then(
      (n) => n > 0 && recarregar(),
      (e: unknown) => console.error('puxar_escala falhou', e),
    )
  }, [recarregar])

  const doDia = dia?.data === data ? dia : null

  // Valores (previsto antes de finalizar, gravado depois): uma ida só ao banco por carga do dia
  const [valores, setValores] = useState<Map<string, ValorItem[]>>(() => new Map())
  useEffect(() => {
    if (!doDia) return
    let vivo = true
    carregarValores(doDia.atendimentos.filter((a) => a.situacao !== 'cancelado').map((a) => a.id)).then(
      (v) => vivo && setValores(v ?? new Map()),
      (e: Error) => vivo && setErro(e.message),
    )
    return () => {
      vivo = false
    }
  }, [doDia])
  const colunas = useMemo(() => (doDia ? agruparPorVan(doDia.vans, doDia.atendimentos) : []), [doDia])
  // previsto dos atendimentos do dia ainda não finalizados, por van (faixa faturado × meta)
  const aFinalizar = useMemo(() => {
    const m = new Map<string, number>()
    for (const a of doDia?.atendimentos ?? []) {
      if (a.situacao === 'cancelado' || a.situacao === 'finalizado') continue
      const soma = (valores.get(a.id) ?? []).reduce((t, v) => t + (v.valor ?? 0), 0)
      m.set(a.van_id, (m.get(a.van_id) ?? 0) + soma)
    }
    return m
  }, [doDia, valores])
  const achadosNoDia = useMemo(
    () => (busca.trim() && doDia ? doDia.atendimentos.filter((a) => a.situacao !== 'cancelado' && buscaConfere(busca, camposBusca(a))).length : 0),
    [busca, doDia],
  )
  // leva a tela até o primeiro card achado (a Agenda rola para o lado quando as vans não cabem)
  useEffect(() => {
    if (!busca.trim()) return
    main.current?.querySelector<HTMLElement>('[data-achado="true"]')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest', behavior: 'smooth' })
  }, [busca, doDia])
  // Thábata 19/12: dia sem trabalho não aceita atendimento (o banco recusa); os da agenda fixa precisam mudar de dia
  const semTrabalho = doDia ? diaSemTrabalho(doDia.data, doDia.diasTrabalho, doDia.feriados) : null
  // dia fechado: só a faixa vermelha; nem o feriado repetido, nem van sem motorista ou profissional (Thábata 23/12)
  const avisos = useMemo(() => (doDia && !semTrabalho ? avisosDoDia(doDia) : []), [doDia, semTrabalho])
  const marcadosSemTrabalho = semTrabalho ? (doDia?.atendimentos ?? []).filter((a) => a.situacao !== 'cancelado').length : 0

  async function agir(f: () => Promise<void>) {
    try {
      await f()
      setErro(null)
    } catch (x) {
      setErro((x as Error).message)
    } finally {
      recarregar()
    }
  }

  // U89: grava a ordem sugerida, um card por vez, como o arrastar
  function aplicarOrdem(vanId: string, ids: string[]) {
    if (!doDia) return
    void agir(async () => {
      let lista = doDia.atendimentos
      for (const [i, id] of ids.entries()) {
        const pos = posicaoNoBanco(lista.filter((x) => x.van_id === vanId), id, i + 1)
        lista = moverLocal(lista, id, vanId, pos)
        await moverAtendimento(id, vanId, pos)
      }
    })
  }

  // U90: quanto cada dupla costuma render (só aparece com 20 dias ou mais de dados); erro não atrapalha a Agenda
  const [sugeridoPorDupla, setSugeridoPorDupla] = useState<Map<string, number>>(new Map())
  useEffect(() => {
    carregarTemposReais().then(
      (t) => setSugeridoPorDupla(new Map(t.duplas.filter((d) => d.limite_sugerido != null).map((d) => [d.dupla, d.limite_sugerido!]))),
      () => undefined,
    )
  }, [])

  // U89: passar um atendimento para outra van do mesmo dia que já vai ao mesmo lugar
  const [trocasIgnoradas, setTrocasIgnoradas] = useState<Set<string>>(new Set())
  const trocas = doDia?.capacidade
    ? sugerirTrocas({ vans: doDia.vans, atendimentos: doDia.atendimentos, escala: doDia.escala, ...doDia.capacidade })
      .filter((t) => !trocasIgnoradas.has(`${t.atendimentoId}>${t.paraVan}`))
    : []

  const acoes: Acoes = {
    editarDesde: desde && desde < hoje ? desde : hoje,
    mover: (a, vanId, posicaoNaTela) => {
      if (!doDia) return
      if (a.situacao === 'finalizado' && vanId !== a.van_id) {
        setErro('Atendimento finalizado: para trocar de van, use "Mais" › Trocar de van.')
        return
      }
      const pos = posicaoNoBanco(doDia.atendimentos.filter((x) => x.van_id === vanId), a.id, posicaoNaTela)
      setDia({ ...doDia, atendimentos: moverLocal(doDia.atendimentos, a.id, vanId, pos) })
      void agir(async () => {
        try {
          await moverAtendimento(a.id, vanId, pos)
        } catch (x) {
          // recusado (ex.: sem internet, quando nem a recarga funciona): o card volta ao lugar de antes
          setDia((d) => (d?.data === doDia.data ? { ...d, atendimentos: doDia.atendimentos } : d))
          throw x
        }
      })
    },
    trocarVanFinalizado: async (a, vanId, motivo) => {
      try {
        await moverAtendimento(a.id, vanId, Number.MAX_SAFE_INTEGER, motivo)
        return null
      } catch (x) {
        return (x as Error).message
      } finally {
        recarregar()
      }
    },
    excluirAvulso: (a) => void agir(async () => {
      const r = await excluirRegistro('atendimento', a.id)
      if (contarFotos(r) > 0) await removerFotos(r)
    }),
    cancelar: (a) => void agir(async () => {
      await mudarSituacao(a.id, 'cancelado')
      // antes do dia ele some da lista (não vira cancelado), então o desfazer fica no aviso
      setAviso(a.data > hoje ? {
        texto: `${descreverCliente(a.cliente)} saiu da agenda de ${tituloDia(a.data).toLowerCase()}.`, dia: a.data,
        desfazer: () => { setAviso(null); void agir(() => mudarSituacao(a.id, 'agendado')) },
      } : null)
    }),
    quinzenaMudou: (a, novo) => {
      setAviso({ texto: `${descreverCliente(a.cliente)} mudou a quinzena: próximo banho ${tituloDia(novo).toLowerCase()}.`, dia: novo })
      recarregar()
    },
    reativar: (a) => void agir(() => mudarSituacao(a.id, 'agendado')),
    editar: (a) => {
      setAvulso(false)
      setAviso(null)
      setEditando(a)
    },
    finalizar: (a, itens, novos, aMais) => agir(async () => {
      await finalizarPeloCarlos(a.id, itens, aMais.map((x) => ({ pet_id: x.pet.id, servico_id: x.servico.id })))
      // Tata 19/12 ("demora muito"): o card já aparece finalizado, sem esperar os valores nem a recarga do dia
      setDia((d) => (d ? { ...d, atendimentos: d.atendimentos.map((x) => (x.id === a.id ? { ...x, situacao: 'finalizado' } : x)) } : d))
      // valores mudados: cada item é independente, então vão juntos (antes era um de cada vez)
      await Promise.all([
        ...novos.map(async (n) => {
          await ajustarValor(n.item, n.valor, 'Valor do dia, mudado ao finalizar')
          if (n.guardar) await guardarPrecoPet(n.pet, n.servico, n.valor, a.data)
        }),
        // a mais com valor diferente da tabela: ajusta o do dia e vira o preço do pet (mesma regra do U71)
        ...aMais.filter((x) => x.valor != null && !Number.isNaN(x.valor) && x.valor !== x.tabela).map(async (x) => {
          const valor = x.valor as number
          const item = await itemDoAtendimento(a.id, x.pet.id, x.servico.id)
          if (item) await ajustarValor(item, valor, 'Valor do dia, mudado ao finalizar')
          await guardarPrecoPet(x.pet.id, x.servico.id, valor, a.data)
        }),
      ])
    }),
    naoAtendido: (a, motivo) => void agir(() => marcarNaoAtendido(a.id, motivo)),
    conferido: (a) => void agir(() => conferirAtendimento(a.id)),
    valoresMudaram: recarregar,
  }

  const sensores = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  // Thábata 17/12 ("tem que passar pelo meio"): o card vai para a van que está embaixo do ponteiro, mesmo
  // pulando uma van; o card arrastado é desenhado por cima de tudo (DragOverlay)
  const colisao: CollisionDetection = (args) => preferirSobPonteiro(pointerWithin(args), () => closestCorners(args))
  const [arrastando, setArrastando] = useState<AtendimentoDia | null>(null)

  function soltar({ active, over }: DragEndEvent) {
    setArrastando(null)
    if (!doDia || !over) return
    const a = doDia.atendimentos.find((x) => x.id === active.id)
    if (!a) return
    const alvo = String(over.id)
    if (alvo.startsWith('van:')) {
      const vanId = alvo.slice(4)
      const ativos = colunas.find((c) => c.van.id === vanId)?.atendimentos.filter((x) => x.situacao !== 'cancelado' && x.id !== a.id) ?? []
      if (vanId !== a.van_id) acoes.mover(a, vanId, ativos.length + 1)
      return
    }
    const sobre = doDia.atendimentos.find((x) => x.id === alvo)
    if (!sobre || sobre.id === a.id) return
    const ativos = colunas.find((c) => c.van.id === sobre.van_id)?.atendimentos.filter((x) => x.situacao !== 'cancelado') ?? []
    acoes.mover(a, sobre.van_id, ativos.findIndex((x) => x.id === sobre.id) + 1)
  }

  const nomeDe = (id: string | number) => (doDia?.atendimentos.find((x) => x.id === id) ? descreverCliente(doDia.atendimentos.find((x) => x.id === id)!.cliente) : 'card')
  const anuncios: Announcements = {
    onDragStart: ({ active }) => `Pegou ${nomeDe(active.id)}.`,
    onDragOver: ({ active, over }) => (over ? `${nomeDe(active.id)} sobre ${String(over.id).startsWith('van:') ? 'a lista da van' : nomeDe(over.id)}.` : undefined),
    onDragEnd: ({ active, over }) => (over ? `${nomeDe(active.id)} solto.` : `${nomeDe(active.id)} voltou ao lugar.`),
    onDragCancel: ({ active }) => `Movimento cancelado. ${nomeDe(active.id)} voltou ao lugar.`,
  }

  return (
    <div className="flex flex-col flex-1 min-w-0">
      {/* Cabeçalho (Tata 23/12, prévia aprovada): uma linha só — à esquerda o dia, à direita busca, avisos, Dia | Semana e o
          botão principal; embaixo, uma linha fina com o que falta encaixar, os lembretes e as cores. */}
      <header className="bg-white border-b border-borda px-4 sm:px-6 pt-3 pb-1 flex flex-col gap-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            <Botao variante="secundario" className={`rounded-full mr-1 ${data === hoje ? 'hidden sm:inline-flex' : ''}`} onClick={() => irPara(hoje)}>Hoje</Botao>
            <BotaoIcone icone="esquerda" rotulo="Dia anterior" onClick={() => irPara(somarDias(data, -1))} />
            <BotaoIcone icone="direita" rotulo="Próximo dia" onClick={() => irPara(somarDias(data, 1))} />
            <div className="relative">
              <button type="button" className="min-h-11 text-left inline-flex items-center gap-2" aria-label={`${tituloDia(data)}: escolher outro dia`}
                onClick={() => {
                  const campo = escolherDia.current
                  if (!campo) return
                  try { campo.showPicker() } catch { campo.focus() }
                }}>
                <h1 className="font-titulo font-bold text-xl sm:text-2xl uppercase leading-tight whitespace-nowrap">
                  <span className="max-sm:sr-only">{tituloDia(data)}</span>
                  <span aria-hidden="true" className="sm:hidden">{diaCurto(data)}</span>
                </h1>
                <Icone nome="calendario" />
              </button>
              <label className="sr-only" htmlFor="escolher-dia">Escolher dia</label>
              <input id="escolher-dia" ref={escolherDia} type="date" className="absolute left-0 bottom-0 w-px h-px opacity-0" tabIndex={-1}
                value={data} onChange={(e) => e.target.value && irPara(e.target.value)} />
            </div>
          </div>
          <div className="flex items-center gap-2 max-sm:contents">
            {/* no celular a busca abre pela lupa, numa linha própria */}
            <label className={`relative ${buscaAberta || busca ? 'max-sm:order-last max-sm:w-full' : 'max-sm:hidden'}`}>
              <Icone nome="buscar" className="size-5 absolute left-3 top-1/2 -translate-y-1/2 text-suave pointer-events-none" />
              <input ref={campoBusca} type="search" className="campo rounded-full bg-fundo border-transparent pl-10 w-full sm:w-52 lg:w-36 lg:pr-1 xl:w-56 xl:pr-3" placeholder="Cliente ou pet" aria-label="Buscar cliente ou pet na Agenda"
                value={busca} onChange={(e) => setBusca(e.target.value)} />
            </label>
            <div className="flex items-center gap-2">
              <BotaoIcone icone="buscar" rotulo="Abrir a busca" aria-expanded={buscaAberta || !!busca} className="sm:hidden" onClick={() => {
                const abrir = !(buscaAberta || busca)
                setBuscaAberta(abrir)
                if (abrir) setTimeout(() => campoBusca.current?.focus())
                else setBusca('')
              }} />
              <Sino versao={doDia} />
              <span className="hidden sm:block">{diaOuSemana}</span>
              {/* Tata 20/12: no celular o "+ Atendimento avulso" flutua no canto (BotaoFlutuante, no fim da tela) */}
              <Botao className="hidden md:inline-flex rounded-full whitespace-nowrap" onClick={() => setAvulso(true)} disabled={!doDia || !!semTrabalho}>+ Atendimento avulso</Botao>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-x-5 text-sm">
          <span className="sm:hidden">{diaOuSemana}</span>
          {/* os dois números separados, nunca somados (Thábata 23/12) */}
          <Link to="/admin/encaixar" className={LINK_FAIXA}>
            Pendências <span className="bg-laranja-forte rounded-full px-2">{doDia?.pendencias.pedidos ?? '…'}</span>
          </Link>
          {!!doDia?.pendencias.mensais && (
            <Link to="/admin/encaixar" className={LINK_FAIXA}>
              Mensais sem dia fixo <span className="bg-laranja-forte rounded-full px-2">{doDia.pendencias.mensais}</span>
            </Link>
          )}
          <Link to={`/admin/lembretes?depois=${data}`} className={LINK_FAIXA}>Lembretes de amanhã</Link>
          {metaDia?.semMeta && metaDia.util && (
            <Link to={`/admin/relatorios?mes=${data.slice(0, 7)}&aba=metas`} className={LINK_FAIXA}>Definir a meta</Link>
          )}
          <CoresDosCartoes />
        </div>
      </header>

      {erro && <p role="alert" className="mx-4 sm:mx-6 mt-3 rounded-xl bg-aviso p-3 text-erro font-semibold">{erro}</p>}

      {busca.trim() && doDia && (
        <section aria-label="Resultado da busca" className="mx-4 sm:mx-6 mt-3 rounded-xl border border-amarelo bg-white p-3 flex flex-col gap-1 text-sm">
          <p className="font-semibold">
            {achadosNoDia === 0 ? 'Não está neste dia.' : `${achadosNoDia} ${achadosNoDia === 1 ? 'achado' : 'achados'} neste dia (destacados).`}
            <button type="button" className="ml-2 min-h-11 px-2 underline font-normal" onClick={() => setBusca('')}>Limpar busca</button>
          </p>
          {trecho.length < 3 ? (
            <p className="text-suave">Digite 3 letras do nome do cliente.</p>
          ) : outrosDias?.trecho !== trecho ? (
            <p className="text-suave">Procurando nos próximos dias…</p>
          ) : outrosDias.lista.length === 0 ? (
            <p className="text-suave">Nenhum cliente com esse nome agendado de hoje em diante.</p>
          ) : (
            <>
              <p className="text-suave">Próximos agendamentos de clientes com esse nome:</p>
              <ul className="list-none m-0 p-0 flex flex-wrap gap-1">
                {outrosDias.lista.map((x) => (
                  <li key={x.id}>
                    <button type="button" disabled={x.data === data}
                      className="min-h-11 px-3 rounded-xl border-2 border-borda bg-white text-left disabled:bg-aviso"
                      onClick={() => irPara(x.data)}>
                      {diaCurto(x.data)}{x.van ? ` · ${x.van}` : ''} · {x.cliente}{x.data === data ? ' (este dia)' : ''}
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}

      {doDia && (semTrabalho || avisos.length > 0) && (
        <div className="px-4 sm:px-6 py-2 flex flex-col gap-1" aria-label="Avisos do dia">
          {semTrabalho && (
            <p role="status" className="rounded-xl px-3 py-2 font-semibold bg-erro-fundo text-erro">
              Dia sem trabalho ({semTrabalho}): não dá para marcar atendimento neste dia.
              {marcadosSemTrabalho > 0 && ` ${marcadosSemTrabalho === 1 ? '1 atendimento marcado precisa' : `${marcadosSemTrabalho} atendimentos marcados precisam`} mudar de dia (ou ser cancelado${marcadosSemTrabalho === 1 ? '' : 's'}).`}
            </p>
          )}
          {avisos.map((a) => (
              <p key={a.chave} role="status" className={`rounded-xl px-3 py-2 font-semibold ${a.tipo === 'feriado' ? 'bg-aviso text-amarelo-escuro' : 'bg-erro-fundo text-erro'}`}>
                {a.texto}
              </p>
          ))}
        </div>
      )}

      {aviso && (
        <p role="status" className="mx-4 sm:mx-6 mt-3 rounded-xl bg-aviso border border-amarelo p-3 font-semibold flex flex-wrap items-center gap-2">
          {aviso.texto}
          {aviso.desfazer
            ? <Botao variante="secundario" onClick={aviso.desfazer}>Desfazer</Botao>
            : <Botao variante="secundario" onClick={() => { setAviso(null); irPara(aviso.dia) }}>Ver o dia</Botao>}
        </p>
      )}

      {editando && doDia && (
        <div className="px-4 sm:px-6 pb-3">
          <EditarDia
            key={editando.id}
            a={editando}
            vans={doDia.vans}
            desde={acoes.editarDesde}
            onFechar={() => setEditando(null)}
            onFeito={(novaData) => {
              if (novaData) {
                setAviso({ texto: `${descreverCliente(editando.cliente)} foi para ${tituloDia(novaData).toLowerCase()}.`, dia: novaData })
              }
              setEditando(null)
              recarregar()
            }}
          />
        </div>
      )}

      {avulso && doDia && (
        <div className="px-4 sm:px-6 pb-3">
          <AtendimentoAvulso
            clienteInicial={clienteAvulso}
            data={data}
            vans={doDia.vans}
            jaNoDia={itensNoDia(doDia.atendimentos)}
            onFechar={() => setAvulso(false)}
            onCriado={() => {
              setAvulso(false)
              recarregar()
            }}
          />
        </div>
      )}

      {!doDia && !erro && <p className="px-4 sm:px-6 py-4 text-suave">Carregando…</p>}

      {/* Tata 20/12: dia sem trabalho da empresa (dia da semana desmarcado ou folga "Sem expediente") mostra só o aviso,
          sem as colunas das vans. Se ainda houver atendimento marcado, as colunas ficam para dar para mudar de dia. */}
      {doDia && trocas.length > 0 && (
        <section aria-label="Sugestões de troca de van" className="px-4 sm:px-6 pb-3 flex flex-col gap-1">
          {trocas.map((t) => {
            const a = doDia.atendimentos.find((x) => x.id === t.atendimentoId)!
            const de = doDia.vans.find((v) => v.id === t.deVan)?.nome
            const para = doDia.vans.find((v) => v.id === t.paraVan)?.nome
            return (
              <div key={`${t.atendimentoId}>${t.paraVan}`} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-borda bg-white px-3 py-1 text-sm">
                <span>Passar <b>{t.cliente}</b> da {de} para a {para}, que {t.motivo.replace(`${para} `, '')} · {para} fica {formatarCarga(t.cargaDepois)} de {t.limiteVan}</span>
                <span className="flex gap-2">
                  <Botao variante="secundario" onClick={() => setTrocasIgnoradas((s) => new Set(s).add(`${t.atendimentoId}>${t.paraVan}`))}>Ignorar</Botao>
                  <Botao onClick={() => acoes.mover(a, t.paraVan, t.posicaoNaTela)}>Aceitar</Botao>
                </span>
              </div>
            )
          })}
        </section>
      )}
      {doDia && !(semTrabalho && marcadosSemTrabalho === 0) && (
        <DndContext
          sensors={sensores}
          collisionDetection={colisao}
          onDragStart={({ active }) => setArrastando(doDia.atendimentos.find((x) => x.id === active.id) ?? null)}
          onDragCancel={() => setArrastando(null)}
          onDragEnd={soltar}
          accessibility={{
            announcements: anuncios,
            screenReaderInstructions: {
              draggable: 'Para pegar o card, aperte espaço ou Enter. Use as setas para mudar de lugar e aperte espaço ou Enter para soltar, ou Esc para desistir.',
            },
          }}
        >
          <main ref={main} className="px-4 sm:px-6 pb-6 flex gap-4 overflow-x-auto snap-x items-stretch">
            {colunas.map(({ van, atendimentos }) => (
              <Coluna
                key={van.id}
                dia={doDia}
                metaDia={metaDia}
                aFinalizar={aFinalizar.get(van.id)}
                agora={agora}
                van={van}
                lista={atendimentos}
                acoes={acoes}
                valores={valores}
                busca={busca}
                onTrocarEscala={(papel, prestador) =>
                  void agir(() => salvarEscala(data, van.id, papel, prestador))
                }
                onAplicarOrdem={(ids) => aplicarOrdem(van.id, ids)}
                sugeridoDupla={sugeridoPorDupla.get(chaveDupla(doDia.escala, van.id) ?? '')}
              />
            ))}
            {colunas.length === 0 && <p className="text-suave">Nenhuma van ativa cadastrada.</p>}
          </main>
          <DragOverlay>
            {arrastando && (
              <div className="rounded-xl border-2 border-amarelo bg-white p-2 shadow-lg cursor-grabbing max-w-[300px]">
                <p className="font-semibold">{descreverCliente(arrastando.cliente)}</p>
                {arrastando.itens.length > 0 && (
                  <p className="text-sm text-suave">{gruposItens(arrastando.itens).map((g) => `${g.rotulo}: ${g.servicos}`).join(' · ')}</p>
                )}
              </div>
            )}
          </DragOverlay>
        </DndContext>
      )}
      {!avulso && doDia && !semTrabalho && (
        <BotaoFlutuante aria-label="+ Atendimento avulso (celular)" onClick={() => { setAvulso(true); window.scrollTo({ top: 0, behavior: 'smooth' }) }}>
          + Atendimento avulso
        </BotaoFlutuante>
      )}
    </div>
  )
}
