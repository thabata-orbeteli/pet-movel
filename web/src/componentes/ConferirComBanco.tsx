import { useState } from 'react'
import { Link } from 'react-router'
import { carregarGiro } from '../dados/giro'
import { definirRecebidoAntes, type FluxoCaixa } from '../dados/relatorios'
import { rotuloMes, somarMeses } from '../lib/fechamento'
import { formatarReais } from '../lib/formatos'
import Botao from './Botao'
import CampoDinheiro from './CampoDinheiro'
import { useCarregar } from './Carregavel'

const nomeMes = (mes: string) => rotuloMes(mes).split(' ')[0]
const centavos = (v: number) => Math.round(v * 100) / 100

/**
 * Só no primeiro mês do app (Tata 31/12): o saldo do fim do mês anterior + o saldo do mês tem que dar o que há no banco e em
 * dinheiro. O que os clientes pagaram por serviços de antes do app é lançado aqui, num valor só. Os saldos vêm do Giro.
 */
export default function ConferirComBanco({ fluxo, aoSalvar }: { fluxo: FluxoCaixa; aoSalvar: () => void }) {
  const mes = fluxo.mes
  const passado = nomeMes(somarMeses(mes, -1))
  const lancado = fluxo.recebido_antes ?? 0
  const { dados: g, erro } = useCarregar(() => carregarGiro(mes), mes)
  const [valor, setValor] = useState<number | null>(lancado || null)
  const [msg, setMsg] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)

  const salvar = async () => {
    setSalvando(true)
    setMsg(null)
    try {
      await definirRecebidoAntes(mes, valor)
      setMsg(valor ? 'Lançado.' : 'Lançamento apagado.')
      aoSalvar()
    } catch (e) {
      setMsg((e as Error).message)
    } finally {
      setSalvando(false)
    }
  }

  if (erro) return <p role="alert" className="text-erro font-semibold">{erro}</p>
  if (!g) return <p>Carregando a conferência…</p>
  const a = g.atual
  const antes = g.anterior.saldo_conta
  const prestadores = a.dinheiro_socio_prestadores ?? 0
  const caixaSocio = a.dinheiro_socio_caixa ?? 0
  const dinheiro = centavos(prestadores + caixaSocio + a.caixa_vans)
  const devia = antes == null ? null : centavos(antes + fluxo.saldo)
  const tem = a.saldo_conta == null ? null : centavos(a.saldo_conta + dinheiro)
  // positivo: há mais dinheiro do que o app explica
  const falta = devia == null || tem == null ? null : centavos(tem - devia)
  const paraBater = falta == null ? null : centavos(lancado + falta)
  const linha = (rotulo: string, v: number | null, forte = false) => (
    <tr className={`border-b border-borda ${forte ? 'font-bold' : ''}`}>
      <th scope="row" className={`py-2 pr-3 text-left ${forte ? '' : 'font-normal'}`}>{rotulo}</th>
      <td className="py-2 text-right whitespace-nowrap">{v == null ? 'falta o saldo' : v < 0 ? `− ${formatarReais(-v)}` : formatarReais(v)}</td>
    </tr>
  )
  return (
    <section aria-labelledby="conferir-banco" className="flex flex-col gap-3 border-t border-borda pt-4 max-w-xl">
      <div>
        <h3 id="conferir-banco" className="font-titulo font-bold text-xl uppercase">Conferir com o banco</h3>
        <p className="text-sm text-suave">Só neste primeiro mês: os serviços de {passado} pagos em {nomeMes(mes)} não estão no app.</p>
      </div>
      <table className="w-full text-sm" aria-label="Conferir com o banco">
        <tbody>
          {linha(`Banco no fim de ${passado}`, antes)}
          {linha('Saldo do mês', fluxo.saldo)}
          {linha('Deveria ter', devia, true)}
          {linha(`Banco no fim de ${nomeMes(mes)}`, a.saldo_conta)}
          {linha('Dinheiro para prestadores, com o sócio', prestadores)}
          {linha('Dinheiro para o caixa das vans, com o sócio', caixaSocio)}
          {linha('Dinheiro no caixa das vans', a.caixa_vans)}
          {linha('Tem de verdade', tem, true)}
        </tbody>
      </table>
      {falta == null ? (
        <p className="text-sm">Falta o saldo do banco no fim de {antes == null ? passado : nomeMes(mes)}. <Link className="underline font-semibold" to={`/admin/relatorios?mes=${(antes == null ? somarMeses(mes, -1) : mes).slice(0, 7)}&aba=dinheiro&ver=giro`}>Pôr o saldo no Giro</Link></p>
      ) : falta === 0 ? <p className="font-semibold text-verde">Bate com o banco ✓</p> : (
        <p className="font-semibold text-erro">
          {falta > 0 ? `Diferença de ${formatarReais(falta)}: tem mais dinheiro do que o app explica.` : `Diferença de ${formatarReais(-falta)}: tem menos dinheiro do que o app explica.`}
        </p>
      )}
      <div className="flex flex-wrap items-end gap-3">
        <div className="w-56"><CampoDinheiro rotulo={`Recebido de ${passado}`} valor={valor} onChange={setValor} /></div>
        <Botao variante="secundario" onClick={() => void salvar()} disabled={salvando || (valor ?? 0) === lancado}>{lancado ? 'Corrigir' : 'Lançar'}</Botao>
      </div>
      <p className="text-sm text-suave">
        {falta !== 0 && paraBater != null && paraBater > 0 && <>Para bater, o valor seria {formatarReais(paraBater)}. Confira com o extrato antes de lançar. </>}
        Conta só no dinheiro: não muda o faturado, o resultado, a meta, a nota nem as faturas.
      </p>
      {msg && <p role="status" className="font-semibold">{msg}</p>}
    </section>
  )
}
