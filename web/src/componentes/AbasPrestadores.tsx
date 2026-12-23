import { useLocation } from 'react-router'
import { moduloLigado, useEmpresa } from '../lib/empresa'
import { AbasLinks } from './Abas'

/** Prestadores, Escala da semana (U121), Pagamento semanal, Ponto e Reservas de férias como abas (Tata 20/12). Ponto só com o módulo ligado. */
export default function AbasPrestadores() {
  const { pathname } = useLocation()
  const ponto = moduloLigado('ponto', useEmpresa())
  const abas: [string, string][] = [
    ['/admin/prestadores', 'Prestadores'],
    ['/admin/prestadores/escala', 'Escala da semana'],
    ['/admin/prestadores/pagamento', 'Pagamento semanal'],
    ...(ponto ? [['/admin/prestadores/ponto', 'Ponto'] as [string, string]] : []),
    ['/admin/prestadores/reservas', 'Reservas de férias'],
  ]
  return <AbasLinks rotulo="Prestadores" abas={abas} atual={pathname} />
}
