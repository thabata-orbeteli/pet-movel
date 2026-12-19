import { useEffect, useState } from 'react'
import { precoDoDia } from '../dados/planejamento'
import CampoDinheiro from './CampoDinheiro'

/**
 * Valor de um serviço já na hora de agendar (Thábata 17/12: avulso, Pendências…), não só ao finalizar.
 * Mostra o preço do dia (do pet, da raça ou da tabela); o que o Carlos digitar fica em `digitado`.
 * Ao salvar, `guardarValoresDigitados` (dados/precos) grava como preço do pet a partir do dia (mesma regra do Finalizar).
 */
export default function ValorAoAgendar({ pet, servico, data, digitado, onChange, rotulo }: {
  pet: string | null
  servico: string | null
  data: string
  /** undefined = vale o preço do dia (o Carlos não mexeu) */
  digitado: number | null | undefined
  onChange: (v: number | null) => void
  rotulo: string
}) {
  const [tabela, setTabela] = useState<{ chave: string; valor: number | null } | null>(null)
  const chave = pet && servico && data ? `${pet}|${servico}|${data}` : null
  useEffect(() => {
    if (!chave || !pet || !servico) return
    let vivo = true
    Promise.resolve(precoDoDia(pet, servico, data)).then(
      (v) => vivo && setTabela({ chave, valor: v ?? null }),
      () => vivo && setTabela({ chave, valor: null }),
    )
    return () => { vivo = false }
  }, [chave, pet, servico, data])
  const doDia = tabela?.chave === chave ? tabela.valor : null
  return (
    <div className="w-32">
      <CampoDinheiro rotulo={rotulo} valor={digitado === undefined ? doDia : digitado} onChange={onChange} />
    </div>
  )
}
