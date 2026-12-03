import { limparCep } from './formatos'

export type EnderecoCep = { rua: string; bairro: string; cidade: string; uf: string }

/**
 * Consulta o ViaCEP (gratuito, sem chave). Devolve null se o CEP não existir
 * ou se a API falhar/demorar: a tela deixa a pessoa preencher à mão.
 */
export async function buscarCep(
  cep: string,
  buscar: typeof fetch = fetch,
  limiteMs = 5000,
): Promise<EnderecoCep | null> {
  const d = limparCep(cep)
  if (d.length !== 8) return null
  const controle = new AbortController()
  const relogio = setTimeout(() => controle.abort(), limiteMs)
  try {
    const resposta = await buscar(`https://viacep.com.br/ws/${d}/json/`, { signal: controle.signal })
    if (!resposta.ok) return null
    const j = (await resposta.json()) as Record<string, string | boolean>
    if (j.erro) return null
    return {
      rua: String(j.logradouro ?? ''),
      bairro: String(j.bairro ?? ''),
      cidade: String(j.localidade ?? ''),
      uf: String(j.uf ?? ''),
    }
  } catch {
    return null
  } finally {
    clearTimeout(relogio)
  }
}
