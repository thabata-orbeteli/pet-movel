import { useSearchParams } from 'react-router'
import { inicioMes } from './fechamento'
import { hojeSP } from './van'

/**
 * Mês escolhido ('AAAA-MM') guardado no endereço (?mes=): sem ele, o mês atual. Assim a escolha continua ao trocar de
 * aba e ao voltar para a tela. Trocar o mês mantém o resto do endereço.
 */
export function useMesDaUrl(): [mes: string, trocar: (mes: string) => void] {
  const [params, setParams] = useSearchParams()
  const pedido = params.get('mes') ?? ''
  const mes = /^\d{4}-(0[1-9]|1[0-2])$/.test(pedido) ? pedido : inicioMes(hojeSP()).slice(0, 7)
  return [mes, (novo) => setParams((p) => { const n = new URLSearchParams(p); n.set('mes', novo); return n })]
}
