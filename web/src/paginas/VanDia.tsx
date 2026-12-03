import { useCallback, useEffect, useState } from 'react'
import { useSessao } from '../auth/sessao'
import { assinarDiaVan, carregarDiaVan } from '../dados/van'
import { filaDaVan, type Acao } from '../lib/fila'
import {
  andamento, contatosDoCliente, endereco, hojeSP, horaCurta, janela, linkMaps, linkWaze, paradas, petsDoAtendimento,
  quemE, unidade, type AtendimentoVan, type ContatoVan, type ListaDia,
} from '../lib/van'

const DIAS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado']
function tituloData(iso: string): string {
  const [a, m, d] = iso.split('-').map(Number)
  const dia = DIAS[new Date(Date.UTC(a, m - 1, d)).getUTCDay()]
  return `${dia[0].toUpperCase()}${dia.slice(1)}, ${d}/${m}`
}

function Cartao({ a, parada, contatos }: { a: AtendimentoVan; parada: number | undefined; contatos: ContatoVan[] }) {
  const cancelado = a.situacao === 'cancelado'
  const c = a.cliente
  const und = unidade(c)
  const jan = janela(a)
  const leva = contatosDoCliente(contatos, c.id)
  return (
    <article
      aria-label={`Atendimento de ${c.nome}`}
      className={`rounded-xl border p-4 flex flex-col gap-2 ${cancelado ? 'bg-fundo border-borda opacity-70' : 'bg-white border-borda'}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className={cancelado ? 'line-through' : ''}>
          {parada !== undefined && <p className="text-xs font-bold uppercase text-suave">Parada {parada}</p>}
          <h2 className="font-titulo font-bold text-xl leading-tight">
            {c.condominio ? `${c.condominio.nome} · ${c.nome}` : c.nome}
          </h2>
          {und && <p className="text-sm">{und}</p>}
        </div>
        <span className={`text-sm font-bold whitespace-nowrap ${cancelado ? 'text-erro' : 'text-suave'}`}>{andamento(a)}</span>
      </div>

      {!cancelado && (
        <>
          <p className="text-sm">{endereco(c) || 'Endereço não cadastrado'}</p>
          <div className="flex gap-2">
            <a className="min-h-11 px-4 inline-flex items-center rounded-lg border border-escuro font-bold" href={linkWaze(c)} target="_blank" rel="noopener">Waze</a>
            <a className="min-h-11 px-4 inline-flex items-center rounded-lg border border-escuro font-bold" href={linkMaps(c)} target="_blank" rel="noopener">Maps</a>
          </div>
          {(jan || c.restricao_horario) && (
            <p className="text-sm"><strong>Horário:</strong> {[jan, c.restricao_horario].filter(Boolean).join(' · ')}</p>
          )}
          {c.recado_equipe && <p className="text-sm"><strong>Recado:</strong> {c.recado_equipe}</p>}
          <p className="text-sm">
            <strong>Leva e busca:</strong>{' '}
            {leva.length ? leva.map((p) => [p.nome, quemE(p.quem_e)].filter(Boolean).join(' · ')).join('; ') : 'ninguém cadastrado'}
          </p>
          <ul className="flex flex-col gap-2">
            {petsDoAtendimento(a).map((p) => (
              <li key={p.petId} className="rounded-lg bg-fundo p-2">
                <p className="font-bold">{[p.nome, p.raca].filter(Boolean).join(' · ')}</p>
                <p className="text-sm">Fazer: {p.servicos.join(', ').toLocaleLowerCase('pt-BR')}</p>
                {p.observacoes && <p className="text-sm text-suave">{p.observacoes}</p>}
              </li>
            ))}
          </ul>
        </>
      )}
    </article>
  )
}

export default function VanDia() {
  const { usuario } = useSessao()
  const vanId = usuario?.van_id ?? null
  const [data] = useState(() => hojeSP())
  const [lista, setLista] = useState<ListaDia | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [pendentes, setPendentes] = useState<Acao[]>([])

  const carregar = useCallback(async () => {
    if (!vanId) return
    try {
      setLista(await carregarDiaVan(vanId, data))
      setErro(null)
    } catch (e) {
      setErro((e as Error).message || 'Não foi possível abrir a lista do dia.')
    }
  }, [vanId, data])

  useEffect(() => {
    void carregar()
    if (!vanId) return
    const parar = assinarDiaVan(vanId, data, () => void carregar())
    const voltou = () => void carregar()
    window.addEventListener('online', voltou)
    return () => { parar(); window.removeEventListener('online', voltou) }
  }, [carregar, vanId, data])

  useEffect(() => {
    const fila = filaDaVan()
    if (!fila) return
    const parar = fila.aoMudar(setPendentes)
    void fila.listar().then(setPendentes)
    const desligar = fila.ligar()
    return () => { parar(); desligar() }
  }, [])

  if (!vanId) return <main className="p-4"><p>Este login não está ligado a uma van. Fale com o Carlos.</p></main>

  const at = lista?.atendimentos ?? []
  const nParada = paradas(at)
  const ativos = at.filter((a) => a.situacao !== 'cancelado')
  const feitos = ativos.filter((a) => a.situacao === 'finalizado').length
  const comErro = pendentes.filter((p) => p.situacao === 'erro').length

  return (
    <main className="p-4 flex flex-col gap-3 max-w-xl w-full mx-auto">
      <div>
        <h1 className="font-titulo font-bold text-2xl uppercase">Atendimentos de hoje</h1>
        <p className="text-sm text-suave">{tituloData(data)}{lista ? ` · ${feitos} de ${ativos.length} finalizados` : ''}</p>
      </div>

      {lista?.semSinal && (
        <p role="status" className="rounded-lg bg-aviso p-3 text-sm font-bold">
          Sem sinal · mostrando a lista guardada às {horaCurta(lista.guardadaEm)}
        </p>
      )}
      {pendentes.length > 0 && (
        <p role="status" className="rounded-lg bg-fundo border border-borda p-3 text-sm">
          {pendentes.length === 1 ? '1 ação a enviar' : `${pendentes.length} ações a enviar`}
          {comErro > 0 && <strong className="text-erro"> · {comErro} com problema</strong>}
        </p>
      )}
      {erro && !lista && <p role="alert" className="text-erro">{erro}</p>}
      {lista && at.length === 0 && <p>Nenhum atendimento hoje.</p>}

      {at.map((a) => <Cartao key={a.id} a={a} parada={nParada.get(a.id)} contatos={lista?.contatos ?? []} />)}
    </main>
  )
}
