import { useState } from 'react'
import { Link } from 'react-router'
import type { SocioGiro } from '../dados/giro'
import { definirRetiradaExtra } from '../dados/retirada'
import { primeiroNome } from '../lib/acerto'
import { rotuloMes } from '../lib/fechamento'
import { formatarReais } from '../lib/formatos'

const soma = (...v: number[]) => v.reduce((t, x) => t + Math.round(x * 100), 0) / 100

/**
 * Quanto falta o sócio receber do mês e a escolha dele: a retirada padrão ou o resultado todo (Tata 31/12). É a mesma escolha
 * da tela Sócios: o resultado todo grava a diferença como retirada extra do mês.
 */
export default function RetiradaNoGiro({ mes, s, aoMudar }: { mes: string; s: SocioGiro; aoMudar: () => void }) {
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const nome = primeiroNome(s.nome)
  const nomeMes = rotuloMes(mes).split(' ')[0]
  const semExtra = soma(s.falta, -s.extra)
  const escolher = async (extra: number) => {
    setSalvando(true)
    setErro(null)
    try {
      await definirRetiradaExtra(s.socio_id, mes, extra)
      aoMudar()
    } catch (e) {
      setErro((e as Error).message)
    } finally {
      setSalvando(false)
    }
  }
  const partes: [string, number][] = [
    [`Retirada de ${nomeMes}`, s.direito],
    ['Resultado acima da retirada', s.extra],
    [s.saldo_anterior < 0 ? 'Pegou a mais antes' : 'Saldo dos meses anteriores', s.saldo_anterior],
    [`Contas de ${nome} pagas pela empresa`, -s.contas],
    [`${nome} já pegou`, -s.pegou],
  ]

  return (
    <section aria-label={`Retirada de ${s.nome}`} className="rounded-xl border-2 border-amarelo p-3 flex flex-col gap-2">
      <h3 className="font-titulo font-bold text-xl uppercase">Quanto falta {nome} receber</h3>
      <dl>
        {partes.filter(([, v], i) => i === 0 || v !== 0).map(([t, v]) => (
          <div key={t} className="flex justify-between gap-3 py-1">
            <dt>{t}</dt><dd className="whitespace-nowrap">{formatarReais(v)}</dd>
          </div>
        ))}
        <div className="flex justify-between gap-3 py-1 border-t border-borda font-bold">
          <dt>{s.falta < 0 ? 'Pegou a mais (desconta do mês seguinte)' : 'Falta receber'}</dt>
          <dd className="whitespace-nowrap">{formatarReais(Math.abs(s.falta))}</dd>
        </div>
      </dl>
      {(s.passa > 0 || s.extra > 0) && (
        <fieldset disabled={salvando}>
          <legend className="font-semibold">Quanto {nome} vai pegar de {nomeMes}?</legend>
          {([[`A retirada prevista (${formatarReais(s.direito)})`, 0], ...(s.passa > 0 ? [[`O resultado todo (${formatarReais(soma(s.direito, s.passa))})`, s.passa]] : [])] as [string, number][]).map(([t, extra]) => (
            <label key={t} className="flex items-center gap-3 min-h-11 py-1 border-t border-borda cursor-pointer">
              <input type="radio" name={`giro-pega-${s.socio_id}`} className="w-5 h-5 shrink-0 accent-escuro" checked={s.extra === extra}
                onChange={() => void escolher(extra)} />
              <span className="grow">{t}</span>
              <span className="whitespace-nowrap font-semibold">falta {formatarReais(Math.max(soma(semExtra, extra), 0))}</span>
            </label>
          ))}
          {s.extra > 0 && s.extra !== s.passa && (
            <p className="text-erro">Está marcada uma retirada extra de {formatarReais(s.extra)}, diferente do resultado de agora. Marque de novo.</p>
          )}
        </fieldset>
      )}
      {erro && <p role="alert" className="text-erro font-semibold">{erro}</p>}
      <p className="text-sm text-suave">É a mesma escolha de <Link className="underline" to={`/admin/retirada?mes=${mes.slice(0, 7)}`}>Sócios</Link>: mudou aqui, muda lá.</p>
    </section>
  )
}
