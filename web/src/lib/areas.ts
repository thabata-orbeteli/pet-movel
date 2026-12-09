/**
 * Bairros atendidos (U19; Thábata 09/12): a lista nasce sozinha dos endereços dos clientes ativos (do condomínio ou
 * da casa). Por enquanto só informa: cliente em bairro novo gera um aviso no cadastro, nunca uma trava.
 */

export type EnderecoCliente = { id: string; bairro: string | null; cidade: string | null; cep: string | null }
export type Area = { bairro: string; cidade: string; clientes: string[]; ceps: string[] }

/** Compara bairro e cidade sem acento, maiúsculas nem espaços extras. */
export function chaveArea(bairro: string | null | undefined, cidade: string | null | undefined): string | null {
  const limpo = (s: string | null | undefined) =>
    (s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()
  const b = limpo(bairro)
  return b ? `${b}|${limpo(cidade)}` : null
}

const formatarCep = (cep: string) => (cep.length === 8 ? `${cep.slice(0, 5)}-${cep.slice(5)}` : cep)

/** Agrupa por bairro e cidade (clientes sem bairro ficam de fora), em ordem de cidade e bairro. */
export function agruparAreas(lista: EnderecoCliente[]): Area[] {
  const mapa = new Map<string, Area>()
  for (const c of lista) {
    const chave = chaveArea(c.bairro, c.cidade)
    if (!chave) continue
    const a = mapa.get(chave) ?? { bairro: c.bairro!.trim(), cidade: (c.cidade ?? '').trim(), clientes: [], ceps: [] }
    a.clientes.push(c.id)
    const cep = (c.cep ?? '').replace(/\D/g, '')
    if (cep && !a.ceps.includes(formatarCep(cep))) a.ceps.push(formatarCep(cep))
    mapa.set(chave, a)
  }
  return [...mapa.values()]
    .map((a) => ({ ...a, ceps: a.ceps.sort() }))
    .sort((x, y) => x.cidade.localeCompare(y.cidade, 'pt-BR') || x.bairro.localeCompare(y.bairro, 'pt-BR'))
}

/** true quando nenhum outro cliente ativo está nesse bairro (o próprio cliente não conta). */
export function bairroNovo(areas: Area[], bairro: string | null | undefined, cidade: string | null | undefined, clienteId?: string): boolean {
  const chave = chaveArea(bairro, cidade)
  if (!chave) return false
  const a = areas.find((x) => chaveArea(x.bairro, x.cidade) === chave)
  return !a || a.clientes.every((id) => id === clienteId)
}
