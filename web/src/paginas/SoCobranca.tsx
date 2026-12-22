import { NOME_PADRAO } from '../lib/empresa'

/** Endereço de cobrança sem o código da fatura (Tata 22/12): só um aviso, sem login nem nada do sistema. */
export default function SoCobranca() {
  return (
    <main className="min-h-dvh bg-fundo text-escuro flex items-center justify-center p-6">
      <div className="max-w-md text-center flex flex-col gap-3">
        <h1 className="font-titulo font-bold text-3xl uppercase">{NOME_PADRAO}</h1>
        <p>Para ver a sua fatura, abra o link completo que a {NOME_PADRAO} enviou pelo WhatsApp ou por e-mail.</p>
      </div>
    </main>
  )
}
