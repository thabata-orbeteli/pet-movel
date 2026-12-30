export type ErroBanco = { code?: string; message?: string; name?: string } | null | undefined

export type ContextoErro = 'endereco'

const GENERICA = 'Não foi possível salvar. Tente de novo.'

function erroDeRede(e: NonNullable<ErroBanco>): boolean {
  if (e.name === 'TypeError' || (typeof TypeError !== 'undefined' && e instanceof TypeError)) return true
  return /failed to fetch|networkerror|network request failed|load failed/i.test(e.message ?? '')
}

/**
 * Mensagem em português para erros do banco/rede. Nunca devolve texto cru em inglês.
 * `contexto` acrescenta dica específica (ex.: 'endereco' → "Confira o CEP.").
 */
export function mensagemErro(e: ErroBanco, contexto?: ContextoErro): string {
  if (!e) return GENERICA
  if (erroDeRede(e)) return 'Sem conexão com a internet. Tente de novo.'
  switch (e.code) {
    case '23505':
      // gatilhos nossos (ex.: escala) levantam 23505 já em português; o do Postgres vem em inglês
      if (e.message && !/duplicate key|violates|constraint/i.test(e.message)) return e.message.trim()
      return 'Já existe um cadastro com esses dados.'
    case '23514': {
      const base = 'Algum campo ficou vazio ou num formato inválido.'
      return contexto === 'endereco' ? `${base} Confira o CEP.` : base
    }
    case '23503':
      return 'Este registro está ligado a outro cadastro e não pode ser alterado assim.'
    case '42501':
      return 'Você não tem permissão para isso.'
    case 'PGRST202':
    case 'PGRST204':
    case 'PGRST205':
      // função ou coluna que o app espera não existe mais no banco: app antigo depois de atualização
      return 'O aplicativo está desatualizado. Atualize o aplicativo (feche e abra de novo) e toque em "Tentar de novo".'
    case '57014':
      // o banco cancelou por demora; acontece ao carregar também, então não fala em "salvar" (Tata 30/12)
      return 'O sistema está demorando para responder. Tente de novo em instantes.'
    case '22023':
    case 'P0001':
    case 'P0002':
    case '23P01':
    case '40001':
      // Nossas funções do banco levantam estas exceções já com texto em português.
      return e.message?.trim() || GENERICA
    default:
      // código junto, para a Thábata mandar no print e dar para achar a causa (16/12)
      return e.code ? `Não foi possível salvar (erro ${e.code}). Tente de novo.` : GENERICA
  }
}
