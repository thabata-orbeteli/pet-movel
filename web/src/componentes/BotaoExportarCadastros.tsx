import { useState } from 'react'
import Botao from './Botao'
import { exportarCadastros } from '../dados/clientes'
import { abasCadastros } from '../lib/exportarCadastros'
import { baixarPlanilha, nomeArquivo } from '../lib/planilha'

/** "Baixar todos os cadastros": planilha com tudo o que existe hoje, para o Carlos conferir (Thábata 19/12). */
export default function BotaoExportarCadastros() {
  const [baixando, setBaixando] = useState(false)
  const [erro, setErro] = useState('')
  async function baixar() {
    setBaixando(true)
    setErro('')
    try {
      const d = await exportarCadastros()
      const hoje = new Date().toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }).replace(/\//g, '-')
      baixarPlanilha(nomeArquivo('Cadastros', hoje), abasCadastros(d))
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não deu para baixar.')
    } finally {
      setBaixando(false)
    }
  }
  return (
    <div className="flex flex-col gap-1">
      <Botao variante="secundario" className="text-sm" onClick={baixar} disabled={baixando}>
        {baixando ? 'Baixando…' : 'Baixar todos os cadastros'}
      </Botao>
      {erro && <p role="alert" className="text-erro text-sm">{erro}</p>}
    </div>
  )
}
