import { useState } from 'react'
import { useSessao } from '../auth/sessao'
import { filaDaVan, type Acao, type Fila } from '../lib/fila'

/** Ações deste login que ainda não chegaram ao banco (a enviar ou com erro). Ações de outro login não contam. */
export function pendentesDoLogin(acoes: Acao[], usuarioId: string | undefined): number {
  return acoes.filter((a) => !a.usuario || a.usuario === usuarioId).length
}

/**
 * Botão "Sair" do app da van (Tata 19/12), no rodapé para não ser tocado sem querer.
 * Pede confirmação; se ainda houver toques sem enviar, avisa: eles continuam guardados no celular (D-036)
 * e só são enviados quando este mesmo acesso entrar de novo.
 */
export default function SairVan({ fila = filaDaVan() }: { fila?: Fila | null }) {
  const { usuario, sair } = useSessao()
  const [aberto, setAberto] = useState(false)
  const [pendentes, setPendentes] = useState(0)
  const [saindo, setSaindo] = useState(false)

  async function abrir() {
    const acoes = await fila?.listar().catch(() => []) ?? []
    setPendentes(pendentesDoLogin(acoes, usuario?.id))
    setAberto(true)
  }

  async function confirmar() {
    setSaindo(true)
    try {
      await sair()
    } finally {
      setSaindo(false)
    }
  }

  return (
    <footer className="mt-auto px-4 py-4 pb-[calc(1rem+env(safe-area-inset-bottom))] flex justify-center">
      {!aberto ? (
        <button type="button" onClick={abrir} className="min-h-11 px-4 rounded-lg border border-borda text-suave font-semibold bg-white">
          Sair do app
        </button>
      ) : (
        <section role="dialog" aria-modal="false" aria-label="Sair do app" className="w-full max-w-xl rounded-xl border-2 border-amarelo bg-white p-4 flex flex-col gap-3">
          <h2 className="font-titulo font-bold text-xl">Sair do app?</h2>
          {pendentes > 0 ? (
            <p className="rounded-lg bg-amarelo/30 p-3">
              <strong>{pendentes === 1 ? 'Ainda há 1 toque sem enviar.' : `Ainda há ${pendentes} toques sem enviar.`}</strong>{' '}
              {pendentes === 1 ? 'Ele fica guardado' : 'Eles ficam guardados'} neste celular e só {pendentes === 1 ? 'é enviado' : 'são enviados'} quando {usuario?.nome ?? 'este acesso'} entrar de novo.
              Se der, espere o sinal voltar antes de sair.
            </p>
          ) : (
            <p>Para entrar de novo, vai precisar do nome de acesso e da senha.</p>
          )}
          <div className="flex gap-2">
            <button type="button" onClick={() => setAberto(false)} className="botao-secundario min-h-11 flex-1">
              Continuar no app
            </button>
            <button type="button" onClick={confirmar} disabled={saindo} className="botao-principal min-h-11 flex-1">
              {saindo ? 'Saindo…' : 'Sair'}
            </button>
          </div>
        </section>
      )}
    </footer>
  )
}
