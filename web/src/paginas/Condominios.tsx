import { useState } from 'react'
import Botao from '../componentes/Botao'
import { useCarregar } from '../componentes/Carregavel'
import CondominioForm from '../componentes/CondominioForm'
import { listarCondominios, type Condominio } from '../dados/clientes'
import { formatarCep, normalizar } from '../lib/formatos'

export default function Condominios() {
  const { dados, erro, recarregar } = useCarregar(listarCondominios)
  const [busca, setBusca] = useState('')
  const [editando, setEditando] = useState<Partial<Condominio> | null>(null)

  const lista = (dados ?? []).filter((c) =>
    normalizar(`${c.nome} ${c.complexo ?? ''} ${c.bairro ?? ''} ${c.cidade ?? ''}`).includes(normalizar(busca)))
  const complexos = [...new Set((dados ?? []).map((c) => c.complexo).filter((x): x is string => !!x))]

  return (
    <main className="p-4 sm:p-6 flex flex-col gap-4 max-w-3xl w-full mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-titulo font-bold text-3xl uppercase">Condomínios</h1>
        <Botao onClick={() => setEditando({})}>+ Novo condomínio</Botao>
      </div>
      {editando && (
        <section className="bg-white rounded-2xl border border-borda p-4">
          <h2 className="text-xl font-bold mb-3">{editando.id ? 'Editar condomínio' : 'Novo condomínio'}</h2>
          <CondominioForm
            inicial={editando}
            complexos={complexos}
            onSalvo={() => {
              setEditando(null)
              recarregar()
            }}
            onCancelar={() => setEditando(null)}
          />
        </section>
      )}
      <input className="campo" placeholder="Buscar por nome, complexo, bairro ou cidade" value={busca}
        onChange={(e) => setBusca(e.target.value)} aria-label="Buscar condomínio" />
      {erro && <p role="alert" className="text-erro">{erro}</p>}
      {!dados && !erro && <p className="text-suave">Carregando…</p>}
      {/* Tata 20/12: lista com rolagem própria; título e "+ Novo condomínio" ficam parados no alto */}
      <ul className="bg-white rounded-2xl border border-borda divide-y divide-borda max-h-[70vh] overflow-y-auto" aria-label="Lista de condomínios">
        {lista.map((c) => (
          <li key={c.id}>
            <button className="w-full min-h-11 text-left px-4 py-3 flex justify-between gap-3" onClick={() => setEditando(c)}>
              <span>
                <span className="font-semibold">{c.nome}</span>
                {c.complexo && <span className="ml-2 text-sm text-suave">Complexo {c.complexo}</span>}
                <span className="ml-2 text-sm text-suave">{c.tipo === 'casas' ? 'Casa' : 'Prédio'}</span>
                <span className="block text-sm text-suave">
                  {[c.rua && `${c.rua}${c.numero ? `, ${c.numero}` : ''}`, c.bairro, c.cidade].filter(Boolean).join(' · ')}
                </span>
              </span>
              <span className="text-sm text-suave whitespace-nowrap">
                {c.cep ? formatarCep(c.cep) : <span className="text-erro">sem CEP</span>}
              </span>
            </button>
          </li>
        ))}
        {dados && lista.length === 0 && <li className="px-4 py-3 text-suave">Nenhum condomínio encontrado.</li>}
      </ul>
    </main>
  )
}
