import { useEffect, useState } from 'react'
import { NavLink, Navigate, Outlet, useLocation } from 'react-router'
import { useSessao } from '../auth/sessao'
import { useEmpresa } from '../lib/empresa'
import RespostasVan from '../componentes/RespostasVan'
import { carregarPonto, mostrarAbaPonto } from '../dados/ponto'
import { useHoje } from '../lib/useHoje'
import { useNaoLidas, useVigiarNaoLidas } from '../lib/naoLidas'
import type { Perfil } from '../lib/login'
import { rotaInicial } from '../lib/login'

function Carregando() {
  return <p className="min-h-dvh flex items-center justify-center text-suave">Carregando…</p>
}

/** Só deixa passar quem está logado com o perfil certo. */
export function Protegida({ perfil }: { perfil: Perfil }) {
  const { carregando, usuario } = useSessao()
  if (carregando) return <Carregando />
  if (!usuario) return <Navigate to="/entrar" replace />
  if (usuario.perfil !== perfil) return <Navigate to={rotaInicial(usuario.perfil)} replace />
  return <Outlet />
}

export function Inicio() {
  const { carregando, usuario } = useSessao()
  if (carregando) return <Carregando />
  return <Navigate to={rotaInicial(usuario?.perfil)} replace />
}

export function LayoutAdmin() {
  const { usuario, sair } = useSessao()
  const empresa = useEmpresa()
  useVigiarNaoLidas(usuario?.perfil === 'admin')
  const naoLidas = useNaoLidas()['INBOX'] ?? 0
  return (
    <div className="min-h-dvh bg-fundo text-escuro flex flex-col">
      <div className="bg-escuro text-amarelo px-4 sm:px-6 py-2 flex items-center justify-between gap-3">
        <span className="font-titulo font-bold text-lg uppercase tracking-wider">{empresa.nome}</span>
        <span className="flex items-center gap-3 text-sm text-white">
          {usuario?.nome}
          <button onClick={sair} className="botao-secundario-escuro">
            Sair
          </button>
        </span>
      </div>
      <nav aria-label="Menu" className="bg-white border-b border-borda px-2 sm:px-4 flex gap-1 overflow-x-auto">
        {MENU_ADMIN.map(([para, rotulo]) => (
          <NavLink
            key={para}
            to={para}
            end={para === '/admin'}
            className={({ isActive }) =>
              `min-h-11 px-3 inline-flex items-center whitespace-nowrap font-semibold no-underline border-b-4 ${
                isActive ? 'border-amarelo text-escuro' : 'border-transparent text-suave'
              }`
            }
          >
            {para === '/admin/email' && naoLidas > 0 ? (
              <>{rotulo} <span className="ml-1 rounded-full bg-amarelo text-escuro text-sm px-2" aria-label={`${naoLidas} não lidas`}>{naoLidas}</span></>
            ) : rotulo}
          </NavLink>
        ))}
      </nav>
      <Outlet />
    </div>
  )
}

const MENU_ADMIN: [string, string][] = [
  ['/admin', 'Agenda'],
  ['/admin/encaixar', 'Pendências'],
  ['/admin/caixas', 'Caixas'],
  ['/admin/pedidos', 'Pedidos da equipe'],
  ['/admin/fechamento', 'Fechamento'],
  ['/admin/despesas', 'Despesas'],
  ['/admin/contas-a-pagar', 'Contas a pagar'],
  ['/admin/relatorios', 'Relatórios'],
  ['/admin/clientes', 'Clientes'],
  ['/admin/condominios', 'Condomínios'],
  ['/admin/precos', 'Preços'],
  ['/admin/prestadores', 'Prestadores'],
  ['/admin/email', 'E-mail'],
  ['/admin/cadastros', 'Cadastros'],
  ['/admin/acessos', 'Acessos'],
]

/** Se a aba Ponto aparece: confere a escala de hoje ao abrir, ao trocar de aba e quando o dia vira. */
function useAbaPonto(): boolean {
  const hoje = useHoje()
  const { pathname } = useLocation()
  const [mostrar, setMostrar] = useState(false)
  useEffect(() => {
    let vivo = true
    carregarPonto(hoje).then(
      (d) => { if (vivo) setMostrar(mostrarAbaPonto(d, false)) },
      () => { if (vivo) setMostrar(mostrarAbaPonto(null, true)) },
    )
    return () => { vivo = false }
  }, [hoje, pathname])
  return mostrar
}

export function LayoutVan() {
  const { usuario } = useSessao()
  const abaPonto = useAbaPonto()
  const abas = [['/van', 'Hoje'], ['/van/caixa', 'Caixa'], ['/van/pedidos', 'Pedidos'], ['/van/rotina', 'Rotina'], ...(abaPonto ? [['/van/ponto', 'Ponto']] : [])]
  return (
    <div className="min-h-dvh bg-fundo text-escuro flex flex-col">
      <header className="bg-escuro text-white px-4 py-2 flex items-center justify-between gap-2">
        <p className="font-titulo font-bold text-xl uppercase tracking-wide text-amarelo">{usuario?.nome}</p>
        <nav aria-label="App da van" className="flex flex-wrap justify-end gap-1">
          {abas.map(([para, rotulo]) => (
            <NavLink key={para} to={para} end
              className={({ isActive }) => `min-h-11 px-3 inline-flex items-center rounded-lg font-bold no-underline ${isActive ? 'bg-amarelo text-escuro' : 'text-white'}`}>
              {rotulo}
            </NavLink>
          ))}
        </nav>
      </header>
      <RespostasVan />
      <Outlet />
    </div>
  )
}
