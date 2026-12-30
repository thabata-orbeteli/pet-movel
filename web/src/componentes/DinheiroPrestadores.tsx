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

/** Dois quadros (Tata 30/12): Prestadores sem NF (retirado e para quem foi) e Dinheiro em caixa (suprimentos das vans), cada um com o seu saldo, sem somar. */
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

  const semDizer = somarPartes(faltam.map((g) => ({ tipo: 'conta', descricao: '', valor: g.livre })))
  const cartao = 'rounded-xl border border-borda p-3 flex flex-col gap-3 text-sm'

  return (
    <div className="grid gap-3 lg:grid-cols-2 items-start">
      <section aria-labelledby="sec-prestadores" className={cartao}>
        <h3 id="sec-prestadores" className="font-titulo font-bold text-xl uppercase">Prestadores sem NF</h3>
        {faltam.length > 0 && (
          <div className="rounded-xl border border-amarelo bg-aviso/40 p-3 flex flex-col gap-3">
            <p className="font-semibold text-base">Para quem foi o dinheiro?</p>
            <ul className="flex flex-col gap-3" aria-label="Para quem foi o dinheiro?">
              {faltam.map((g) => (
                <li key={g.chave} className="flex flex-col gap-1">
                  <span><span className="font-semibold">{g.rotulo}</span><span className="text-suave"> · {g.semanas.length === 1 ? '1 semana' : `${g.semanas.length} semanas`}, {formatarReais(g.livre)}</span></span>
                  <div className="flex items-end gap-2">
                    <div className="grow max-w-40"><CampoDinheiro rotulo="Valor" valor={g.chave in valores ? valores[g.chave] : g.livre}
                      onChange={(v) => setValores((x) => ({ ...x, [g.chave]: v }))} /></div>
                    <Botao disabled={salvando} aria-label={`Confirmar ${g.rotulo}`} onClick={() => foi(g)}>Confirmar</Botao>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}
        {erro && <p role="alert" className="text-erro font-semibold">{erro}</p>}
        <dl>
          {d.anterior_prestadores !== 0 && <Linha t="Vindo dos meses anteriores" v={formatarReais(d.anterior_prestadores)} />}
          <Linha t="Retirado para prestadores" v={formatarReais(d.retirado)} />
          {pagamentosPorPessoa(d.pagamentos).map((p) => (
            <div key={p.ids[0]} className="flex items-center justify-between gap-3 py-1">
              <dt>{p.rotulo}
                <button type="button" className="block min-h-11 text-left underline text-suave" disabled={salvando} aria-label={`Desfazer ${p.rotulo}`}
                  onClick={() => void rodar(async () => { for (const id of p.ids) await desfazerUsoReserva(id) })}>Desfazer</button></dt>
              <dd className="whitespace-nowrap">− {formatarReais(p.valor)}</dd>
            </div>
          ))}
          <Linha forte t={d.sobra_prestadores < 0 ? 'Faltou para prestadores' : 'Sobrou dos prestadores'} v={formatarReais(Math.abs(d.sobra_prestadores))} />
        </dl>
        <p className="text-suave">
          {semDizer > 0 ? <>Falta confirmar {formatarReais(semDizer)}: esse valor ainda não saiu da conta acima. </>
            : d.sobra_prestadores > 0 && <>Fica para os prestadores do mês seguinte: na próxima retirada, tire <strong>{formatarReais(d.sobra_prestadores)}</strong> a menos para eles. </>}
          Quem não emite NF se marca em <Link to="/admin/prestadores">Prestadores</Link>.
        </p>
      </section>

      <section aria-labelledby="sec-caixa" className={cartao}>
        <h3 id="sec-caixa" className="font-titulo font-bold text-xl uppercase">Dinheiro em caixa</h3>
        <dl>
          {d.anterior_caixa !== 0 && <Linha t="Vindo dos meses anteriores" v={formatarReais(d.anterior_caixa)} />}
          <Linha t="Retirado para suprimentos" v={formatarReais(d.retirado_caixa)} />
          <Linha t="Suprimentos das vans (automático)" v={suprimentos ? `− ${formatarReais(suprimentos)}` : formatarReais(0)} />
          <Linha forte t={d.sobra_caixa < 0 ? 'Faltou retirar para suprimentos' : 'Tem em caixa'} v={formatarReais(Math.abs(d.sobra_caixa))} />
        </dl>
        {d.suprimentos.length > 0 && (
          <details>
            <summary className="min-h-11 flex items-center cursor-pointer underline">Ver os suprimentos ({d.suprimentos.length})</summary>
            <ul>{d.suprimentos.map((s) => <li key={s.id} className="flex justify-between gap-3 py-1"><span>{ddmm(s.data)} · {s.van}</span><span>{formatarReais(s.valor)}</span></li>)}</ul>
          </details>
        )}
        <p className="text-suave">
          {d.sobra_caixa > 0 ? <>Passa para o mês seguinte. Na próxima retirada, tire <strong>{formatarReais(d.sobra_caixa)}</strong> a menos para suprimentos.</>
            : d.sobra_caixa < 0 ? <>Os suprimentos passaram do que foi retirado para eles: confira as retiradas de {rotuloMes(d.mes)}.</> : 'Não sobrou nada.'}
        </p>
      </section>
    </div>
  )
}
