import { useLocation, useSearchParams } from 'react-router'
import { moduloLigado, useEmpresa } from '../lib/empresa'
import { AbasLinks } from './Abas'

/** Prestadores, Escala da semana (U121), Pagamento semanal, Nota do mês, Ponto e Reservas de férias como abas (Tata 20/12). Ponto só com o módulo ligado. */
export default function AbasPrestadores() {
  const { pathname } = useLocation()
  // Thábata 23/12: a semana escolhida acompanha as abas (Escala, Pagamento e Ponto)
  const dia = useSearchParams()[0].get('dia')
  const naSemana = (rota: string) => (dia ? `${rota}?dia=${encodeURIComponent(dia)}` : rota)
  const ponto = moduloLigado('ponto', useEmpresa())
  const abas: [string, string][] = [
    ['/admin/prestadores', 'Prestadores'],
    [naSemana('/admin/prestadores/escala'), 'Escala da semana'],
    [naSemana('/admin/prestadores/pagamento'), 'Pagamento semanal'],
    ['/admin/prestadores/nota', 'Nota do mês'],
    ...(ponto ? [[naSemana('/admin/prestadores/ponto'), 'Ponto'] as [string, string]] : []),
    ['/admin/prestadores/reservas', 'Reservas de férias'],
  ]
  return <AbasLinks rotulo="Prestadores" abas={abas} atual={abas.find(([para]) => para.split('?')[0] === pathname)?.[0] ?? pathname} />
}
