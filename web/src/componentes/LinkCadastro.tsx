import type { ReactNode } from 'react'
import { Link, useLocation } from 'react-router'
import { linkCadastro } from '../lib/voltar'

/** Nome do cliente ou do pet clicável em qualquer tela: abre o cadastro e volta para cá (Thábata 16/12). */
export default function LinkCadastro({ clienteId, petId, children, className, title }: {
  clienteId: string
  petId?: string | null
  children: ReactNode
  className?: string
  title?: string
}) {
  const { pathname, search } = useLocation()
  return (
    <Link to={linkCadastro(clienteId, `${pathname}${search}`, petId)} title={title ?? (petId ? 'Editar o pet' : 'Abrir o cadastro do cliente')}
      className={className ?? 'underline decoration-amarelo decoration-2 underline-offset-4 hover:decoration-escuro text-escuro'}>
      {children}
    </Link>
  )
}
