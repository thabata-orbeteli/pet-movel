import { useSearchParams } from 'react-router'
import { dataCurta } from '../lib/painel'
import { somarDias } from '../lib/planejamento'
import { segundaDaSemana } from '../lib/visaoSemana'
import Botao from './Botao'

const DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']
const comDia = (data: string) => `${DIAS[new Date(`${data}T12:00:00Z`).getUTCDay()]} ${dataCurta(data)}`

/**
 * Semana para escolher o que ver, com setas (mesmo desenho do SeletorMes): ‹ Semana de … a … ›. `semana` = a segunda-feira;
 * `de` e `ate` são o que a tela mostra (a Escala vai de segunda a sábado; Pagamento e Ponto começam no domingo).
 */
export default function SeletorSemana({ semana, de, ate, hoje, max, onTrocar }: {
  semana: string; de: string; ate: string; hoje: string; max?: string; onTrocar: (segunda: string) => void
}) {
  const atual = segundaDaSemana(hoje)
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="flex items-center gap-2 min-w-0">
        <Botao variante="discreto" className="min-w-11 px-0" aria-label="Semana anterior" onClick={() => onTrocar(somarDias(semana, -7))}>‹</Botao>
        <p className="font-semibold" aria-live="polite">
          Semana de {comDia(de)} a {comDia(ate)}
          {semana === atual && <span className="block sm:inline sm:ml-2 text-sm font-normal text-suave">(em andamento)</span>}
        </p>
        <Botao variante="discreto" className="min-w-11 px-0" aria-label="Próxima semana" disabled={!!max && semana >= max}
          onClick={() => onTrocar(somarDias(semana, 7))}>›</Botao>
      </div>
      {semana !== atual && <Botao variante="discreto" onClick={() => onTrocar(atual)}>Esta semana</Botao>}
    </div>
  )
}

/**
 * A semana escolhida mora no endereço (?dia=AAAA-MM-DD) e as abas de Prestadores a levam junto (AbasPrestadores):
 * a mesma semana em Escala, Pagamento e Ponto. A semana de hoje fica sem nada no endereço.
 */
export function useSemanaNoEndereco(hoje: string): [string, (segunda: string) => void] {
  const [params, setParams] = useSearchParams()
  const dia = params.get('dia')
  const valido = !!dia && /^\d{4}-\d{2}-\d{2}$/.test(dia) && !Number.isNaN(Date.parse(dia))
  const semana = segundaDaSemana(valido ? dia : hoje)
  const trocar = (segunda: string) => setParams((p) => {
    const novo = new URLSearchParams(p)
    if (segunda === segundaDaSemana(hoje)) novo.delete('dia')
    else novo.set('dia', segunda)
    return novo
  }, { replace: true })
  return [semana, trocar]
}
