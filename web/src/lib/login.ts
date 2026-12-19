// Por trás de cada login ("VAN 01", "admin", "dev") existe um e-mail interno no Supabase Auth.
// O e-mail nunca recebe mensagem: serve só de identificador.
// Domínio configurável por instalação (U40): VITE_DOMINIO_LOGIN, com o de hoje como padrão.
export const DOMINIO_LOGIN: string = import.meta.env.VITE_DOMINIO_LOGIN?.trim() || 'acesso.studiopetmovel.com.br'

/**
 * Converte o nome digitado na tela de login no e-mail interno.
 * Não diferencia maiúsculas nem espaços: "VAN 01", "van01", "Van 1" → van01@…; o e-mail inteiro também vale.
 * Devolve null se não sobrar nada aproveitável.
 */
export function loginParaEmail(nome: string): string | null {
  // quem digita o e-mail inteiro ("dev@acesso.studiopetmovel.com.br"): vale o que vem antes do @
  const limpo = nome.split('@')[0]
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
  if (!limpo) return null
  const van = /^van0*(\d{1,2})$/.exec(limpo)
  const usuario = van ? `van${van[1].padStart(2, '0')}` : limpo
  return `${usuario}@${DOMINIO_LOGIN}`
}

export type Perfil = 'admin' | 'van'

/** Para onde cada perfil vai depois de entrar. */
export function rotaInicial(perfil: Perfil | null | undefined): string {
  if (perfil === 'admin') return '/admin/painel' // tela inicial do admin: Painel do negócio (Tata 19/12)
  if (perfil === 'van') return '/van'
  return '/entrar'
}
