import { useState } from 'react'
import { Link } from 'react-router'
import Botao from './Botao'
import CampoDinheiro from './CampoDinheiro'
import { desfazerUsoReserva, usarReserva } from '../dados/retirada'
import { rotuloMes } from '../lib/fechamento'
import { formatarReais } from '../lib/formatos'
import { hojeISO } from '../lib/pets'
import { dividirPelasSemanas, pagamentosPorPessoa, prestadoresDoMes, somarPartes, type DinheiroPrestadores as Dinheiro, type PrestadorMes } from '../lib/retirada'

const ddmm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`
const ultimoDia = (mes: string) => new Date(Date.UTC(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)), 0)).toISOString().slice(0, 10)

function Linha({ t, v, forte }: { t: string; v: string; forte?: boolean }) {
  return (
    <div className={`flex justify-between gap-3 py-2 ${forte ? 'font-bold text-base border-t border-borda' : ''}`}>
      <dt>{t}</dt><dd className="whitespace-nowrap">{v}</dd>
    </div>
  )
}

/** Dinheiro que o sócio retira para prestadores sem NF: para quem foi, suprimentos das vans e o que sobrou (Tata 30/12). */
export default function DinheiroPrestadores({ d, socios, aoMudar }: {
  d: Dinheiro; socios: { socio_id: string; ativo: boolean }[]; aoMudar: () => void
}) {
  const [valores, setValores] = useState<Record<string, number | null>>({})
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const faltam = prestadoresDoMes(d.faltam)
  const suprimentos = somarPartes(d.suprimentos.map((s) => ({ tipo: 'conta', descricao: '', valor: s.valor })))
  if (!d.desde && !faltam.length) return null

  const rodar = async (f: () => Promise<void>) => {
    setSalvando(true)
    setErro(null)
    try {
      await f()
    } catch (e) {
      setErro((e as Error).message)
    } finally {
      setSalvando(false)
      aoMudar()
    }
  }
  const foi = (g: PrestadorMes) => {
    const valor = g.chave in valores ? valores[g.chave] : g.livre
    const socio = d.socio_id ?? socios.find((s) => s.ativo)?.socio_id
    if (!socio) { setErro('Cadastre o sócio em Configurações › Empresa › Sócios.'); return }
    if (!valor || valor <= 0) { setErro(`Digite quanto foi para ${g.rotulo}.`); return }
    if (valor > g.livre) { setErro(`${g.rotulo} tem ${formatarReais(g.livre)} em semanas pagas.`); return }
    const hoje = hojeISO()
    const data = hoje.slice(0, 7) === d.mes.slice(0, 7) ? hoje : ultimoDia(d.mes)
    void rodar(async () => {
      for (const p of dividirPelasSemanas(g, valor)) await usarReserva(socio, data, p)
      setValores((v) => Object.fromEntries(Object.entries(v).filter(([k]) => k !== g.chave)))
    })
  }

  return (
    <section aria-labelledby="sec-dinheiro" className="rounded-xl border border-borda p-3 flex flex-col gap-3 text-sm">
      <h3 id="sec-dinheiro" className="font-titulo font-bold text-xl uppercase">Dinheiro para prestadores sem NF</h3>
      {faltam.length > 0 && (
        <div className="rounded-xl border border-amarelo bg-aviso/40 p-3 flex flex-col gap-3">
          <p className="font-semibold text-base">Para quem foi o dinheiro?</p>
          <ul className="flex flex-col gap-3" aria-label="Para quem foi o dinheiro?">
            {faltam.map((g) => (
              <li key={g.chave} className="flex flex-wrap items-end gap-2">
                <span className="grow min-w-40 pb-1">
                  <span className="block font-semibold">{g.rotulo}</span>
                  <span className="block text-suave">{g.semanas.length === 1 ? '1 semana paga' : `${g.semanas.length} semanas pagas`}: {formatarReais(g.livre)}</span>
                </span>
                <div className="w-36"><CampoDinheiro rotulo="Valor" valor={g.chave in valores ? valores[g.chave] : g.livre}
                  onChange={(v) => setValores((x) => ({ ...x, [g.chave]: v }))} /></div>
                <Botao disabled={salvando} aria-label={`Foi para ${g.rotulo}`} onClick={() => foi(g)}>Foi para esta pessoa</Botao>
              </li>
            ))}
          </ul>
        </div>
      )}
      {erro && <p role="alert" className="text-erro font-semibold">{erro}</p>}
      <dl>
        {d.saldo_anterior !== 0 && <Linha t={d.saldo_anterior > 0 ? 'Sobrou dos meses anteriores' : 'Faltou nos meses anteriores'} v={formatarReais(d.saldo_anterior)} />}
        <Linha t="Retirado em dinheiro no mês" v={formatarReais(d.retirado)} />
        {pagamentosPorPessoa(d.pagamentos).map((p) => (
          <div key={p.ids[0]} className="flex flex-wrap items-center justify-between gap-x-3 py-1">
            <dt className="grow">{p.rotulo}</dt>
            <dd className="flex items-center gap-3 whitespace-nowrap">− {formatarReais(p.valor)}
              <Botao variante="discreto" disabled={salvando} aria-label={`Desfazer ${p.rotulo}`} onClick={() => void rodar(async () => { for (const id of p.ids) await desfazerUsoReserva(id) })}>Desfazer</Botao></dd>
          </div>
        ))}
        {d.suprimentos.length > 0 && <Linha t="Suprimento do caixa das vans (automático)" v={`− ${formatarReais(suprimentos)}`} />}
        <Linha forte t={d.sobra < 0 ? 'Faltou dinheiro' : 'Sobrou em dinheiro'} v={formatarReais(Math.abs(d.sobra))} />
      </dl>
      {d.suprimentos.length > 0 && (
        <details>
          <summary className="min-h-11 flex items-center cursor-pointer underline">Ver os suprimentos ({d.suprimentos.length})</summary>
          <ul>{d.suprimentos.map((s) => <li key={s.id} className="flex justify-between gap-3 py-1"><span>{ddmm(s.data)} · {s.van}</span><span>{formatarReais(s.valor)}</span></li>)}</ul>
        </details>
      )}
      <p className="text-suave">
        {d.sobra > 0 && faltam.length > 0 && <>A sobra ainda muda: falta dizer para quem foi o dinheiro. </>}
        {d.sobra > 0 && faltam.length === 0 && <>O que sobrou é da empresa e já conta no giro. Na próxima retirada, tire <strong>{formatarReais(d.sobra)}</strong> a menos. </>}
        {d.sobra < 0 && <>Saiu mais do que foi retirado para isto{d.desde ? '' : ' (nenhuma retirada com este dinheiro ainda)'}: confira a retirada de {rotuloMes(d.mes)}. </>}
        Quem não emite NF se marca no cadastro, em <Link to="/admin/prestadores">Prestadores</Link>.
      </p>
    </section>
  )
}
