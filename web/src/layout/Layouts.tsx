import { useEffect, useState } from 'react'
import { Link, NavLink, Navigate, Outlet, useLocation } from 'react-router'
import { useSessao } from '../auth/sessao'
import { moduloLigado, useEmpresa, type Modulo, type NomesEmpresa } from '../lib/empresa'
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
      <MenuAdmin naoLidas={naoLidas} empresa={empresa} />
      <Outlet />
    </div>
  )
}

type ItemMenu = [para: string, rotulo: string]
type GrupoMenu = { rotulo: string; itens: ItemMenu[] }

/**
 * Menu do admin (Thábata 16/12, item 3): o do dia a dia fica à vista, com acesso direto a Relatórios e à Previsão
 * de despesas; o resto entra em três grupos. Nada some: só muda de lugar.
 */
export const MENU_ADMIN: (ItemMenu | GrupoMenu)[] = [
  ['/admin/painel', 'Painel'],
  ['/admin', 'Agenda'],
  ['/admin/encaixar', 'Pendências'],
  ['/admin/caixas', 'Caixas'],
  ['/admin/clientes', 'Clientes'],
  ['/admin/relatorios', 'Relatórios'],
  ['/admin/relatorios?aba=previsao', 'Previsão'],
  { rotulo: 'Financeiro', itens: [['/admin/fechamento', 'Fechamento e cobrança'], ['/admin/despesas', 'Despesas'], ['/admin/contas-a-pagar', 'Contas a pagar']] },
  { rotulo: 'Equipe', itens: [['/admin/prestadores', 'Prestadores'], ['/admin/prestadores/pagamento', 'Pagamento semanal'], ['/admin/pedidos', 'Pedidos da equipe']] },
  { rotulo: 'Configurações', itens: [['/admin/precos', 'Preços'], ['/admin/condominios', 'Condomínios'], ['/admin/cadastros', 'Cadastros'], ['/admin/acessos', 'Acessos']] },
  ['/admin/email', 'E-mail'],
]

/** Telas de cada módulo que liga e desliga (200200); as outras são do núcleo e sempre aparecem. */
const MODULO_DA_TELA: Record<string, Modulo> = {
  '/admin/relatorios?aba=previsao': 'financeiro',
  '/admin/despesas': 'financeiro',
  '/admin/contas-a-pagar': 'financeiro',
  '/admin/pedidos': 'pedidos_rotina',
  '/admin/email': 'email',
}

/** Menu do admin só com os módulos ligados; grupo que fica vazio some. */
export function menuDaEmpresa(e: NomesEmpresa): (ItemMenu | GrupoMenu)[] {
  const ligado = ([para]: ItemMenu) => !MODULO_DA_TELA[para] || moduloLigado(MODULO_DA_TELA[para], e)
  return MENU_ADMIN.flatMap((m): (ItemMenu | GrupoMenu)[] => {
    if (Array.isArray(m)) return ligado(m) ? [m] : []
    const itens = m.itens.filter(ligado)
    return itens.length ? [{ ...m, itens }] : []
  })
}

/** Se o item do menu é a tela aberta (a Previsão é uma aba dos Relatórios, pela query). */
export function itemAtivo(para: string, pathname: string, search: string): boolean {
  const [caminho, query] = para.split('?')
  const previsao = new URLSearchParams(search).get('aba') === 'previsao'
  if (caminho === '/admin/relatorios') return pathname === caminho && (query ? previsao : !previsao)
  if (caminho === '/admin') return pathname === '/admin' || pathname === '/admin/semana'
  if (caminho === '/admin/prestadores') return pathname.startsWith(caminho) && !pathname.startsWith('/admin/prestadores/pagamento')
  return pathname === caminho || pathname.startsWith(`${caminho}/`)
}

const CLASSE_ITEM = 'min-h-11 px-3 inline-flex items-center whitespace-nowrap font-semibold no-underline border-b-4'

function MenuAdmin({ naoLidas, empresa }: { naoLidas: number; empresa: NomesEmpresa }) {
  const { pathname, search } = useLocation()
  const [aberto, setAberto] = useState<string | null>(null)
  useEffect(() => setAberto(null), [pathname, search])
  useEffect(() => {
    if (!aberto) return
    const fechar = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !(e.target as Element).closest?.('[data-grupo-menu]')) setAberto(null)
    }
    document.addEventListener('mousedown', fechar)
    document.addEventListener('keydown', fechar)
    return () => { document.removeEventListener('mousedown', fechar); document.removeEventListener('keydown', fechar) }
  }, [aberto])
  const classe = (ativo: boolean) => `${CLASSE_ITEM} ${ativo ? 'border-amarelo text-escuro' : 'border-transparent text-suave'}`
  return (
    <nav aria-label="Menu" className="bg-white border-b border-borda px-2 sm:px-4 flex flex-wrap gap-x-1">
      {menuDaEmpresa(empresa).map((m) => {
        if (Array.isArray(m)) {
          const [para, rotulo] = m
          return (
            <Link key={para} to={para} className={classe(itemAtivo(para, pathname, search))}
              aria-current={itemAtivo(para, pathname, search) ? 'page' : undefined}>
              {para === '/admin/email' && naoLidas > 0 ? (
                <>{rotulo} <span className="ml-1 rounded-full bg-amarelo text-escuro text-sm px-2" aria-label={`${naoLidas} não lidas`}>{naoLidas}</span></>
              ) : rotulo}
            </Link>
          )
        }
        const ativo = m.itens.some(([para]) => itemAtivo(para, pathname, search))
        const estaAberto = aberto === m.rotulo
        return (
          <div key={m.rotulo} className="relative" data-grupo-menu>
            <button type="button" aria-expanded={estaAberto} className={classe(ativo)}
              onClick={() => setAberto(estaAberto ? null : m.rotulo)}>
              {m.rotulo} <span aria-hidden="true" className="ml-1">▾</span>
            </button>
            {estaAberto && (
              <ul className="absolute z-30 left-0 top-full min-w-56 bg-white border border-borda rounded-xl shadow-lg py-1">
                {m.itens.map(([para, rotulo]) => (
                  <li key={para}>
                    <Link to={para} aria-current={itemAtivo(para, pathname, search) ? 'page' : undefined}
                      className={`min-h-11 px-4 flex items-center no-underline font-semibold ${itemAtivo(para, pathname, search) ? 'bg-amarelo text-escuro' : 'text-escuro hover:bg-fundo'}`}>
                      {rotulo}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )
      })}
    </nav>
  )
}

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
  const empresa = useEmpresa()
  const rotina = moduloLigado('pedidos_rotina', empresa)
  const abas = [['/van', 'Hoje'], ['/van/caixa', 'Caixa'], ...(rotina ? [['/van/pedidos', 'Pedidos'], ['/van/rotina', 'Rotina']] : []),
    ...(abaPonto && moduloLigado('ponto', empresa) ? [['/van/ponto', 'Ponto']] : [])]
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
