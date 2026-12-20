import { useState } from 'react'
import { Link } from 'react-router'
import { useCarregar } from '../componentes/Carregavel'
import { listarPrestadores } from '../dados/prestadores'
import { formatarReais, normalizar } from '../lib/formatos'
import { formatarData } from '../lib/precos'
import { hojeISO, rotuloForma, rotuloFuncao, valorVigente } from '../lib/prestadores'
import { moduloLigado, useEmpresa } from '../lib/empresa'

export default function Prestadores() {
  const { dados, erro } = useCarregar(listarPrestadores)
  const [busca, setBusca] = useState('')
  const [inativos, setInativos] = useState(false)
  const hoje = hojeISO()
  // Pagamento semanal, Ponto e Reservas saíram do menu Equipe e abrem só por aqui (Tata 20/12); Ponto só com o módulo ligado
  const ponto = moduloLigado('ponto', useEmpresa())

  const lista = (dados ?? [])
    .filter((p) => inativos || p.ativo)
    .filter((p) => normalizar(`${p.nome} ${rotuloFuncao(p.funcao)}`).includes(normalizar(busca)))

  return (
    <main className="p-4 sm:p-6 flex flex-col gap-4 max-w-3xl w-full mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-titulo font-bold text-3xl uppercase">Prestadores</h1>
        <div className="flex flex-wrap gap-2">
          <Link to="/admin/prestadores/pagamento" className="botao-secundario inline-flex items-center no-underline">
            Pagamento semanal
          </Link>
          {ponto && (
            <Link to="/admin/prestadores/ponto" className="botao-secundario inline-flex items-center no-underline">
              Ponto
            </Link>
          )}
          <Link to="/admin/prestadores/reservas" className="botao-secundario inline-flex items-center no-underline">
            Reservas de férias
          </Link>
          <Link to="/admin/prestadores/novo" className="botao-principal inline-flex items-center no-underline">
            + Novo prestador
          </Link>
        </div>
      </div>
      <input className="campo" placeholder="Buscar por nome ou função" value={busca}
        onChange={(e) => setBusca(e.target.value)} aria-label="Buscar prestador" />
      <label className="flex items-center gap-2 min-h-11">
        <input type="checkbox" className="size-5" checked={inativos} onChange={(e) => setInativos(e.target.checked)} />
        Mostrar inativos
      </label>
      {erro && <p role="alert" className="text-erro">{erro}</p>}
      {!dados && !erro && <p className="text-suave">Carregando…</p>}
      <ul className="bg-white rounded-2xl border border-borda divide-y divide-borda rolagem">
        {lista.map((p) => {
          const v = valorVigente(p.valores, hoje)
          const proximo = v ? null : [...p.valores].sort((a, b) => a.vigencia_inicio.localeCompare(b.vigencia_inicio))[0]
          return (
            <li key={p.id}>
              <Link to={`/admin/prestadores/${p.id}`} className="block min-h-11 px-4 py-3 text-escuro no-underline">
                <span className="font-semibold">{p.nome}</span>
                {!p.ativo && <span className="ml-2 text-sm text-suave">(inativo)</span>}
                <span className="block text-sm text-suave">
                  {rotuloFuncao(p.funcao)} ·{' '}
                  {p.sem_custo
                    ? 'Dono, sem custo'
                    : v
                    ? `${formatarReais(v.valor)} ${p.forma_pagamento === 'hora' ? 'por hora' : 'por diária'}`
                    : proximo
                      ? `${formatarReais(proximo.valor)} a partir de ${formatarData(proximo.vigencia_inicio)}`
                      : `${rotuloForma(p.forma_pagamento)}, sem valor cadastrado`}
                </span>
              </Link>
            </li>
          )
        })}
        {dados && lista.length === 0 && <li className="px-4 py-3 text-suave">Nenhum prestador encontrado.</li>}
      </ul>
    </main>
  )
}
