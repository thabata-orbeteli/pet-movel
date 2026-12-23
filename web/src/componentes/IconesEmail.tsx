import type { ButtonHTMLAttributes, ReactNode } from 'react'

/**
 * Ícones de traço fino, criados para a tela E-mail e usados também na van e na Agenda (Tata 22/12: "parecido com o Gmail", sem botões grandes).
 * Desenhados aqui, sem biblioteca: 24×24, cor do texto.
 */
const TRACOS: Record<string, ReactNode> = {
  atualizar: <><path d="M20 11a8 8 0 1 0-2.3 5.7" /><path d="M20 4v7h-7" /></>,
  voltar: <><path d="M19 12H5" /><path d="m11 18-6-6 6-6" /></>,
  lixeira: <><path d="M4 7h16" /><path d="M10 11v6M14 11v6" /><path d="M6 7l1 13h10l1-13" /><path d="M9 7V4h6v3" /></>,
  naoLida: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 7 9 6 9-6" /></>,
  lida: <><path d="M3 10 12 4l9 6v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z" /><path d="m3 10 9 6 9-6" /></>,
  sinal: <><path d="M5 21V4" /><path d="M5 4h11l-2 4 2 4H5" /></>,
  semSinal: <><path d="M5 21V4" /><path d="M5 4h11l-2 4 2 4H5" /><path d="M3 3l18 18" /></>,
  imprimir: <><path d="M7 9V3h10v6" /><rect x="3" y="9" width="18" height="8" rx="2" /><path d="M7 14h10v7H7z" /></>,
  mover: <><path d="M3 6a1 1 0 0 1 1-1h5l2 2h9a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z" /><path d="M10 13h6" /><path d="m13 10 3 3-3 3" /></>,
  spam: <><path d="M8 3h8l5 5v8l-5 5H8l-5-5V8z" /><path d="M12 8v5" /><path d="M12 16h.01" /></>,
  naoSpam: <><circle cx="12" cy="12" r="9" /><path d="m8 12 3 3 5-6" /></>,
  responder: <><path d="M9 7 4 12l5 5" /><path d="M4 12h10a6 6 0 0 1 6 6v1" /></>,
  responderTodos: <><path d="M10 7l-5 5 5 5" /><path d="M6 7l-5 5 5 5" /><path d="M5 12h9a6 6 0 0 1 6 6v1" /></>,
  encaminhar: <><path d="m15 7 5 5-5 5" /><path d="M20 12H10a6 6 0 0 0-6 6v1" /></>,
  buscar: <><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></>,
  lapis: <><path d="M4 20h4L19 9l-4-4L4 16z" /><path d="m13 7 4 4" /></>,
  camera: <><path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z" /><circle cx="12" cy="13" r="3.5" /></>,
  calendario: <><rect x="4" y="5" width="16" height="15" rx="2" /><path d="M4 10h16" /><path d="M8 3v4M16 3v4" /></>,
  ajuda: <><circle cx="12" cy="12" r="9" /><path d="M9.5 9.5a2.5 2.5 0 1 1 3.6 2.2c-.8.4-1.1.9-1.1 1.8" /><path d="M12 16.8h.01" /></>,
  local: <><path d="M12 21s7-6.2 7-11.5a7 7 0 0 0-14 0C5 14.8 12 21 12 21z" /><circle cx="12" cy="9.5" r="2.5" /></>,
  sino: <><path d="M6 16v-5a6 6 0 1 1 12 0v5l2 2H4z" /><path d="M10 21h4" /></>,
  esquerda: <path d="m15 5-7 7 7 7" />,
  direita: <path d="m9 5 7 7-7 7" />,
  mais: <><circle cx="12" cy="5" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="12" cy="19" r="1" /></>,
}

export type NomeIcone = keyof typeof TRACOS

export function Icone({ nome, className = 'size-5' }: { nome: NomeIcone; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"
      aria-hidden="true" focusable="false" className={`shrink-0 ${className}`}>
      {TRACOS[nome]}
    </svg>
  )
}

type PropsBotao = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> & { icone: NomeIcone; rotulo: string; ativo?: boolean }

/** Botão redondo só com ícone (o nome aparece ao passar o mouse e é lido pelo leitor de tela). */
export function BotaoIcone({ icone, rotulo, ativo, className = '', type = 'button', ...resto }: PropsBotao) {
  return (
    <button type={type} aria-label={rotulo} title={rotulo} {...resto}
      className={`inline-flex min-h-11 min-w-11 items-center justify-center rounded-full hover:bg-fundo disabled:opacity-40 ${ativo ? 'text-erro' : 'text-escuro/80 hover:text-escuro'} ${className}`}>
      <Icone nome={icone} />
    </button>
  )
}
