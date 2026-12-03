import { useCallback, useEffect, useState } from 'react'
import Botao from '../componentes/Botao'
import CampoDinheiro from '../componentes/CampoDinheiro'
import { carregarCaixasDoDia, fecharCaixa, linkFoto, type CaixaAdmin } from '../dados/caixa'
import { saldo } from '../lib/caixa'
import { formatarReais } from '../lib/formatos'
import { hojeSP, horaCurta } from '../lib/van'

function CaixaDaVan({ c, aoMudar }: { c: CaixaAdmin; aoMudar: () => void }) {
  const [contado, setContado] = useState<number | null>(null)
  const [reposicao, setReposicao] = useState<number | null>(null)
  const [obs, setObs] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [fechando, setFechando] = useState(false)

  if (!c.caixa) {
    return (
      <section aria-label={c.vanNome} className="rounded-2xl border border-borda bg-white p-4">
        <h2 className="text-xl font-bold">{c.vanNome}</h2>
        <p className="text-suave">Caixa não aberto neste dia.</p>
      </section>
    )
  }
  const cx = c.caixa
  const calculado = saldo(cx.saldo_inicial, c.movimentos)
  const soma = (t: string) => c.movimentos.filter((m) => m.tipo === t).reduce((s, m) => s + m.valor, 0)

  async function verFoto(caminho: string) {
    try {
      window.open(await linkFoto(caminho), '_blank', 'noopener')
    } catch (e) {
      setErro((e as Error).message)
    }
  }

  async function fechar() {
    if (contado === null) { setErro('Digite o dinheiro contado.'); return }
    setErro(null)
    try {
      await fecharCaixa(cx.id, contado, reposicao ?? 0, obs.trim() || null)
      setFechando(false)
      aoMudar()
    } catch (e) {
      setErro((e as Error).message)
    }
  }

  return (
    <section aria-label={c.vanNome} className="rounded-2xl border border-borda bg-white p-4 flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-xl font-bold">{c.vanNome}</h2>
        <p className="font-bold">Saldo calculado: {formatarReais(calculado)}</p>
      </div>
      <p className="text-sm text-suave">
        Emergência {formatarReais(cx.saldo_inicial)} · recebido {formatarReais(soma('recebimento'))} · gasto {formatarReais(soma('gasto'))} · vales {formatarReais(soma('vale'))}
      </p>
      <ul className="flex flex-col divide-y divide-borda">
        {c.movimentos.map((m) => (
          <li key={m.id} className="py-2 flex items-center justify-between gap-2">
            <div>
              <p>{m.descricao}</p>
              <p className="text-sm text-suave">{horaCurta(m.hora)}</p>
            </div>
            <div className="flex items-center gap-2">
              {m.foto && <Botao variante="secundario" className="text-sm" onClick={() => void verFoto(m.foto!)}>Ver cupom</Botao>}
              <span className={`font-bold whitespace-nowrap ${m.tipo === 'recebimento' ? '' : 'text-erro'}`}>
                {m.tipo === 'recebimento' ? '+' : '−'} {formatarReais(m.valor)}
              </span>
            </div>
          </li>
        ))}
        {c.movimentos.length === 0 && <li className="py-2 text-suave">Nenhum movimento.</li>}
      </ul>

      {cx.fechado_em ? (
        <p role="status" className="rounded-xl bg-[#e9f4ee] p-3 text-[#165d3a] font-semibold">
          Fechado · contado {formatarReais(cx.saldo_conferido ?? 0)}
          {cx.saldo_calculado !== null && cx.saldo_conferido !== null && cx.saldo_calculado !== cx.saldo_conferido
            ? ` (diferença de ${formatarReais(cx.saldo_conferido - cx.saldo_calculado)})` : ''}
          {cx.reposicao ? ` · repôs ${formatarReais(cx.reposicao)}` : ''}
          {cx.observacao ? ` · ${cx.observacao}` : ''}
        </p>
      ) : fechando ? (
        <div className="flex flex-col gap-2 border-t border-borda pt-3">
          <CampoDinheiro rotulo="Dinheiro contado" valor={contado} onChange={setContado} />
          <CampoDinheiro rotulo="Reposição da emergência" valor={reposicao} onChange={setReposicao} />
          <label className="flex flex-col gap-1">
            <span className="font-semibold">Observação</span>
            <input className="campo" value={obs} onChange={(e) => setObs(e.target.value)} />
          </label>
          {contado !== null && contado !== calculado && (
            <p className="text-sm font-semibold text-erro">Diferença de {formatarReais(contado - calculado)} em relação ao calculado.</p>
          )}
          <div className="flex gap-2">
            <Botao onClick={() => void fechar()}>Fechar o caixa do dia</Botao>
            <Botao variante="secundario" onClick={() => setFechando(false)}>Voltar</Botao>
          </div>
        </div>
      ) : (
        <Botao className="self-start" onClick={() => { setContado(calculado); setFechando(true) }}>Conferir e fechar</Botao>
      )}
      {erro && <p role="alert" className="text-erro">{erro}</p>}
    </section>
  )
}

export default function CaixasDoDia() {
  const [data, setData] = useState(() => hojeSP())
  const [caixas, setCaixas] = useState<CaixaAdmin[] | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const carregar = useCallback(async () => {
    try {
      setCaixas(await carregarCaixasDoDia(data))
      setErro(null)
    } catch (e) {
      setErro((e as Error).message)
    }
  }, [data])
  useEffect(() => { void carregar() }, [carregar])

  return (
    <main className="p-4 sm:p-6 flex flex-col gap-4 max-w-3xl w-full mx-auto">
      <div className="flex flex-wrap items-end gap-3">
        <h1 className="text-3xl font-bold">Caixas do dia</h1>
        <label className="flex flex-col gap-1">
          <span className="text-sm">Dia</span>
          <input type="date" className="campo" value={data} onChange={(e) => e.target.value && setData(e.target.value)} />
        </label>
      </div>
      {erro && <p role="alert" className="text-erro font-semibold">{erro}</p>}
      {caixas?.map((c) => <CaixaDaVan key={c.vanId} c={c} aoMudar={() => void carregar()} />)}
    </main>
  )
}
