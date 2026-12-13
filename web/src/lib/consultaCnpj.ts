// U39: nome do fornecedor pelo CNPJ. Consulta pública e grátis da BrasilAPI, direto do navegador.
// CNPJ de empresa é dado público; CPF nunca é consultado (só 14 dígitos com verificadores certos).
// Sem internet, CNPJ não achado ou resposta estranha: devolve null, sem erro (a pessoa digita o nome).
import { useEffect, useState } from 'react'
import { cnpjValido } from './prestadores'

const URL_BASE = 'https://brasilapi.com.br/api/cnpj/v1/'
const cache = new Map<string, string | null>()

/** Nome fantasia (ou a razão social) do CNPJ; null se não for CNPJ válido ou a consulta falhar. */
export async function nomePeloCnpj(texto: string, buscar: typeof fetch = fetch, esperaMs = 6000): Promise<string | null> {
  const n = texto.replace(/\D/g, '')
  if (!cnpjValido(n)) return null
  if (cache.has(n)) return cache.get(n) ?? null
  const ctrl = new AbortController()
  const relogio = setTimeout(() => ctrl.abort(), esperaMs)
  try {
    const r = await buscar(URL_BASE + n, { signal: ctrl.signal })
    if (!r.ok) {
      if (r.status === 404) cache.set(n, null)
      return null
    }
    const j = (await r.json()) as { nome_fantasia?: unknown; razao_social?: unknown }
    const limpo = (v: unknown) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, 120) : '')
    const nome = limpo(j.nome_fantasia) || limpo(j.razao_social) || null
    cache.set(n, nome)
    return nome
  } catch {
    return null
  } finally {
    clearTimeout(relogio)
  }
}

/** Só para testes: esquece as consultas guardadas. */
export function limparCacheCnpj() {
  cache.clear()
}

/** Sugestão de nome para o CNPJ digitado (null enquanto não há CNPJ completo ou a consulta não achou). */
export function useNomePeloCnpj(texto: string): string | null {
  const n = texto.replace(/\D/g, '')
  const [achado, setAchado] = useState<{ cnpj: string; nome: string | null } | null>(null)
  useEffect(() => {
    if (!cnpjValido(n)) return
    let vivo = true
    void nomePeloCnpj(n).then((nome) => { if (vivo) setAchado({ cnpj: n, nome }) })
    return () => { vivo = false }
  }, [n])
  return achado && achado.cnpj === n ? achado.nome : null
}
