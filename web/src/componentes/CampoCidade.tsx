import { useState } from 'react'
import ListaBusca from './ListaBusca'
import { CIDADES_FERIADO } from '../lib/feriados'

/** Cidade com lista suspensa e busca (as três cidades atendidas + a atual), digitando só cidade nova (R78). */
export default function CampoCidade({ valor, onChange }: { valor: string | null; onChange: (c: string | null) => void }) {
  const [novas, setNovas] = useState<string[]>([])
  const cidades = [...new Set([...CIDADES_FERIADO, ...(valor ? [valor] : []), ...novas])]
  return (
    <ListaBusca rotulo="Cidade" opcoes={cidades.map((c) => ({ valor: c, rotulo: c }))} valor={valor} onChange={onChange}
      onCriar={(c) => { setNovas((x) => [...x, c]); onChange(c) }} />
  )
}
