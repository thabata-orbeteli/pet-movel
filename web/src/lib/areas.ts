/**
 * Bairros atendidos (U19; Thábata 09/12; U53 13/12): a lista junta três origens — endereço dos clientes ativos (do
 * condomínio ou da casa), condomínios cadastrados (mesmo sem cliente) e bairros cadastrados à mão. Por enquanto só
 * informa: cliente em bairro novo gera um aviso no cadastro, nunca uma trava.
 */

export type EnderecoCliente = { id: string; bairro: string | null; cidade: string | null; cep: string | null }
/** Condomínio ou bairro cadastrado à mão: mesmo formato (id + endereço). */
export type EnderecoOrigem = EnderecoCliente
export type Area = {
  bairro: string
  cidade: string
  clientes: string[]
  condominios: string[]
  /** id do bairro cadastrado à mão (só esse pode ser removido) */
  manual: string | null
  ceps: string[]
}

/** Compara bairro e cidade sem acento, maiúsculas nem espaços extras. */
export function chaveArea(bairro: string | null | undefined, cidade: string | null | undefined): string | null {
  const limpo = (s: string | null | undefined) =>
    (s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()
  const b = limpo(bairro)
  return b ? `${b}|${limpo(cidade)}` : null
}

const formatarCep = (cep: string) => (cep.length === 8 ? `${cep.slice(0, 5)}-${cep.slice(5)}` : cep)

/** Agrupa por bairro e cidade (sem bairro fica de fora), em ordem de cidade e bairro. */
export function agruparAreas(clientes: EnderecoCliente[], condominios: EnderecoOrigem[] = [], manuais: EnderecoOrigem[] = []): Area[] {
  const mapa = new Map<string, Area>()
  const somar = (e: EnderecoOrigem, guardar: (a: Area) => void) => {
    const chave = chaveArea(e.bairro, e.cidade)
    if (!chave) return
    const a = mapa.get(chave) ??
      { bairro: e.bairro!.trim(), cidade: (e.cidade ?? '').trim(), clientes: [], condominios: [], manual: null, ceps: [] }
    guardar(a)
    const cep = (e.cep ?? '').replace(/\D/g, '')
    if (cep && !a.ceps.includes(formatarCep(cep))) a.ceps.push(formatarCep(cep))
    mapa.set(chave, a)
  }
  for (const c of clientes) somar(c, (a) => a.clientes.push(c.id))
  for (const c of condominios) somar(c, (a) => a.condominios.push(c.id))
  for (const c of manuais) somar(c, (a) => { a.manual ??= c.id })
  return [...mapa.values()]
    .map((a) => ({ ...a, ceps: a.ceps.sort() }))
    .sort((x, y) => x.cidade.localeCompare(y.cidade, 'pt-BR') || x.bairro.localeCompare(y.bairro, 'pt-BR'))
}

/** "2 clientes · 3 condomínios · cadastrado à mão" */
export function descreverOrigem(a: Area): string {
  const n = (q: number, um: string, varios: string) => (q === 0 ? null : q === 1 ? `1 ${um}` : `${q} ${varios}`)
  return [n(a.clientes.length, 'cliente', 'clientes'), n(a.condominios.length, 'condomínio', 'condomínios'),
    a.manual && 'cadastrado à mão'].filter(Boolean).join(' · ')
}

/**
 * true quando o bairro não está na lista por nenhuma outra origem: nenhum outro cliente ativo, nenhum outro
 * condomínio e nenhum cadastro à mão. O próprio cliente e o condomínio dele não contam.
 */
export function bairroNovo(areas: Area[], bairro: string | null | undefined, cidade: string | null | undefined,
  clienteId?: string, condominioId?: string | null): boolean {
  const chave = chaveArea(bairro, cidade)
  if (!chave) return false
  const a = areas.find((x) => chaveArea(x.bairro, x.cidade) === chave)
  return !a || (!a.manual && a.clientes.every((id) => id === clienteId) && a.condominios.every((id) => id === condominioId))
}
