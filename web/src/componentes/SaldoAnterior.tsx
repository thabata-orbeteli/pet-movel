import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router'
import { ajustarFatura, carregarAjustesDoMes, type AjusteFatura } from '../dados/fatura'
import { periodosSaldo, rotuloMes } from '../lib/fechamento'
import { formatarReais } from '../lib/formatos'
import { hojeSP } from '../lib/van'
import Botao from './Botao'
import CampoDinheiro from './CampoDinheiro'
import ListaBusca from './ListaBusca'

const comSinal = (v: number) => (v < 0 ? `− ${formatarReais(-v)}` : `+ ${formatarReais(v)}`)

/**
 * Saldo de meses e anos anteriores (U09; Thábata 04/12, D-125): o que o cliente ficou devendo (ou tem de crédito) de
 * antes do sistema, uma linha por mês ou por ano, lançado como ajuste na fatura do mês atual (o banco cria a fatura
 * se ainda não houver). Cada linha aparece para o cliente na cobrança ("Saldo de outubro de 2026").
 */
export default function SaldoAnterior({ clienteId, hoje = hojeSP() }: { clienteId: string; hoje?: string }) {
  const mes = `${hoje.slice(0, 7)}-01`
  const periodos = periodosSaldo(mes)
  const [faturaId, setFaturaId] = useState<string | null>(null)
  const [ajustes, setAjustes] = useState<AjusteFatura[]>([])
  const [aberto, setAberto] = useState(false)
  const [periodo, setPeriodo] = useState<string | null>(null)
  const [valor, setValor] = useState<number | null>(null)
  const [credito, setCredito] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)

  const carregar = useCallback(async () => {
    try {
      const r = await carregarAjustesDoMes(clienteId, mes)
      setFaturaId(r.faturaId); setAjustes(r.ajustes)
    } catch (e) {
      setErro((e as Error).message)
    }
  }, [clienteId, mes])
  useEffect(() => { void carregar() }, [carregar])

  async function guardar() {
    const p = periodos.find((x) => x.valor === periodo)
    if (!p) { setErro('Escolha o mês ou o ano do saldo.'); return }
    if (valor === null || valor <= 0) { setErro('Diga o valor do saldo.'); return }
    setOcupado(true)
    try {
      // motivo que o cliente lê: "Saldo de dezembro de 2026" ou "Saldo de 2025"
      await ajustarFatura(clienteId, mes, credito ? -valor : valor, `Saldo de ${p.valor.length === 4 ? p.valor : p.rotulo}`)
      setErro(null); setPeriodo(null); setValor(null); setCredito(false); setAberto(false)
      await carregar()
    } catch (e) {
      setErro((e as Error).message)
    } finally {
      setOcupado(false)
    }
  }

  const total = ajustes.reduce((s, a) => s + a.valor, 0)
  return (
    <section aria-label="Saldo de meses anteriores" className="bg-white rounded-2xl border border-borda p-4 flex flex-col gap-3 mt-4">
      <h2 className="text-xl font-bold">Saldo de meses anteriores</h2>
      <p className="text-sm text-suave">
        O que ficou em aberto (ou de crédito) de antes, um por mês ou por ano. Entra na fatura de {rotuloMes(mes)} e
        aparece para o cliente na cobrança, linha por linha.
      </p>
      {ajustes.length > 0 && (
        <ul aria-label={`Ajustes na fatura de ${rotuloMes(mes)}`} className="flex flex-col divide-y divide-borda">
          {ajustes.map((a) => (
            <li key={a.id} className="flex justify-between gap-2 py-1">
              <span>{a.motivo}</span>
              <span className={a.valor < 0 ? 'text-erro' : ''}>{comSinal(a.valor)}</span>
            </li>
          ))}
          <li className="flex justify-between gap-2 py-1 font-bold"><span>Total dos ajustes</span><span>{comSinal(total)}</span></li>
        </ul>
      )}
      {faturaId && (
        <Link to={`/admin/faturas/${faturaId}`} className="self-start font-semibold underline">Abrir a fatura de {rotuloMes(mes)}</Link>
      )}
      {erro && <p role="alert" className="text-erro font-semibold">{erro}</p>}
      {!aberto ? (
        <Botao variante="secundario" className="self-start" onClick={() => setAberto(true)}>Lançar saldo</Botao>
      ) : (
        <div role="group" aria-label="Novo saldo" className="rounded-xl border-2 border-amarelo p-3 flex flex-col gap-2">
          <ListaBusca rotulo="Mês ou ano do saldo" opcoes={periodos} valor={periodo} onChange={setPeriodo} />
          <CampoDinheiro rotulo="Valor" valor={valor} onChange={setValor} />
          <label className="flex items-center gap-2 min-h-11">
            <input type="checkbox" className="size-5" checked={credito} onChange={(e) => setCredito(e.target.checked)} />
            É crédito do cliente (diminui a fatura)
          </label>
          <div className="flex gap-2">
            <Botao disabled={ocupado} onClick={() => void guardar()}>Guardar saldo</Botao>
            <Botao variante="secundario" onClick={() => { setAberto(false); setErro(null) }}>Voltar</Botao>
          </div>
        </div>
      )}
    </section>
  )
}
