import type { ButtonHTMLAttributes } from 'react'

/**
 * Ação principal da tela flutuando no canto, SÓ no celular (< 768 px), acima da barra do menu (Tata 20/12).
 * No tablet e no notebook a mesma ação fica no alto da tela, ao lado do mês; quem usa este botão
 * esconde aquele com "hidden md:inline-flex". Dá um respiro no fim da página para não cobrir a última linha.
 */
export default function BotaoFlutuante({ children, className = '', ...resto }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <>
      <div className="h-16 md:hidden" aria-hidden="true" />
      <button type="button" {...resto}
        className={`md:hidden fixed right-4 z-30 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] lg:bottom-4 min-h-12 px-5 rounded-full bg-amarelo text-escuro font-bold shadow-[0_4px_12px_rgba(0,0,0,0.25)] ${className}`}>
        {children}
      </button>
    </>
  )
}
