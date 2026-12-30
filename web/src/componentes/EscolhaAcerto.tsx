import { opcoesAcerto, type Acerto, type SocioAcerto } from '../lib/acerto'

/** "Quem paga e de quem é" de uma despesa ou conta fixa (Tata 30/12). Sem sócio cadastrado, não aparece. */
export default function EscolhaAcerto({ socios, acerto, socioId, onChange }: {
  socios: SocioAcerto[]; acerto: Acerto | null; socioId: string | null; onChange: (acerto: Acerto | null, socioId: string | null) => void
}) {
  const lista = socios.filter((s) => s.ativo || s.id === socioId)
  if (lista.length === 0) return null
  return (
    <label className="flex flex-col gap-1">
      <span className="font-semibold">Quem paga e de quem é</span>
      <select className="campo" value={acerto && socioId ? `${acerto}:${socioId}` : ''}
        onChange={(e) => {
          const [a, id] = e.target.value.split(':')
          onChange((a || null) as Acerto | null, id ?? null)
        }}>
        {opcoesAcerto(lista).map((o) => <option key={o.valor} value={o.valor}>{o.rotulo}</option>)}
      </select>
      {acerto === 'socio_paga' && <span className="text-sm text-suave">Continua nos relatórios e entra na lista do que o sócio precisa pegar (Retirada dos sócios).</span>}
      {acerto === 'do_socio' && <span className="text-sm text-suave">Vai para o contador, fica fora dos relatórios e desconta do que o sócio tem a receber.</span>}
    </label>
  )
}
