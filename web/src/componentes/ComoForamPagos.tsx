import { Link } from 'react-router'
import { formatarReais } from '../lib/formatos'
import { totalPagoComo, totaisForma, type FormaPrestador } from '../lib/formaPrestador'

const reais = (v: number) => (v ? formatarReais(v) : '—')

/** Quem recebeu em dinheiro e quem recebeu por Pix no mês, pelo dia do pagamento (Tata 30/12). */
export default function ComoForamPagos({ linhas, mes }: { linhas: FormaPrestador[]; mes: string }) {
  if (!linhas.length) return <p className="text-suave">Nenhum pagamento neste mês.</p>
  const td = 'py-2 pr-3 text-right whitespace-nowrap'
  const t = totaisForma(linhas)
  const celulas = (x: Omit<FormaPrestador, 'prestador_id' | 'nome'>) => (
    <>
      <td className={td}>{reais(x.dinheiro)}</td>
      <td className={td}>{reais(x.pix)}</td>
      <td className={td}>{reais(x.vale_caixa)}</td>
      <td className={td}>{reais(x.vale_carlos)}</td>
      <td className={`${td} ${x.falta_dizer ? 'text-erro font-semibold' : ''}`}>{reais(x.falta_dizer)}</td>
      <td className={`${td} font-bold`}>{formatarReais(totalPagoComo(x))}</td>
    </>
  )
  return (
    <>
      <div className="overflow-x-auto">
        <table className="w-full text-sm" aria-label="Como cada um foi pago">
          <thead>
            <tr className="text-left border-b border-borda">
              <th className="py-2 pr-3">Prestador</th>
              {['Dinheiro', 'Pix', 'Vale do caixa (dinheiro)', 'Vale do Carlos', 'A confirmar', 'Total pago'].map((c) => (
                <th key={c} className="py-2 pr-3 text-right">{c}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {linhas.map((l) => (
              <tr key={l.prestador_id} className="border-b border-borda"><th scope="row" className="py-2 pr-3 text-left">{l.nome}</th>{celulas(l)}</tr>
            ))}
            <tr className="font-bold"><th scope="row" className="py-2 pr-3 text-left">Total</th>{celulas(t)}</tr>
          </tbody>
        </table>
      </div>
      <p className="text-sm text-suave">
        Pelo dia em que foi pago. Quem emite NF conta como Pix; quem não emite conta como dinheiro depois de confirmado.
        {t.falta_dizer > 0 && <> Confirme em <Link className="underline" to={`/admin/retirada?mes=${mes.slice(0, 7)}`}>Retirada dos sócios › Prestadores sem NF</Link>.</>}
      </p>
    </>
  )
}
