import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import AvisoPredios from '../componentes/AvisoPredios'
import BotaoFlutuante from '../componentes/BotaoFlutuante'
import BotaoExportarCadastros from '../componentes/BotaoExportarCadastros'
import { useCarregar } from '../componentes/Carregavel'
import { descreverLocal, listarClientes, listarFrequenciasClientes } from '../dados/clientes'
import { opcoesFiltroFrequencia } from '../lib/frequencia'
import { hojeISO } from '../lib/prestadores'
import { normalizar } from '../lib/formatos'
import AvisosDoAssunto from '../componentes/AvisosDoAssunto'

const nomesPets = (c: { pets?: { nome: string }[] | null }) => (c.pets ?? []).map((p) => p.nome).join(', ')

export default function Clientes() {
  const { dados, erro, recarregar } = useCarregar(listarClientes)
  const [busca, setBusca] = useState('')
  const navegar = useNavigate()
  const [inativos, setInativos] = useState(false)
  const [soPendencia, setSoPendencia] = useState(false)
  // Tata 22/12: filtro por frequência; só aparecem as que têm cliente (ativo, ou inativo com "Mostrar inativos")
  const frequencias = useCarregar(() => listarFrequenciasClientes(hojeISO()))
  // Tata 22/12: caixinhas, no mesmo padrão de "Só com pendência"; nenhuma marcada = todas
  const [frequenciasMarcadas, setFrequenciasMarcadas] = useState<string[]>([])
  const marcarFrequencia = (f: string, sim: boolean) => setFrequenciasMarcadas((l) => (sim ? [...l, f] : l.filter((x) => x !== f)))
  const freqDe = (id: string) => frequencias.dados?.get(id) ?? null
  const opcoesFreq = opcoesFiltroFrequencia((dados ?? []).filter((c) => inativos || c.ativo).map((c) => freqDe(c.id)))

  const lista = (dados ?? [])
    .filter((c) => inativos || c.ativo)
    .filter((c) => !soPendencia || c.completar_endereco || c.sem_contato)
    .filter((c) => !frequenciasMarcadas.length || frequenciasMarcadas.includes(freqDe(c.id) ?? ''))
    .filter((c) => normalizar(`${c.nome} ${descreverLocal(c)} ${c.rua ?? ''} ${c.numero ?? ''} ${nomesPets(c)}`).includes(normalizar(busca)))

  return (
    <main className="p-4 sm:p-6 flex flex-col gap-4 max-w-3xl lg:max-w-7xl w-full mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-titulo font-bold text-3xl uppercase">Clientes</h1>
        <div className="flex flex-wrap items-start gap-2">
          <BotaoExportarCadastros />
          {/* Tata 20/12: no celular o "+ Novo cliente" flutua no canto (BotaoFlutuante, no fim da tela) */}
          <Link to="/admin/clientes/novo" className="botao-principal hidden md:inline-flex items-center no-underline">
            + Novo cliente
          </Link>
        </div>
      </div>
      <AvisosDoAssunto assunto="clientes" />
      <AvisoPredios onMudou={recarregar} />
      {/* busca e filtros ficam parados no alto; só a lista anda (Thábata 16/12) */}
      <div className="sticky top-0 z-10 bg-fundo py-2 flex flex-col gap-1">
        <input className="campo lg:max-w-xl" placeholder="Buscar por nome, pet, condomínio, bairro ou rua" value={busca}
          onChange={(e) => setBusca(e.target.value)} aria-label="Buscar cliente" />
        <div className="flex flex-wrap gap-x-4">
          <label className="flex items-center gap-2 min-h-11">
            <input type="checkbox" className="size-5" checked={inativos} onChange={(e) => setInativos(e.target.checked)} />
            Mostrar inativos
          </label>
          <label className="flex items-center gap-2 min-h-11">
            <input type="checkbox" className="size-5" checked={soPendencia} onChange={(e) => setSoPendencia(e.target.checked)} />
            Só com pendência
          </label>
          {opcoesFreq.map((o) => (
            <label key={o.valor} className="flex items-center gap-2 min-h-11">
              <input type="checkbox" className="size-5" checked={frequenciasMarcadas.includes(o.valor)}
                onChange={(e) => marcarFrequencia(o.valor, e.target.checked)} />
              {o.rotulo}
            </label>
          ))}
          {dados && <span className="min-h-11 flex items-center text-sm text-suave">{lista.length} {lista.length === 1 ? 'cliente' : 'clientes'}</span>}
        </div>
      </div>
      {erro && <p role="alert" className="text-erro">{erro}</p>}
      {!dados && !erro && <p className="text-suave">Carregando…</p>}
      <ul className="bg-white rounded-2xl border border-borda divide-y divide-borda md:grid md:grid-cols-2 md:gap-2 md:divide-y-0 md:bg-transparent md:border-0 xl:grid-cols-3">
        {lista.map((c) => (
          <li key={c.id} className="md:bg-white md:border md:border-borda md:rounded-xl">
            <Link to={`/admin/clientes/${c.id}`} className="block min-h-11 px-4 py-3 text-escuro no-underline">
              <span className="font-semibold">{c.nome}</span>
              {!c.ativo && <span className="ml-2 text-sm text-suave">(inativo)</span>}
              {c.completar_endereco && <span className="ml-2 text-sm text-erro">completar endereço</span>}
              {c.sem_contato && <span className="ml-2 text-sm text-erro">sem contato</span>}
              <span className="block text-sm text-suave">{descreverLocal(c)}</span>
              {nomesPets(c) && <span className="block text-sm text-suave">Pets: {nomesPets(c)}</span>}
            </Link>
          </li>
        ))}
        {dados && lista.length === 0 && <li className="px-4 py-3 text-suave md:col-span-full">Nenhum cliente encontrado.</li>}
      </ul>
      <BotaoFlutuante aria-label="+ Novo cliente (celular)" onClick={() => navegar('/admin/clientes/novo')}>+ Novo cliente</BotaoFlutuante>
    </main>
  )
}
