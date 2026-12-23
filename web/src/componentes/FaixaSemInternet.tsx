import { useSemInternet } from '../lib/conexao'

/**
 * Telas do Carlos (Thábata 23/12): sem internet nada é salvo nem fica guardado para depois, de propósito: enviado
 * horas mais tarde, passaria por cima do que a van já fez. A van tem a fila dela e não usa esta faixa.
 */
export default function FaixaSemInternet() {
  if (!useSemInternet()) return null
  return (
    <p role="status" className="sticky top-0 z-30 bg-erro text-white font-semibold px-4 sm:px-6 py-2">
      Sem internet. A tela pode estar desatualizada e nada será salvo até ela voltar.
    </p>
  )
}
