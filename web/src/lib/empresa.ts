// Nome da empresa (U40): depois do login vem da tabela `empresa` e fica guardado no celular (a van abre sem sinal);
// antes do login (e sem nada guardado) vale VITE_NOME_EMPRESA, com o nome de hoje como padrão.
import { useSyncExternalStore } from 'react'

export const NOME_PADRAO: string = import.meta.env.VITE_NOME_EMPRESA?.trim() || 'Studio Pet Móvel'

export type NomesEmpresa = { nome: string; razao_social: string | null }

const CHAVE = 'pet-movel-empresa'
const PADRAO: NomesEmpresa = { nome: NOME_PADRAO, razao_social: null }

function lerGuardado(): NomesEmpresa {
  try {
    const e = JSON.parse(localStorage.getItem(CHAVE) ?? 'null') as NomesEmpresa | null
    return e && typeof e.nome === 'string' && e.nome.trim() ? { nome: e.nome, razao_social: e.razao_social ?? null } : PADRAO
  } catch {
    return PADRAO
  }
}

let atual: NomesEmpresa = lerGuardado()
const ouvintes = new Set<() => void>()

/** Nome fantasia em uso (para textos montados fora do React: cobrança, extrato, lembrete, imagem). */
export function nomeEmpresa(): string {
  return atual.nome
}

export function empresaAtual(): NomesEmpresa {
  return atual
}

/** Grava os nomes vindos do banco; null (saiu) volta ao padrão e apaga o guardado. */
export function definirEmpresa(e: NomesEmpresa | null): void {
  const nome = e?.nome?.trim()
  atual = nome ? { nome, razao_social: e?.razao_social?.trim() || null } : PADRAO
  try {
    if (nome) localStorage.setItem(CHAVE, JSON.stringify(atual))
    else localStorage.removeItem(CHAVE)
  } catch { /* sem armazenamento: só não abre com o nome sem sinal */ }
  ouvintes.forEach((f) => f())
}

function assinar(f: () => void): () => void {
  ouvintes.add(f)
  return () => { ouvintes.delete(f) }
}

/** Nomes da empresa para as telas (atualiza quando o login carrega os dados do banco). */
export function useEmpresa(): NomesEmpresa {
  return useSyncExternalStore(assinar, empresaAtual, empresaAtual)
}
