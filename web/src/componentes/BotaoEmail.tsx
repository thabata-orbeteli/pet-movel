import { useState } from 'react'
import { enviarEmail } from '../dados/email'
import { avisoSemCopia } from '../lib/email'
import Botao from './Botao'

/**
 * "Enviar por e-mail" ao lado do WhatsApp: manda o mesmo texto pelo e-mail da empresa (falecom).
 * Sem e-mail cadastrado, não aparece. `aoEnviar` roda depois do envio (ex.: marcar a cobrança como enviada).
 */
export default function BotaoEmail({ para, assunto, texto, aoEnviar }: {
  para: string | null | undefined; assunto: string; texto: string; aoEnviar?: () => void | Promise<void>
}) {
  const [estado, setEstado] = useState<'livre' | 'enviando' | 'enviado'>('livre')
  const [erro, setErro] = useState<string | null>(null)
  const [semCopia, setSemCopia] = useState<string | null>(null)
  if (!para) return null

  async function enviar() {
    if (!para) return
    setEstado('enviando')
    setErro(null)
    try {
      const r = await enviarEmail({ para, assunto, texto })
      setEstado('enviado')
      if (r.copia_enviados === false) setSemCopia(avisoSemCopia(r.erro_copia))
      await aoEnviar?.()
    } catch (e) {
      setErro((e as Error).message)
      setEstado('livre')
    }
  }

  return (
    <div className="flex flex-col gap-1">
      <Botao variante="secundario" disabled={estado !== 'livre'} onClick={() => void enviar()}>
        {estado === 'enviando' ? 'Enviando…' : estado === 'enviado' ? `Enviado para ${para}` : `Enviar por e-mail (${para})`}
      </Botao>
      {erro && <p role="alert" className="text-erro font-semibold text-sm">{erro}</p>}
      {semCopia && <p role="status" className="text-sm font-semibold">{semCopia}</p>}
    </div>
  )
}
