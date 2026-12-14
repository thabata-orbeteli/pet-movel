import { useState } from 'react'
import { testarEmail } from '../dados/email'
import Botao from './Botao'

/** Confere se o e-mail da empresa (segredos EMAIL_USUARIO/EMAIL_SENHA no Supabase) consegue entrar na Locaweb. */
export default function TestarEmail() {
  const [estado, setEstado] = useState<{ ok: boolean; texto: string } | null>(null)
  const [testando, setTestando] = useState(false)
  async function testar() {
    setTestando(true)
    try {
      const r = await testarEmail()
      setEstado({ ok: true, texto: `Funcionando: o app envia pelo ${r.email}.` })
    } catch (e) {
      setEstado({ ok: false, texto: (e as Error).message })
    } finally {
      setTestando(false)
    }
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Botao variante="secundario" disabled={testando} onClick={() => void testar()}>
        {testando ? 'Testando…' : 'Testar envio de e-mail pelo app'}
      </Botao>
      {estado && <span role={estado.ok ? 'status' : 'alert'} className={`text-sm font-semibold ${estado.ok ? '' : 'text-erro'}`}>{estado.texto}</span>}
    </div>
  )
}
