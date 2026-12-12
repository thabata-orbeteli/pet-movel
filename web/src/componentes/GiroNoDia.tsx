import { useState } from 'react'
import Botao from './Botao'
import CampoDinheiro from './CampoDinheiro'
import { carregarGiroNoDia, type GiroNoDia as Giro } from '../dados/giro'
import { formatarReais } from '../lib/formatos'
import { hojeSP } from '../lib/van'

const reais = (v: number | null) => (v == null ? '—' : formatarReais(v))
const dia = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`

/** Giro num dia escolhido (U30, D-155): para a venda da empresa. Nada fica gravado. */
export default function GiroNoDia() {
  const [data, setData] = useState(hojeSP())
  const [saldo, setSaldo] = useState<number | null>(null)
  const [g, setG] = useState<Giro | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)

  const calcular = async () => {
    setOcupado(true)
    setErro(null)
    try {
      setG(await carregarGiroNoDia(data, saldo))
    } catch (e) {
      setErro((e as Error).message)
      setG(null)
    } finally {
      setOcupado(false)
    }
  }

  const p = g?.a_pagar
  return (
    <section aria-labelledby="sec-giro-dia" className="rounded-xl border border-borda p-3 flex flex-col gap-3">
      <h3 id="sec-giro-dia" className="font-titulo font-bold text-xl uppercase">Giro num dia (ex.: dia da venda)</h3>
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1">
          <span className="font-semibold">Dia</span>
          <input type="date" className="campo" value={data} max={hojeSP()} onChange={(e) => { setData(e.target.value); setG(null) }} />
        </label>
        <div className="w-56">
          <CampoDinheiro rotulo="Saldo da conta nesse dia (sem extrato importado)" valor={saldo} onChange={(v) => { setSaldo(v); setG(null) }} aceitaNegativo />
        </div>
        <Botao onClick={() => void calcular()} disabled={ocupado || !data}>Calcular</Botao>
      </div>
      {erro && <p role="alert" className="text-erro font-semibold">{erro}</p>}
      {g && p && (
        <>
          <table className="w-full text-left">
            <caption className="text-left font-semibold pb-1">Giro no fim do dia {dia(g.data)}</caption>
            <tbody>
              {([
                ['', g.saldo_extrato ? `Saldo da conta (saldo do extrato de ${dia(g.saldo_extrato.data).slice(0, 5)})` : 'Saldo da conta', g.saldo_conta],
                ['+', 'Dinheiro no caixa das vans', g.caixa_vans],
                ['+', 'A receber dos clientes', g.a_receber],
                ['−', 'Contas não pagas', p.contas],
                ['−', 'Fatura do cartão não paga', p.cartao],
                ['−', 'Semanas de prestadores em aberto', p.prestadores],
                ['−', 'Multas em aberto', p.multas],
                ['−', 'Reservas de férias dos prestadores', p.reservas],
                ['−', 'Crédito de clientes (pagaram a mais)', p.credito_clientes],
              ] as const).map(([s, t, v]) => (
                <tr key={t} className="border-b border-borda">
                  <td className="py-2 pr-3">{s} {t}</td>
                  <td className="py-2 pr-3 text-right">{reais(v)}</td>
                </tr>
              ))}
              <tr className="font-bold">
                <td className="py-2 pr-3">= Giro (o que é do dono nesse dia)</td>
                <td className="py-2 pr-3 text-right">{g.giro == null ? 'digite o saldo da conta' : reais(g.giro)}</td>
              </tr>
            </tbody>
          </table>
          <p className="text-sm text-suave">
            A receber inclui os serviços já finalizados no mês, mesmo sem fatura gerada ({g.clientes_devendo} {g.clientes_devendo === 1 ? 'cliente devendo' : 'clientes devendo'}).
            Compras no cartão que ainda não estão numa fatura importada não entram.
            {g.servicos_sem_preco > 0 && <strong className="text-erro"> {g.servicos_sem_preco} {g.servicos_sem_preco === 1 ? 'serviço sem preço entrou' : 'serviços sem preço entraram'} como R$ 0,00.</strong>}
          </p>
        </>
      )}
    </section>
  )
}
