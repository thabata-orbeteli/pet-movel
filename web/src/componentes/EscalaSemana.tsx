// U121 · Montar a escala da semana (Painel › Semana e Prestadores › Escala da semana): arrastar os nomes para as vans.
// Grava direto na escala, a mesma da Agenda, do celular da van e da diária prevista.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { DndContext, DragOverlay, MouseSensor, TouchSensor, pointerWithin, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { Link } from 'react-router'
import { definirTrabalhaFeriado } from '../dados/cadastros'
import { carregarEscalaSemana, copiarSemanaPassada, marcarNaoVem, moverEscala, type Lugar } from '../dados/escalaSemana'
import { puxarEscala, salvarEscala } from '../dados/planejamento'
import { gravarDisponibilidade } from '../dados/prestadores'
import {
  funcaoDaPessoa, montarEscala, opcoesDoLugar, papeisDaPessoa, previstoSemana, temCostume,
  type DadosEscalaSemana, type PessoaEscala,
} from '../lib/escalaSemana'
import { formatarReais, normalizar } from '../lib/formatos'
import { DIAS_SEMANA } from '../lib/painel'
import { somarDias, type Papel } from '../lib/planejamento'
import { segundaDaSemana } from '../lib/visaoSemana'
import Botao from './Botao'
import SeletorSemana from './SeletorSemana'
import TrabalhaFeriado from './TrabalhaFeriado'
import { useCarregar } from './Carregavel'

/** O que está sendo arrastado (ou tocado): a pessoa, o dia e, se já está numa van, o lugar dela. */
type Origem = { pessoa: PessoaEscala; data: string; vanId?: string; papel: Papel }
type Destino = { data: string; vanId: string } | { data: string; linha: 'livres' | 'faltas' }
type Aberto = { ancora: DOMRect } & ({ tipo: 'pessoa'; origem: Origem } | { tipo: 'lugar'; data: string; vanId: string; papel: Papel })

const NOME_PAPEL: Record<Papel, string> = { motorista: 'motorista', banho: 'banhista' }
const diaCurto = (data: string) => `${DIAS_SEMANA[new Date(`${data}T12:00:00Z`).getUTCDay() || 7].slice(0, 3)} ${Number(data.slice(8))}`

function corDoNome(papel: Papel) {
  return papel === 'motorista' ? 'bg-azul-fundo border-azul/20 text-azul' : 'bg-aviso border-amarelo/40 text-laranja-escuro'
}

function Nome({ origem, fixo, onAbrir }: { origem: Origem; fixo: boolean; onAbrir: (o: Origem, r: DOMRect) => void }) {
  const id = `${origem.data}|${origem.vanId ?? 'livre'}|${origem.pessoa.id}`
  const { setNodeRef, listeners, isDragging } = useDraggable({ id, data: origem, disabled: fixo })
  const classe = `w-full rounded-lg border px-2 text-sm font-semibold text-left leading-tight ${corDoNome(origem.papel)}`
  const texto = <><span className="block break-words">{origem.pessoa.nome}</span><span className="block text-xs font-normal">{funcaoDaPessoa(origem.pessoa, origem.papel)}</span></>
  if (fixo) return <div className={`${classe} py-1 opacity-70`}>{texto}</div>
  return (
    <button ref={setNodeRef} type="button" {...listeners} onClick={(e) => onAbrir(origem, e.currentTarget.getBoundingClientRect())}
      className={`${classe} min-h-11 py-1 cursor-grab hover:border-escuro ${isDragging ? 'opacity-40' : ''}`}>
      {texto}
    </button>
  )
}

function Solta({ id, destino, desligado, className = '', children }: { id: string; destino: Destino; desligado: boolean; className?: string; children?: ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id, data: destino, disabled: desligado })
  return <td ref={setNodeRef} className={`p-1.5 align-top ${className} ${isOver ? 'outline-2 -outline-offset-2 outline-amarelo' : ''}`}><div className="flex flex-col gap-1.5">{children}</div></td>
}

/** Janelinha presa ao nome ou ao lugar tocado; fecha com Esc, toque fora ou rolagem. */
function Janela({ ancora, rotulo, onFechar, children }: { ancora: DOMRect; rotulo: string; onFechar: () => void; children: ReactNode }) {
  const caixa = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const antes = document.activeElement as HTMLElement | null
    caixa.current?.focus()
    const fora = (e: Event) => { if (!caixa.current?.contains(e.target as Node)) onFechar() }
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') { onFechar(); antes?.focus() } }
    document.addEventListener('pointerdown', fora)
    document.addEventListener('keydown', tecla)
    return () => { document.removeEventListener('pointerdown', fora); document.removeEventListener('keydown', tecla) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const embaixo = window.innerHeight - ancora.bottom > 340 || ancora.top < 340
  return (
    <div ref={caixa} role="dialog" aria-label={rotulo} tabIndex={-1}
      style={{
        left: Math.max(8, Math.min(ancora.left, window.innerWidth - 296)),
        ...(embaixo ? { top: Math.max(8, Math.min(ancora.bottom + 4, window.innerHeight - 348)) } : { bottom: window.innerHeight - ancora.top + 4 }),
      }}
      className="fixed z-40 w-72 max-h-[340px] overflow-auto rounded-xl border border-borda bg-white p-3 shadow-lg flex flex-col gap-2 text-left outline-none">
      {children}
    </div>
  )
}

function Lista({ dados, data, vanId, papel, onEscolher }: { dados: DadosEscalaSemana; data: string; vanId: string; papel: Papel; onEscolher: (p: PessoaEscala) => void }) {
  const [busca, setBusca] = useState('')
  const opcoes = opcoesDoLugar(dados, data, vanId, papel).filter((o) => normalizar(o.pessoa.nome).includes(normalizar(busca)))
  return (
    <>
      <input className="campo" placeholder="Buscar pelo nome" aria-label="Buscar pelo nome" value={busca} onChange={(e) => setBusca(e.target.value)} />
      <ul>
        {opcoes.map((o) => (
          <li key={o.pessoa.id}>
            <button type="button" disabled={o.naoVem} onClick={() => onEscolher(o.pessoa)}
              className="min-h-11 w-full rounded-lg px-2 text-left text-sm hover:bg-fundo disabled:text-suave disabled:line-through">
              <strong>{o.pessoa.nome}</strong> · {o.detalhe}
            </button>
          </li>
        ))}
        {opcoes.length === 0 && <li className="px-2 py-1 text-sm text-suave">Ninguém encontrado</li>}
      </ul>
    </>
  )
}

function OpcoesDaPessoa({ dados, origem, onTrocar, onVan, onTirar, onNaoVem }: {
  dados: DadosEscalaSemana; origem: Origem
  onTrocar: (p: PessoaEscala) => void; onVan: (vanId: string, papel: Papel) => void; onTirar: () => void; onNaoVem: (motivo: string | null) => void
}) {
  const [passo, setPasso] = useState<'inicio' | 'falta' | 'trocar'>('inicio')
  const [motivo, setMotivo] = useState('')
  const { pessoa, data, vanId, papel } = origem
  const item = 'min-h-11 w-full rounded-lg px-2 text-left font-semibold hover:bg-fundo'
  return (
    <>
      <p className="font-bold">{pessoa.nome} · {diaCurto(data)}</p>
      {passo === 'inicio' && (
        <div className="flex flex-col">
          {vanId ? (
            <>
              <button type="button" className={item} onClick={() => setPasso('trocar')}>Trocar por outra pessoa</button>
              <button type="button" className={item} onClick={onTirar}>Tirar da van</button>
            </>
          ) : dados.vans.flatMap((v) => papeisDaPessoa(pessoa).map((p) => (
            <button key={v.id + p} type="button" className={item} onClick={() => onVan(v.id, p)}>
              Pôr na {v.nome}{papeisDaPessoa(pessoa).length > 1 ? ` (${NOME_PAPEL[p]})` : ''}
            </button>
          )))}
          <button type="button" className={`${item} text-erro`} onClick={() => setPasso('falta')}>Não vem</button>
        </div>
      )}
      {passo === 'trocar' && <Lista dados={dados} data={data} vanId={vanId!} papel={papel} onEscolher={onTrocar} />}
      {passo === 'falta' && (
        <form className="flex flex-col gap-2" onSubmit={(e) => { e.preventDefault(); onNaoVem(motivo.trim() || null) }}>
          <label className="flex flex-col gap-1 text-sm font-semibold">
            Motivo (opcional)
            <input className="campo" autoFocus value={motivo} placeholder="folga, médico…" onChange={(e) => setMotivo(e.target.value)} />
          </label>
          <Botao type="submit" className="self-start">Não vem</Botao>
        </form>
      )}
    </>
  )
}

function Previsao({ dados }: { dados: DadosEscalaSemana }) {
  const lista = previstoSemana(dados)
  if (!lista.length) return null
  const total = lista.reduce((s, p) => s + p.total, 0)
  return (
    <div className="border-t border-borda pt-3 flex flex-col gap-2">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-bold">Previsto na semana: {formatarReais(total)}</h3>
        <Link to={`/admin/prestadores/pagamento?dia=${dados.segunda}`} className="underline font-semibold text-sm">Pagamento semanal</Link>
      </div>
      <ul className="grid gap-2 grid-cols-2 sm:grid-cols-3 lg:grid-cols-5" aria-label="Previsto por pessoa">
        {lista.map((p) => (
          <li key={p.pessoa.id} className="rounded-lg bg-fundo px-3 py-2 text-sm min-w-0">
            <span className="block break-words">{p.pessoa.nome}</span>
            <strong className="block">{p.dias} {p.porHora ? (p.dias === 1 ? 'dia' : 'dias') : p.dias === 1 ? 'diária' : 'diárias'}</strong>
            <span className="block text-suave">{p.porHora ? 'por hora, sai do ponto' : p.semValor ? 'falta o valor no cadastro' : formatarReais(p.total)}</span>
          </li>
        ))}
      </ul>
      <p className="text-sm text-suave">Dias na escala × diária de cada um, sem comissões nem vales. Só o administrador vê.</p>
    </div>
  )
}

/** `versao`: muda quando outra parte da tela mexeu no cadastro. `financeiro` desligado: sem valores. */
export default function EscalaSemana({ hoje, financeiro, versao, onMudou, linkCostume, semana: semanaDeFora }: {
  hoje: string; financeiro: boolean; versao?: number; onMudou?: () => void
  /** onde se marcam os dias de costume, quando não é nesta mesma tela */
  linkCostume?: string
  /** a semana guardada pela tela (Prestadores: a mesma do Pagamento e do Ponto); sem isso, a grade guarda a dela */
  semana?: [string, (segunda: string) => void]
}) {
  const semanaPropria = useState(() => segundaDaSemana(hoje))
  const [segunda, setSegunda] = semanaDeFora ?? semanaPropria
  const { dados: lidos, erro, recarregar } = useCarregar(() => carregarEscalaSemana(segunda), `${segunda}|${versao ?? 0}`)
  const [aberto, setAberto] = useState<Aberto | null>(null)
  const [arrastando, setArrastando] = useState<Origem | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [aviso, setAviso] = useState<{ erro: boolean; texto: string } | null>(null)
  const sensores = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }),
  )
  const dados = lidos?.segunda === segunda ? lidos : null
  const semana = dados ? montarEscala(dados, hoje) : null
  const costume = dados ? temCostume(dados) : false

  // quem tem dia de costume entra sozinho nesta semana e na próxima
  useEffect(() => {
    puxarEscala().then((n) => { if (n > 0) recarregar() }, (e: unknown) => console.error('puxar_escala falhou', e))
  }, [recarregar])

  async function gravar(acao: () => Promise<unknown>, pronto?: (r: unknown) => string) {
    setAberto(null)
    setAviso(null)
    setOcupado(true)
    try {
      const r = await acao()
      if (pronto) setAviso({ erro: false, texto: pronto(r) })
      onMudou?.()
    } catch (e) {
      setAviso({ erro: true, texto: (e as Error).message })
    } finally {
      recarregar()
      setOcupado(false)
    }
  }
  const irPara = (s: string) => { setAberto(null); setAviso(null); setSegunda(s) }
  const naoVemNoDia = (p: PessoaEscala, data: string) => !!dados?.disponibilidade.some((x) => x.prestador_id === p.id && x.data === data && !x.vem)

  function mover(o: Origem, papel: Papel, para: Lugar) {
    if (naoVemNoDia(o.pessoa, para.data)) {
      setAberto(null)
      setAviso({ erro: true, texto: `${o.pessoa.nome} marcou que não vem em ${diaCurto(para.data)}. Se mudou, toque no nome em "Não vem".` })
      return
    }
    void gravar(() => moverEscala(o.pessoa.id, papel, para, o.vanId ? { data: o.data, vanId: o.vanId } : undefined))
  }

  function soltar({ active, over }: DragEndEvent) {
    setArrastando(null)
    const o = active.data.current as Origem | undefined
    const d = over?.data.current as Destino | undefined
    if (!o || !d || ocupado) return
    if ('vanId' in d) {
      if (d.vanId !== o.vanId || d.data !== o.data) mover(o, o.papel, d)
    } else if (d.linha === 'faltas') {
      if (d.data === o.data) void gravar(() => marcarNaoVem(o.pessoa.id, o.data, null))
    } else if (o.vanId) {
      void gravar(() => salvarEscala(o.data, o.vanId!, o.papel, null))
    }
  }

  const abrirPessoa = (origem: Origem, ancora: DOMRect) => setAberto({ tipo: 'pessoa', origem, ancora })
  const thLinha = 'sticky left-0 z-10 bg-white p-2 text-left align-top font-semibold'

  return (
    <div className="flex flex-col gap-3" aria-busy={ocupado}>
      <div className="flex flex-wrap items-center gap-2">
        <SeletorSemana semana={segunda} de={segunda} ate={somarDias(segunda, 5)} hoje={hoje} onTrocar={irPara} />
        {somarDias(segunda, 5) >= hoje && (
          <Botao variante="secundario" className="ml-auto" disabled={ocupado || !dados}
            onClick={() => gravar(() => copiarSemanaPassada(segunda), (n) => n === 0 ? 'Nada para copiar: os lugares já estão preenchidos ou a semana passada está vazia.' : `${n} ${n === 1 ? 'nome copiado' : 'nomes copiados'} da semana passada.`)}>
            Copiar a semana passada
          </Botao>
        )}
      </div>
      {(erro || aviso?.erro) && <p role="alert" className="rounded-xl bg-aviso p-3 text-erro font-semibold">{aviso?.erro ? aviso.texto : erro}</p>}
      {aviso && !aviso.erro && <p role="status" className="text-verde font-semibold">{aviso.texto}</p>}
      {!semana && !erro && <p className="text-suave">Carregando…</p>}
      {dados && !costume && (
        <p className="rounded-xl bg-aviso p-3 text-sm">
          Marque os dias de costume de cada pessoa {linkCostume ? <Link className="underline font-semibold" to={linkCostume}>em Prestadores</Link> : 'na lista abaixo'} para os nomes entrarem sozinhos na escala. Sem isso, toque no lugar vazio e escolha na lista.
        </p>
      )}

      {dados && semana && (
        <DndContext sensors={sensores} collisionDetection={pointerWithin}
          onDragStart={({ active }) => { setAberto(null); setArrastando(active.data.current as Origem) }}
          onDragCancel={() => setArrastando(null)} onDragEnd={soltar}>
          <div className="overflow-x-auto" onScroll={() => setAberto(null)}>
            <table className="w-full min-w-[58rem] table-fixed text-sm" aria-label="Escala da semana">
              <thead>
                <tr>
                  <th scope="col" className={`${thLinha} w-24`}><span className="sr-only">Van</span></th>
                  {semana.dias.map((d) => (
                    <th key={d.data} scope="col" className={`p-2 text-left align-bottom ${d.data === hoje ? 'bg-amarelo/20' : ''}`}>
                      <Link to={`/admin?dia=${d.data}`} className="no-underline text-inherit!">{diaCurto(d.data)}</Link>
                      {d.feriado && (
                        <>
                          <span className="block text-xs font-normal text-suave">{d.feriado}</span>
                          {!d.passou && (!d.folga || d.trabalha === false) && (
                            <TrabalhaFeriado rotulo={`${d.feriado}, ${diaCurto(d.data)}`} trabalha={d.trabalha} desabilitado={ocupado}
                              onTrocar={(t) => void gravar(() => definirTrabalhaFeriado(d.data, t))} />
                          )}
                        </>
                      )}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-borda border-y border-borda">
                <tr>
                  <th scope="row" className={thLinha}>Vêm hoje<span className="block text-xs font-normal text-suave">e estão sem van</span></th>
                  {semana.dias.map((d) => (
                    <Solta key={d.data} id={`livres|${d.data}`} destino={{ data: d.data, linha: 'livres' }} desligado={d.passou || !!d.folga} className="bg-creme">
                      {!d.passou && !d.folga && d.livres.map((p) => (
                        <Nome key={p.id} origem={{ pessoa: p, data: d.data, papel: papeisDaPessoa(p)[0] }} fixo={false} onAbrir={abrirPessoa} />
                      ))}
                    </Solta>
                  ))}
                </tr>
                {semana.linhas.map(({ van, celulas }) => (
                  <tr key={van.id}>
                    <th scope="row" className={thLinha}>{van.nome}</th>
                    {celulas.map((c, i) => {
                      const d = semana.dias[i]
                      const parada = d.passou || !!d.folga
                      return (
                        <Solta key={d.data} id={`${van.id}|${d.data}`} destino={{ data: d.data, vanId: van.id }} desligado={parada} className={c.incompleta ? 'bg-erro-fundo' : ''}>
                          {d.folga && c.lugares.every((l) => !l.pessoa) && <span className="p-1 text-suave" title={d.folga}>folga</span>}
                          {c.lugares.map((l) => l.pessoa ? (
                            <Nome key={l.papel} origem={{ pessoa: l.pessoa, data: d.data, vanId: van.id, papel: l.papel }} fixo={d.passou} onAbrir={abrirPessoa} />
                          ) : !parada && (
                            <button key={l.papel} type="button" aria-label={`${van.nome}, ${diaCurto(d.data)}: falta ${NOME_PAPEL[l.papel]}`}
                              onClick={(e) => setAberto({ tipo: 'lugar', data: d.data, vanId: van.id, papel: l.papel, ancora: e.currentTarget.getBoundingClientRect() })}
                              className={`min-h-11 w-full rounded-lg border border-dashed px-2 text-left text-xs font-semibold bg-white ${c.incompleta ? 'border-erro text-erro' : 'border-claro text-suave'}`}>
                              falta {NOME_PAPEL[l.papel]} ▾
                            </button>
                          ))}
                        </Solta>
                      )
                    })}
                  </tr>
                ))}
                <tr>
                  <th scope="row" className={thLinha}>Não vem</th>
                  {semana.dias.map((d) => (
                    <Solta key={d.data} id={`faltas|${d.data}`} destino={{ data: d.data, linha: 'faltas' }} desligado={d.passou} className="bg-creme">
                      {d.faltas.map(({ pessoa, motivo }) => (
                        <button key={pessoa.id} type="button" disabled={d.passou || ocupado} title="Tocar para desfazer"
                          aria-label={`${pessoa.nome} não vem em ${diaCurto(d.data)}${motivo ? ` (${motivo})` : ''}: desfazer`}
                          onClick={() => gravar(() => gravarDisponibilidade(pessoa.id, d.data, null, null), () => `${pessoa.nome} volta a vir em ${diaCurto(d.data)}.`)}
                          className="min-h-11 w-full rounded-lg border border-borda bg-white px-2 text-left text-suave leading-tight">
                          <span className="block line-through break-words">{pessoa.nome}</span>
                          {motivo && <span className="block text-xs break-words">{motivo}</span>}
                        </button>
                      ))}
                    </Solta>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
          <DragOverlay dropAnimation={null}>
            {arrastando && <div className={`rounded-lg border px-2 py-1 text-sm font-semibold shadow-lg ${corDoNome(arrastando.papel)}`}>{arrastando.pessoa.nome}</div>}
          </DragOverlay>
        </DndContext>
      )}
      {dados && (
        <p className="text-sm text-suave">
          Arraste o nome para a van ou para outro dia (quem estava no lugar troca com ele). Toque no nome para trocar, tirar ou marcar “Não vem”. A Agenda, o celular da van e a diária prevista mudam junto. Dia que já passou se corrige na Agenda.
        </p>
      )}
      {dados && financeiro && <Previsao dados={dados} />}

      {aberto && dados && (
        <Janela key={aberto.tipo === 'pessoa' ? aberto.origem.pessoa.id + aberto.origem.data : aberto.vanId + aberto.data + aberto.papel} ancora={aberto.ancora} onFechar={() => setAberto(null)}
          rotulo={aberto.tipo === 'pessoa' ? `${aberto.origem.pessoa.nome}, ${diaCurto(aberto.origem.data)}` : `Escolher ${NOME_PAPEL[aberto.papel]}, ${diaCurto(aberto.data)}`}>
          {aberto.tipo === 'lugar' ? (
            <Lista dados={dados} data={aberto.data} vanId={aberto.vanId} papel={aberto.papel}
              onEscolher={(p) => gravar(() => salvarEscala(aberto.data, aberto.vanId, aberto.papel, p.id))} />
          ) : (
            <OpcoesDaPessoa dados={dados} origem={aberto.origem}
              onVan={(vanId, papel) => mover(aberto.origem, papel, { data: aberto.origem.data, vanId })}
              onTrocar={(p) => gravar(() => salvarEscala(aberto.origem.data, aberto.origem.vanId!, aberto.origem.papel, p.id))}
              onTirar={() => gravar(() => salvarEscala(aberto.origem.data, aberto.origem.vanId!, aberto.origem.papel, null))}
              onNaoVem={(motivo) => gravar(() => marcarNaoVem(aberto.origem.pessoa.id, aberto.origem.data, motivo))} />
          )}
        </Janela>
      )}
    </div>
  )
}
