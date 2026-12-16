import { useState } from 'react'
import Botao from './Botao'
import { useCarregar } from './Carregavel'
import { listarPets } from '../dados/pets'
import { excluirRegistro, lerModoTeste, previaExclusao } from '../dados/faseTestes'

/**
 * TEMPORÁRIO (Thábata 16/12): apagar pet que sobrou ao juntar cadastros repetidos.
 * Só aparece enquanto a Fase de testes está ligada (empresa.modo_teste); some sozinho quando ela é encerrada.
 * Para tirar de vez: apagar este arquivo e a linha <ApagarPetTemporario> em ClienteEditar.tsx.
 */
export default function ApagarPetTemporario({ clienteId }: { clienteId: string }) {
  const modoTeste = useCarregar(lerModoTeste)
  const pets = useCarregar(() => listarPets(clienteId))
  const [erro, setErro] = useState<string | null>(null)
  const [apagando, setApagando] = useState<string | null>(null)
  if (modoTeste.dados !== true || !pets.dados?.length) return null

  async function apagar(id: string, nome: string) {
    setErro(null)
    setApagando(id)
    try {
      const previa = await previaExclusao('pet', id)
      const junto = previa.filter((p) => p.tabela !== 'pet' && p.quantidade > 0).map((p) => `${p.quantidade} ${p.rotulo}`)
      const texto = `Apagar o pet ${nome}?` + (junto.length ? `\n\nVai junto: ${junto.join(', ')}.` : '') + '\n\nNão dá para desfazer.'
      if (!window.confirm(texto)) { setApagando(null); return }
      await excluirRegistro('pet', id)
      window.location.reload()
    } catch (x) {
      setErro((x as Error).message)
      setApagando(null)
    }
  }

  return (
    <div className="flex flex-col gap-2 border-t border-borda pt-3">
      <p className="text-sm text-suave">Sobrou pet repetido depois de juntar? Apague aqui (só enquanto durar a Fase de testes).</p>
      <ul className="flex flex-col gap-2">
        {pets.dados.map((p) => (
          <li key={p.id} className="flex items-center justify-between gap-2">
            <span className="font-semibold">{p.nome}</span>
            <Botao variante="secundario" disabled={apagando !== null} onClick={() => apagar(p.id, p.nome)}>
              {apagando === p.id ? 'Apagando…' : 'Apagar pet'}
            </Botao>
          </li>
        ))}
      </ul>
      {erro && <p role="alert" className="text-erro font-semibold">{erro}</p>}
    </div>
  )
}
