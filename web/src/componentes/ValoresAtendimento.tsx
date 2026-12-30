import { useEffect, useState } from 'react'
import { listarPetsCliente, listarServicosAtivos } from '../dados/planejamento'
import { guardarPrecoPet } from '../dados/precos'
import { ajustarValor, corrigirServicos } from '../dados/valores'
import { formatarReais } from '../lib/formatos'
import { mostraG, type Porte } from '../lib/pets'
import { resumirValores, type ValorItem } from '../lib/valores'
import type { ItemDia, Situacao } from '../lib/planejamento'
import Botao from './Botao'
import CampoDinheiro from './CampoDinheiro'
import ListaBusca from './ListaBusca'

const ETIQUETA = 'text-xs font-semibold px-2 py-0.5 rounded-full'

export type AtendimentoValores = {
  id: string
  data: string
  situacao: Situacao
  cliente: { id: string }
  itens: ItemDia[]
}

/** Etiquetas do card: valor previsto ou gravado, "ajustado" e "sem preço". Só nas telas do Carlos. */
export function EtiquetasValor({ valores }: { valores: ValorItem[] | undefined }) {
  const r = resumirValores(valores)
  if (!r) return null
  return (
    <>
      <span className={`${ETIQUETA} bg-white border border-borda`}>{r.texto}</span>
      {r.ajustado && <span className={`${ETIQUETA} bg-aviso text-amarelo-escuro`}>ajustado</span>}
      {r.semPreco > 0 && <span className={`${ETIQUETA} bg-erro-fundo text-erro`}>{r.semPreco} sem preço</span>}
    </>
  )
}

/** Ajustar o valor de um serviço já gravado ou preencher o "sem preço" (motivo obrigatório). */
function Ajuste({ item, proximas, onFeito, onVoltar }: {
  item: ValorItem
  /** cliente, pet e serviço do item: "Usar este valor nas próximas vezes" grava o preço próprio (16/12) */
  proximas?: { pet: string; servico: string; data: string }
  onFeito: () => void
  onVoltar: () => void
}) {
  const semPreco = item.valor == null
  const [valor, setValor] = useState<number | null>(item.valor)
  // Thábata 16/12: o valor alterado já fica para as próximas vezes, sem caixa nem pergunta
  const guardar = true
  const [motivo, setMotivo] = useState(semPreco ? 'Sem preço cadastrado' : '')
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  // mesmo valor de hoje: só grava para as próximas vezes. Motivo é opcional (o Carlos é o dono; Thábata 16/12)
  const soProximas = !semPreco && valor === item.valor && !!proximas && guardar
  // ainda não finalizado (Thábata 17/12: mudar o valor já ao agendar): não há valor gravado do dia; o valor novo
  // vira o preço do pet a partir do dia do atendimento e o previsto já sai com ele
  const previsto = !item.gravado
  const pode = valor != null && !Number.isNaN(valor) && !salvando
  async function salvar() {
    if (!pode || valor == null) return
    setSalvando(true)
    try {
      if (!previsto && (!soProximas || motivo.trim())) await ajustarValor(item.atendimento_item_id, valor, motivo.trim() || 'Valor alterado')
      // 130002: vira o preço do pet a partir do dia deste atendimento
      if (proximas && guardar) await guardarPrecoPet(proximas.pet, proximas.servico, valor, proximas.data)
      onFeito()
    } catch (e) {
      setErro((e as Error).message)
      setSalvando(false)
    }
  }
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-borda bg-white p-3">
      <CampoDinheiro rotulo={semPreco ? 'Valor do serviço' : 'Novo valor'} valor={valor} onChange={setValor} />
      {!previsto && (
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-semibold">Motivo do ajuste (opcional)</span>
          <input className="campo" value={motivo} onChange={(e) => setMotivo(e.target.value)} />
        </label>
      )}
      {proximas && guardar && <p className="text-xs text-suave">O valor novo vira o preço deste pet a partir deste dia.</p>}
      {erro && <p role="alert" className="text-sm text-erro">{erro}</p>}
      <div className="flex gap-1">
        <Botao disabled={!pode} onClick={() => void salvar()}>Salvar valor</Botao>
        <Botao variante="voltar" onClick={onVoltar}>Voltar</Botao>
      </div>
    </div>
  )
}

/** "Corrigir serviços" de um atendimento finalizado: o que foi feito, serviço a mais, G e motivo. */
function Correcao({ a, onFeito, onVoltar }: { a: AtendimentoValores; onFeito: () => void; onVoltar: () => void }) {
  const [feitos, setFeitos] = useState(() => new Set(a.itens.filter((i) => i.feito !== false).map((i) => i.id)))
  const [g, setG] = useState(() => new Set(a.itens.filter((i) => i.g).map((i) => i.pet.id)))
  const [aMais, setAMais] = useState<{ pet_id: string; servico_id: string; texto: string }[]>([])
  const [opcoes, setOpcoes] = useState<{ pets: { id: string; nome: string; raca?: { porte_padrao: Porte | null } | null }[]; servicos: { id: string; nome: string }[] } | null>(null)
  const [pet, setPet] = useState<string | null>(null)
  const [servico, setServico] = useState<string | null>(null)
  const [motivo, setMotivo] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)

  const pets = [...new Map(a.itens.map((i) => [i.pet.id, i.pet.nome])).entries()]
  const petsAtendidos = new Set([...a.itens.filter((i) => feitos.has(i.id)).map((i) => i.pet.id), ...aMais.map((x) => x.pet_id)])
  // raça porte P não tem G (Tata 30/12)
  const temG = (id: string) => mostraG(a.itens.find((i) => i.pet.id === id)?.pet.raca ?? opcoes?.pets.find((p) => p.id === id)?.raca,
    a.itens.some((i) => i.pet.id === id && i.g))
  const pode = (feitos.size > 0 || aMais.length > 0) && !salvando // motivo opcional (Thábata 16/12)

  function alternar<T>(s: Set<T>, v: T) {
    const n = new Set(s)
    if (n.has(v)) n.delete(v)
    else n.add(v)
    return n
  }
  async function abrirAMais() {
    try {
      const [p, s] = await Promise.all([listarPetsCliente(a.cliente.id), listarServicosAtivos()])
      setOpcoes({ pets: p, servicos: s })
    } catch (e) {
      setErro((e as Error).message)
    }
  }
  function incluir() {
    if (!pet || !servico || !opcoes) return
    const existente = a.itens.find((i) => i.pet.id === pet && i.servico.id === servico)
    if (existente) setFeitos((f) => new Set(f).add(existente.id))
    else if (!aMais.some((x) => x.pet_id === pet && x.servico_id === servico)) {
      const texto = `${opcoes.pets.find((x) => x.id === pet)?.nome ?? ''} · ${opcoes.servicos.find((x) => x.id === servico)?.nome ?? ''}`
      setAMais((l) => [...l, { pet_id: pet, servico_id: servico, texto }])
    }
    setServico(null)
  }
  async function salvar() {
    if (!pode) return
    setSalvando(true)
    try {
      await corrigirServicos(a.id, [...feitos], aMais.map(({ pet_id, servico_id }) => ({ pet_id, servico_id })),
        [...g].filter((p) => petsAtendidos.has(p)), motivo.trim() || 'Serviços corrigidos')
      onFeito()
    } catch (e) {
      setErro((e as Error).message)
      setSalvando(false)
    }
  }

  return (
    <fieldset className="flex min-w-0 flex-col gap-2 rounded-xl border border-borda bg-white p-3">
      <legend className="float-left text-sm font-semibold">Corrigir serviços: o que foi feito?</legend>
      {a.itens.map((i) => (
        <label key={i.id} className="min-h-11 flex items-center gap-2 text-sm">
          <input type="checkbox" className="size-5 shrink-0" checked={feitos.has(i.id)} onChange={() => setFeitos((f) => alternar(f, i.id))} />
          {i.pet.nome} · {i.servico.nome}
        </label>
      ))}
      {aMais.map((x) => (
        <p key={`${x.pet_id}-${x.servico_id}`} className="min-h-11 flex items-center gap-2 text-sm">
          <span className="font-semibold">+ {x.texto}</span>
          <Botao variante="discreto" aria-label={`Tirar ${x.texto}`}
            onClick={() => setAMais((l) => l.filter((y) => y !== x))}>Tirar</Botao>
        </p>
      ))}
      {opcoes ? (
        <div className="flex flex-col gap-1">
          <ListaBusca rotulo="Pet" opcoes={opcoes.pets.map((p) => ({ valor: p.id, rotulo: p.nome }))} valor={pet} onChange={setPet} />
          <ListaBusca rotulo="Serviço feito a mais" opcoes={opcoes.servicos.map((s) => ({ valor: s.id, rotulo: s.nome }))}
            valor={servico} onChange={setServico} />
          <Botao variante="discreto" className="self-start" disabled={!pet || !servico} onClick={incluir}>Incluir serviço</Botao>
        </div>
      ) : (
        <Botao variante="discreto" className="self-start" onClick={() => void abrirAMais()}>+ Serviço feito a mais</Botao>
      )}
      {pets.filter(([id]) => petsAtendidos.has(id) && temG(id)).map(([id, nome]) => (
        <label key={id} className="min-h-11 flex items-center gap-2 text-sm">
          <input type="checkbox" className="size-5" checked={g.has(id)} onChange={() => setG((s) => alternar(s, id))} />
          {nome}: G
        </label>
      ))}
      <label className="flex flex-col gap-1 text-sm">
        <span className="font-semibold">Motivo da correção (opcional)</span>
        <input className="campo" value={motivo} onChange={(e) => setMotivo(e.target.value)} />
      </label>
      {erro && <p role="alert" className="text-sm text-erro">{erro}</p>}
      <div className="flex gap-1">
        <Botao disabled={!pode} onClick={() => void salvar()}>Salvar</Botao>
        <Botao variante="voltar" onClick={onVoltar}>Voltar</Botao>
      </div>
    </fieldset>
  )
}

/**
 * Valores de um atendimento, serviço a serviço (previsto antes de finalizar, gravado depois), com
 * "Ajustar valor", preencher o "sem preço" e "Corrigir serviços". Só nas telas do Carlos.
 */
export default function ValoresAtendimento({ a, valores, onMudou, onAberto }: {
  a: AtendimentoValores
  valores: ValorItem[] | undefined
  onMudou: () => void
  /** Avisa quando abre ou fecha um formulário (o card da Agenda esconde os outros botões). */
  onAberto?: (aberto: boolean) => void
}) {
  const [ajustando, setAjustando] = useState<string | null>(null)
  const [corrigindo, setCorrigindo] = useState(false)
  const aberto = !!ajustando || corrigindo
  useEffect(() => {
    onAberto?.(aberto)
    return () => onAberto?.(false)
  }, [aberto, onAberto])
  if (a.situacao === 'cancelado') return null
  const resumo = resumirValores(valores)
  const nomeItem = (id: string) => {
    const i = a.itens.find((x) => x.id === id)
    return i ? `${i.pet.nome} · ${i.servico.nome}` : 'Serviço'
  }
  const proximasDe = (id: string) => {
    const i = a.itens.find((x) => x.id === id)
    return i ? { pet: i.pet.id, servico: i.servico.id, data: a.data } : undefined
  }

  return (
    <div className="flex flex-col gap-1" aria-label="Valores">
      {resumo && (
        <ul className="list-none m-0 p-0 flex flex-col gap-1 text-sm">
          {valores!.map((v) => (
            <li key={v.atendimento_item_id} className="flex flex-col gap-1">
              <div className="flex flex-wrap items-center gap-1">
                <span className="flex-1 min-w-24">{nomeItem(v.atendimento_item_id)}</span>
                {v.valor == null
                  ? <span className={`${ETIQUETA} bg-erro-fundo text-erro`}>sem preço</span>
                  : <span className="font-semibold">{formatarReais(v.valor)}</span>}
                {v.ajustado && (
                  <span className={`${ETIQUETA} bg-aviso text-amarelo-escuro`} title={v.motivo ?? undefined}>ajustado</span>
                )}
                {!ajustando && !corrigindo && (
                  <Botao variante="discreto" onClick={() => setAjustando(v.atendimento_item_id)}>
                    {v.valor == null ? 'Preencher valor' : 'Alterar valor'}
                  </Botao>
                )}
              </div>
              {v.ajustado && v.motivo && (
                <span className="text-xs text-suave">
                  Ajustado{v.valor_original != null ? ` (era ${formatarReais(v.valor_original)})` : ''}: {v.motivo}
                </span>
              )}
              {ajustando === v.atendimento_item_id && (
                <Ajuste item={v} proximas={proximasDe(v.atendimento_item_id)} onVoltar={() => setAjustando(null)} onFeito={() => { setAjustando(null); onMudou() }} />
              )}
            </li>
          ))}
          <li className="font-semibold">
            {resumo.gravado ? 'Total' : 'Previsto'}: {formatarReais(resumo.total)}
            {resumo.semPreco > 0 && <span className="text-erro"> (+ {resumo.semPreco} sem preço)</span>}
          </li>
        </ul>
      )}
      {a.situacao === 'finalizado' && (
        corrigindo ? (
          <Correcao a={a} onVoltar={() => setCorrigindo(false)} onFeito={() => { setCorrigindo(false); onMudou() }} />
        ) : !ajustando && (
          <Botao variante="secundario" onClick={() => setCorrigindo(true)}>Corrigir serviços</Botao>
        )
      )}
    </div>
  )
}
