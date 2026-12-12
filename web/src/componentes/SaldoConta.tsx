import { useState } from 'react'
import Botao from './Botao'
import CampoDinheiro from './CampoDinheiro'
import { definirSaldoConta } from '../dados/giro'
import { rotuloMes } from '../lib/fechamento'
import { formatarReais } from '../lib/formatos'

/** Campo do saldo da conta no último dia do mês (U30). Usado no Fechamento e no cartão do giro. Com o extrato do banco
 * importado até o último dia, o saldo vem dele e não se digita (U31). */
export default function SaldoConta({ mes, saldo, extrato, aoSalvar }: {
  mes: string; saldo: number | null; extrato?: { saldo: number; data: string } | null; aoSalvar?: () => void
}) {
  const [valor, setValor] = useState<number | null>(saldo)
  const [visto, setVisto] = useState(saldo)
  const [msg, setMsg] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  if (saldo !== visto) {
    setVisto(saldo)
    setValor(saldo)
  }

  const salvar = async () => {
    setSalvando(true)
    setMsg(null)
    try {
      await definirSaldoConta(mes, valor)
      setMsg(valor == null ? 'Saldo apagado.' : 'Saldo gravado.')
      aoSalvar?.()
    } catch (e) {
      setMsg((e as Error).message)
    } finally {
      setSalvando(false)
    }
  }

  if (extrato) {
    return (
      <p className="font-semibold">
        Saldo da conta: {formatarReais(Number(extrato.saldo))} · saldo do extrato de {extrato.data.slice(8, 10)}/{extrato.data.slice(5, 7)}
      </p>
    )
  }

  return (
    <div className="flex flex-wrap items-end gap-3">
      <div className="w-56">
        <CampoDinheiro rotulo={`Saldo da conta em ${ultimoDia(mes)}`} valor={valor} onChange={setValor} aceitaNegativo />
      </div>
      <Botao variante="secundario" onClick={() => void salvar()} disabled={salvando || valor === saldo}>
        {saldo == null ? 'Gravar saldo' : 'Corrigir saldo'}
      </Botao>
      <p className="text-sm text-suave basis-full">
        O saldo do extrato no último dia de {rotuloMes(mes)} (no vermelho, ponha "-" na frente).
        {saldo != null && <> Gravado: {formatarReais(saldo)}.</>}
      </p>
      {msg && <p role="status" className="font-semibold basis-full">{msg}</p>}
    </div>
  )
}

function ultimoDia(mes: string): string {
  const [a, m] = mes.split('-').map(Number)
  const d = new Date(Date.UTC(a, m, 0)).getUTCDate()
  return `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}`
}
