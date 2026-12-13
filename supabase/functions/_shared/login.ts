// Cópia da regra de web/src/lib/login.ts (a Edge Function não importa o front).
// O teste web/src/lib/login.test.ts confere que as duas dão o mesmo resultado.
// Domínio configurável por instalação (U40): DOMINIO_LOGIN nos segredos da função, com o de hoje como padrão.
// Fora do Deno (o teste do front importa este arquivo) vale o padrão.
const ambiente = (globalThis as { Deno?: { env: { get(k: string): string | undefined } } }).Deno?.env
export const DOMINIO_LOGIN: string = ambiente?.get('DOMINIO_LOGIN')?.trim() || 'acesso.studiopetmovel.com.br'

export function loginParaEmail(nome: string): string | null {
  const limpo = nome
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
  if (!limpo) return null
  const van = /^van0*(\d{1,2})$/.exec(limpo)
  const usuario = van ? `van${van[1].padStart(2, '0')}` : limpo
  return `${usuario}@${DOMINIO_LOGIN}`
}

/** Validação do pedido, sem depender do Deno (testada no Vitest). */
export type Pedido =
  | { acao: 'criar'; login: string; nome: string; perfil: 'admin' | 'van'; van_id?: string | null; senha: string }
  | { acao: 'senha'; usuario_id: string; senha: string }
  | { acao: 'ativo'; usuario_id: string; ativo: boolean }

export const SENHA_MINIMA = 6

export function validarPedido(corpo: unknown): { pedido: Pedido } | { erro: string } {
  const c = (corpo ?? {}) as Record<string, unknown>
  const texto = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
  const uuid = (v: unknown) => /^[0-9a-f-]{36}$/i.test(texto(v))
  const senhaOk = (v: unknown) => typeof v === 'string' && v.length >= SENHA_MINIMA

  if (c.acao === 'criar') {
    if (!loginParaEmail(texto(c.login))) return { erro: 'Informe o nome de acesso.' }
    if (!texto(c.nome)) return { erro: 'Informe o nome.' }
    if (c.perfil !== 'admin' && c.perfil !== 'van') return { erro: 'Perfil inválido.' }
    if (c.perfil === 'van' && !uuid(c.van_id)) return { erro: 'Escolha a van.' }
    if (!senhaOk(c.senha)) return { erro: `A senha precisa de pelo menos ${SENHA_MINIMA} caracteres.` }
    return {
      pedido: {
        acao: 'criar', login: texto(c.login), nome: texto(c.nome), perfil: c.perfil,
        van_id: c.perfil === 'van' ? texto(c.van_id) : null, senha: c.senha as string,
      },
    }
  }
  if (c.acao === 'senha') {
    if (!uuid(c.usuario_id)) return { erro: 'Usuário inválido.' }
    if (!senhaOk(c.senha)) return { erro: `A senha precisa de pelo menos ${SENHA_MINIMA} caracteres.` }
    return { pedido: { acao: 'senha', usuario_id: texto(c.usuario_id), senha: c.senha as string } }
  }
  if (c.acao === 'ativo') {
    if (!uuid(c.usuario_id)) return { erro: 'Usuário inválido.' }
    if (typeof c.ativo !== 'boolean') return { erro: 'Informe se o acesso fica ativo.' }
    return { pedido: { acao: 'ativo', usuario_id: texto(c.usuario_id), ativo: c.ativo } }
  }
  return { erro: 'Ação desconhecida.' }
}

// Mensagens quando a troca de senha ou o bloqueio dão certo só pela metade
export const ERRO_SESSOES_SENHA =
  'Senha trocada, mas não foi possível tirar os aparelhos do sistema. Tente trocar a senha de novo.'
export const ERRO_SESSOES_DESATIVAR =
  'Acesso desativado, mas não foi possível tirar os aparelhos do sistema. Tente desativar de novo.'
export const ERRO_BLOQUEIO = 'O acesso foi marcado como inativo, mas o login não foi bloqueado. Tente de novo.'
export const ERRO_DESBLOQUEIO = 'O acesso foi reativado, mas o login continua bloqueado. Tente reativar de novo.'
