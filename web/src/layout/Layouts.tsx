import { useCallback, useEffect, useState } from 'react'
import { Link, NavLink, Navigate, Outlet, useLocation } from 'react-router'
import { useSessao } from '../auth/sessao'
import { moduloLigado, useEmpresa, type Modulo, type NomesEmpresa } from '../lib/empresa'
import RespostasVan from '../componentes/RespostasVan'
import AvisoSuporte from '../componentes/AvisoSuporte'
import SairVan from '../componentes/SairVan'
import { AntesDeIrEmbora, Bolinha, useLembretesVan } from '../componentes/LembretesVan'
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
  const email = moduloLigado('email', empresa)
  return (
    <div className="admin min-h-dvh bg-fundo text-escuro flex flex-col pb-[calc(3.5rem+env(safe-area-inset-bottom))] lg:pb-0">
      <div className="bg-escuro text-amarelo px-4 sm:px-6 py-2 flex items-center justify-between gap-3">
        <Link to="/admin/painel" className="font-titulo font-bold text-lg uppercase tracking-wider text-amarelo! no-underline">{empresa.nome}</Link>
        <span className="flex items-center gap-3 text-sm text-white">
          {email && <LinkEmail naoLidas={naoLidas} />}
          <span className="hidden sm:inline">{usuario?.nome}</span>
          <button onClick={sair} className="botao-secundario-escuro">
            Sair
          </button>
        </span>
      </div>
      <MenuAdmin empresa={empresa} />
      <AvisoSuporte />
      <Outlet />
      <BarraAdmin empresa={empresa} />
    </div>
  )
}

/** E-mail saiu do menu (Tata 19/12): envelope no cabeçalho com o número de não lidas. */
function LinkEmail({ naoLidas }: { naoLidas: number }) {
  const { pathname } = useLocation()
  const ativo = pathname.startsWith('/admin/email')
  return (
    <Link to="/admin/email" aria-current={ativo ? 'page' : undefined}
      aria-label={naoLidas > 0 ? `E-mail, ${naoLidas} não lidas` : 'E-mail'}
      className={`min-h-11 min-w-11 px-2 inline-flex items-center justify-center gap-1 rounded-lg no-underline ${ativo ? 'bg-amarelo text-escuro!' : 'text-white!'}`}>
      <Icone nome="email" />
      {naoLidas > 0 && <span className="rounded-full bg-amarelo text-escuro text-sm font-bold px-2">{naoLidas}</span>}
    </Link>
  )
}

type ItemMenu = [para: string, rotulo: string]
type GrupoMenu = { rotulo: string; itens: ItemMenu[] }

/**
 * Menu do admin (Tata 19/12, proposta aceita "opção B"): as 5 telas do dia a dia (Painel primeiro) ficam sempre à vista e o resto
 * entra em 3 grupos. Tela larga (≥ 1024 px): tudo numa linha no topo, cada grupo abre uma lista. Tela estreita
 * (celular, tablet em pé): barra fixa embaixo com as 5 telas + "Mais", que abre os grupos. E-mail vai para o cabeçalho.
 * Os endereços não mudaram. Telas que só abriam por dentro de outras (Enviar cobranças, Ponto, Reservas) ganharam
 * lugar; Fatura do cartão e Extrato bancário são abas de Cartão e banco (Tata 19/12); Semana e Lembretes continuam dentro da Agenda.
 */
export const PRINCIPAIS: ItemMenu[] = [
  ['/admin/painel', 'Painel'], // Tata 19/12: direto no menu, antes da Agenda (tela inicial)
  ['/admin', 'Agenda'],
  ['/admin/encaixar', 'Pendências'],
  ['/admin/clientes', 'Clientes'],
  ['/admin/caixas', 'Caixa das vans'],
  ['/admin/pedidos', 'Pedidos da equipe'], // Tata 19/12: ao lado do Caixa das vans; no celular estreito fica no Mais
  ['/admin/relatorios', 'Relatórios'], // U86: link direto (o grupo Gestão acabou); no celular estreito fica no Mais
]

export const GRUPOS: GrupoMenu[] = [
  { rotulo: 'Financeiro', itens: [['/admin/fechamento', 'Fechamento'], ['/admin/cobrancas', 'Cobranças'], ['/admin/despesas', 'Despesas'],
    ['/admin/contabilidade', 'Cartão e banco'], ['/admin/relatorios?aba=andamento', 'Andamento do mês'], ['/admin/relatorios?aba=proximo', 'Próximo mês'],
    ['/admin/giro', 'Giro']] },
  // Tata 20/12: só Prestadores e Parceiros; Pagamento semanal, Ponto e Reservas abrem pelos botões da tela Prestadores
  { rotulo: 'Equipe', itens: [['/admin/prestadores', 'Prestadores'], ['/admin/parceiros', 'Parceiros']] },
  { rotulo: 'Configurações', itens: [['/admin/precos', 'Preços'], ['/admin/condominios', 'Condomínios'], ['/admin/cadastros', 'Cadastros'], ['/admin/acessos', 'Acessos']] },
]

/** Tudo o que o menu tem (o e-mail fica no cabeçalho). */
export const MENU_ADMIN: (ItemMenu | GrupoMenu)[] = [...PRINCIPAIS, ...GRUPOS]

/** Telas de cada módulo que liga e desliga (200200); as outras são do núcleo e sempre aparecem. */
const MODULO_DA_TELA: Record<string, Modulo> = {
  '/admin/relatorios?aba=andamento': 'financeiro',
  '/admin/relatorios?aba=proximo': 'financeiro',
  '/admin/giro': 'financeiro',
  '/admin/despesas': 'financeiro',
  '/admin/contas-a-pagar': 'financeiro',
  '/admin/contabilidade': 'financeiro',
  '/admin/fatura-cartao': 'financeiro',
  '/admin/extrato-banco': 'financeiro',
  '/admin/prestadores/ponto': 'ponto',
  '/admin/pedidos': 'pedidos_rotina',
  '/admin/email': 'email',
}

const telaLigada = (e: NomesEmpresa) => ([para]: ItemMenu) => !MODULO_DA_TELA[para] || moduloLigado(MODULO_DA_TELA[para], e)

/** Grupos só com os módulos ligados; grupo que fica vazio some. */
export function gruposDaEmpresa(e: NomesEmpresa): GrupoMenu[] {
  return GRUPOS.map((g) => ({ ...g, itens: g.itens.filter(telaLigada(e)) })).filter((g) => g.itens.length)
}

/** Telas do dia a dia, só com os módulos ligados (Pedidos da equipe some com pedidos_rotina desligado). */
export function principaisDaEmpresa(e: NomesEmpresa): ItemMenu[] {
  return PRINCIPAIS.filter(telaLigada(e))
}

/** Menu do admin só com os módulos ligados (o e-mail entra se o módulo estiver ligado, como no cabeçalho). */
export function menuDaEmpresa(e: NomesEmpresa): (ItemMenu | GrupoMenu)[] {
  const email: ItemMenu[] = telaLigada(e)(['/admin/email', 'E-mail']) ? [['/admin/email', 'E-mail']] : []
  return [...principaisDaEmpresa(e), ...gruposDaEmpresa(e), ...email]
}

/** Se o item do menu é a tela aberta (a Previsão é uma aba dos Relatórios, pela query). */
export function itemAtivo(para: string, pathname: string, search: string): boolean {
  const [caminho, query] = para.split('?')
  // Relatórios: Andamento e Próximo mês têm item próprio (até a U87); as outras abas marcam "Relatórios"
  if (caminho === '/admin/relatorios') {
    const aba = new URLSearchParams(search).get('aba')
    const abaDoItem = new URLSearchParams(query ?? '').get('aba')
    // ?aba=previsao (links antigos) conta como "Andamento do mês"
    const abaAberta = aba === 'previsao' ? 'andamento' : aba
    return pathname === caminho && (abaDoItem ? abaAberta === abaDoItem : !abaAberta || !['andamento', 'proximo'].includes(abaAberta))
  }
  if (caminho === '/admin') return pathname === '/admin' || pathname === '/admin/semana' || pathname === '/admin/lembretes'
  if (caminho === '/admin/fechamento') return pathname.startsWith(caminho) || pathname.startsWith('/admin/faturas/')
  if (caminho === '/admin/despesas') return pathname.startsWith(caminho) || pathname.startsWith('/admin/contas-a-pagar')
  return pathname === caminho || pathname.startsWith(`${caminho}/`)
}

const ICONES: Record<string, string> = {
  '/admin/painel': 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  '/admin': 'M3 7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM3 10h18M8 3v4M16 3v4',
  '/admin/encaixar': 'M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01',
  '/admin/clientes': 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c1-4 4-6 8-6s7 2 8 6',
  '/admin/caixas': 'M2 8a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2zM12 15a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  '/admin/pedidos': 'M21 12a8 8 0 0 1-11.5 7.2L4 21l1.8-5.5A8 8 0 1 1 21 12z',
  '/admin/relatorios': 'M6 3h9l4 4v14H6zM14 3v5h5M9 12h7M9 16h7',
  mais: 'M4 7h16M4 12h16M4 17h16',
  email: 'M3 6h18v12H3zM3 7l9 6 9-6',
}

function Icone({ nome }: { nome: string }) {
  return (
    <svg viewBox="0 0 24 24" className="size-5 shrink-0" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={ICONES[nome]} />
    </svg>
  )
}

/** Fecha com Esc ou clique fora do elemento marcado com o atributo. */
function useFecharFora(aberto: boolean, atributo: string, fechar: () => void) {
  useEffect(() => {
    if (!aberto) return
    const f = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !(e.target as Element).closest?.(`[${atributo}]`)) fechar()
    }
    document.addEventListener('mousedown', f)
    document.addEventListener('keydown', f)
    return () => { document.removeEventListener('mousedown', f); document.removeEventListener('keydown', f) }
  }, [aberto, atributo, fechar])
}

const CLASSE_ITEM = 'min-h-11 px-2 xl:px-3 text-[15px] xl:text-base inline-flex items-center whitespace-nowrap font-semibold no-underline border-b-4'

/** Menu do topo, só em tela larga (≥ 1024 px). */
function MenuAdmin({ empresa }: { empresa: NomesEmpresa }) {
  const { pathname, search } = useLocation()
  const [aberto, setAberto] = useState<string | null>(null)
  useEffect(() => setAberto(null), [pathname, search])
  const fechar = useCallback(() => setAberto(null), [])
  useFecharFora(aberto !== null, 'data-grupo-menu', fechar)
  const classe = (ativo: boolean) => `${CLASSE_ITEM} ${ativo ? 'border-amarelo text-escuro!' : 'border-transparent text-suave! hover:text-escuro!'}`
  const grupos = gruposDaEmpresa(empresa)
  return (
    <nav aria-label="Menu" className="hidden lg:flex bg-white border-b border-borda px-2 xl:px-4 gap-x-0.5 xl:gap-x-1">
      {principaisDaEmpresa(empresa).map(([para, rotulo]) => (
        <Link key={para} to={para} className={classe(itemAtivo(para, pathname, search))}
          aria-current={itemAtivo(para, pathname, search) ? 'page' : undefined}>
          {rotulo}
        </Link>
      ))}
      {grupos.map((m, i) => {
        const ativo = m.itens.some(([para]) => itemAtivo(para, pathname, search))
        const estaAberto = aberto === m.rotulo
        return (
          <div key={m.rotulo} className="relative" data-grupo-menu>
            <button type="button" aria-expanded={estaAberto} className={classe(ativo)}
              onClick={() => setAberto(estaAberto ? null : m.rotulo)}>
              {m.rotulo} <span aria-hidden="true" className="ml-1">▾</span>
            </button>
            {estaAberto && (
              <ul className={`absolute z-30 top-full min-w-56 bg-white border border-borda rounded-xl shadow-lg py-1 ${i === grupos.length - 1 ? 'right-0' : 'left-0'}`}>
                {m.itens.map(([para, rotulo]) => <ItemGrupo key={para} para={para} rotulo={rotulo} />)}
              </ul>
            )}
          </div>
        )
      })}
    </nav>
  )
}

function ItemGrupo({ para, rotulo }: { para: string; rotulo: string }) {
  const { pathname, search } = useLocation()
  const ativo = itemAtivo(para, pathname, search)
  return (
    <li>
      <Link to={para} aria-current={ativo ? 'page' : undefined}
        className={`min-h-11 px-4 flex items-center no-underline font-semibold ${ativo ? 'bg-amarelo text-escuro!' : 'text-escuro! hover:bg-fundo'}`}>
        {rotulo}
      </Link>
    </li>
  )
}

/** Barra fixa embaixo, só em tela estreita (< 1024 px): telas do dia a dia + "Mais" com os grupos. */
function BarraAdmin({ empresa }: { empresa: NomesEmpresa }) {
  const { pathname, search } = useLocation()
  const [mais, setMais] = useState(false)
  useEffect(() => setMais(false), [pathname, search])
  const fechar = useCallback(() => setMais(false), [])
  useFecharFora(mais, 'data-menu-mais', fechar)
  const grupos = gruposDaEmpresa(empresa)
  const principais = principaisDaEmpresa(empresa)
  // Celular estreito (< 768 px): Pedidos da equipe e Relatórios (U86) saem da barra e vão para o alto do Mais, para a barra não apertar
  const SO_NO_MAIS_NO_CELULAR = ['/admin/pedidos', '/admin/relatorios']
  const extra = principais.filter(([para]) => SO_NO_MAIS_NO_CELULAR.includes(para))
  const noMais = grupos.some((g) => g.itens.some(([para]) => itemAtivo(para, pathname, search)))
  const extraAtivo = extra.some(([para]) => itemAtivo(para, pathname, search))
  const classe = (ativo: boolean) =>
    `min-h-14 flex-1 min-w-0 flex flex-col items-center justify-center gap-0.5 px-0.5 text-xs font-semibold leading-tight text-center no-underline ${ativo ? 'text-escuro! shadow-[inset_0_3px_0_var(--color-amarelo)]' : 'text-suave!'}`
  return (
    <div className="lg:hidden" data-menu-mais>
      {mais && (
        <>
          <div className="fixed inset-0 z-30 bg-black/25" aria-hidden="true" onClick={fechar} />
          <nav aria-label="Mais telas"
            className="fixed inset-x-0 z-40 bottom-[calc(3.5rem+env(safe-area-inset-bottom))] max-h-[75dvh] overflow-y-auto bg-white rounded-t-2xl shadow-[0_-8px_24px_rgba(0,0,0,0.18)] px-4 py-3 grid md:grid-cols-2 gap-x-6">
            {extra.length > 0 && (
              <ul className="md:hidden divide-y divide-borda">
                {extra.map(([para, rotulo]) => <ItemGrupo key={para} para={para} rotulo={rotulo} />)}
              </ul>
            )}
            {grupos.map((g) => (
              <section key={g.rotulo} aria-label={g.rotulo}>
                <h2 className="mt-2 text-sm font-bold font-texto text-amarelo-escuro">{g.rotulo}</h2>
                <ul className="divide-y divide-borda">
                  {g.itens.map(([para, rotulo]) => <ItemGrupo key={para} para={para} rotulo={rotulo} />)}
                </ul>
              </section>
            ))}
          </nav>
        </>
      )}
      <nav aria-label="Menu" className="fixed inset-x-0 bottom-0 z-40 bg-white border-t border-borda flex pb-[env(safe-area-inset-bottom)]">
        {principais.map(([para, rotulo]) => {
          const ativo = !mais && itemAtivo(para, pathname, search)
          return (
            <Link key={para} to={para} aria-current={ativo ? 'page' : undefined}
              className={`${classe(ativo)} ${SO_NO_MAIS_NO_CELULAR.includes(para) ? 'hidden md:flex' : ''}`}>
              <Icone nome={para} />{para === '/admin/pedidos' ? 'Pedidos' : rotulo}
            </Link>
          )
        })}
        <button type="button" aria-expanded={mais} className={`${classe(mais || noMais)} ${extraAtivo && !mais ? 'max-md:text-escuro! max-md:shadow-[inset_0_3px_0_var(--color-amarelo)]' : ''}`}
          onClick={() => setMais(!mais)}>
          <Icone nome="mais" />Mais
        </button>
      </nav>
    </div>
  )
}

export function LayoutVan() {
  const { usuario } = useSessao()
  const empresa = useEmpresa()
  const rotina = moduloLigado('pedidos_rotina', empresa)
  // Tata 21/12: número na Rotina e aviso no Caixa e no Ponto até a equipe terminar (só dentro do app, sem som)
  const { abaPonto, lembretes } = useLembretesVan(usuario?.van_id ?? null, rotina)
  const bolinha = (para: string) => {
    if (para === '/van/rotina' && lembretes.rotina) return <Bolinha valor={lembretes.rotina} rotulo={`${lembretes.rotina} a fazer`} />
    if (para === '/van/caixa' && lembretes.caixa) return <Bolinha valor="!" rotulo="falta conferir" />
    if (para === '/van/ponto' && lembretes.ponto) return <Bolinha valor={lembretes.ponto} rotulo={`${lembretes.ponto} sem saída`} />
    return null
  }
  const comPonto = abaPonto && moduloLigado('ponto', empresa)
  // Tata 20/12: Hoje, Caixa e Ponto são as prioritárias e ficam na primeira linha.
  const abas = [['/van', 'Hoje'], ['/van/caixa', 'Caixa'], ...(comPonto ? [['/van/ponto', 'Ponto']] : []),
    ...(rotina ? [['/van/pedidos', 'Pedidos'], ['/van/rotina', 'Rotina']] : []), ['/van/documento', 'Documento']]
  const prioritarias = new Set(['/van', '/van/caixa', '/van/ponto'])
  // Com 5 abas (sem Ponto): Hoje e Caixa ocupam metade cada; as outras três dividem a linha de baixo.
  // Com 6 abas: as três prioritárias ficam na primeira linha, um pouco mais altas.
  const tamanhoAba = (para: string) => {
    if (abas.length === 4) return 'basis-[calc(50%-0.25rem)]'
    if (abas.length === 5 && prioritarias.has(para)) return 'basis-[calc(50%-0.25rem)]'
    return 'basis-[calc(33.333%-0.25rem)]'
  }
  return (
    <div className="min-h-dvh bg-fundo text-escuro flex flex-col">
      {/* Tata 20/12 (opção C): nome numa linha e as abas numa grade de 3 colunas embaixo, botões do mesmo tamanho.
          Com 4 abas fica 2 × 2; numa última linha incompleta, os botões crescem para não deixar buraco. */}
      <header className="bg-escuro text-white">
        <p className="px-4 py-2 font-titulo font-bold text-xl uppercase tracking-wide text-amarelo">{usuario?.nome}</p>
        <nav aria-label="App da van" className="flex flex-wrap gap-1 px-2 pb-2">
          {abas.map(([para, rotulo]) => (
            <NavLink key={para} to={para} end
              className={({ isActive }) => `${tamanhoAba(para)} grow ${abas.length === 6 && prioritarias.has(para) ? 'min-h-14 text-lg' : 'min-h-11'} px-2 inline-flex items-center justify-center rounded-lg font-bold no-underline ${isActive ? 'bg-amarelo text-escuro' : 'bg-white/10 text-white'}`}>
              {rotulo}{bolinha(para)}
            </NavLink>
          ))}
        </nav>
      </header>
      <AntesDeIrEmbora lembretes={lembretes} />
      <RespostasVan />
      <Outlet />
      <SairVan />
    </div>
  )
}
