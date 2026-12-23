import { useState } from 'react'
import Botao from './Botao'
import { linksFotosAtendimento } from '../dados/documentosVan'
import { Icone } from './IconesEmail'

/**
 * Fotos do recado da equipe (19/12), para o administrador: "Ver N fotos" busca links temporários e mostra as
 * miniaturas; tocar numa abre a foto inteira em outra aba. Só o admin chega aqui (o cliente não vê).
 */
export default function FotosAtendimento({ caminhos }: { caminhos: string[] }) {
  const [links, setLinks] = useState<string[] | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [abrindo, setAbrindo] = useState(false)
  if (caminhos.length === 0) return null
  const rotulo = caminhos.length === 1 ? '1 foto' : `${caminhos.length} fotos`
  if (!links) {
    return (
      <div className="flex flex-col gap-1">
        <Botao variante="secundario" className="self-start text-sm" disabled={abrindo}
          onClick={async () => {
            setAbrindo(true)
            setErro(null)
            try { setLinks(await linksFotosAtendimento(caminhos)) } catch (e) { setErro((e as Error).message) } finally { setAbrindo(false) }
          }}>
          <Icone nome="camera" className="size-5 mr-2" />Ver {rotulo} da equipe
        </Botao>
        {erro && <p role="alert" className="text-sm text-erro">{erro}</p>}
      </div>
    )
  }
  return (
    <div className="flex flex-col gap-1">
      <ul className="flex flex-wrap gap-2" aria-label="Fotos da equipe">
        {links.map((l, i) => l && (
          <li key={i}>
            <a href={l} target="_blank" rel="noopener">
              <img src={l} alt={`Foto ${i + 1} da equipe`} className="h-24 w-24 object-cover rounded-lg border border-borda" />
            </a>
          </li>
        ))}
      </ul>
      <Botao variante="secundario" className="self-start text-sm" onClick={() => setLinks(null)}>Fechar fotos</Botao>
    </div>
  )
}
