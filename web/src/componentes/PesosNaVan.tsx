import { useCarregar } from './Carregavel'
import CampoPeso from './CampoPeso'
import { listarServicos, mudarServico } from '../dados/precos'

/**
 * U96 (Tata 22/12): "Peso na van" saiu da tabela de preços e fica em Configurações › Empresa, ao lado do limite de
 * pets por van. Quanto cada serviço soma na capacidade da van; o pet já conta 1 (banho).
 */
export default function PesosNaVan() {
  const servicos = useCarregar(listarServicos)
  const lista = (servicos.dados ?? []).filter((s) => s.ativo && s.peso_capacidade !== undefined)
  if (!lista.length) return null
  return (
    <section aria-labelledby="pesos-van" className="bg-white rounded-2xl border border-borda p-4 flex flex-col gap-2">
      <h2 id="pesos-van" className="text-xl font-bold">Peso na van</h2>
      <p className="text-sm text-suave">
        Quanto cada serviço soma no limite de pets por van. O pet já conta 1 (o banho); 0 = não pesa.
      </p>
      <ul className="divide-y divide-borda">
        {lista.map((s) => (
          <li key={s.id} className="min-h-11 py-1 flex items-center justify-between gap-2">
            <span className="font-semibold">{s.nome}</span>
            <CampoPeso key={`${s.id}-${s.peso_capacidade ?? 0}`} rotulo={`Peso na van · ${s.nome}`} valor={Number(s.peso_capacidade ?? 0)}
              onSalvar={(v) => mudarServico(s.id, { peso_capacidade: v }).then(servicos.recarregar)} />
          </li>
        ))}
      </ul>
    </section>
  )
}
