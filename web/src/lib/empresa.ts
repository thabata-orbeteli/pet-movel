// Nome da empresa (U40): depois do login vem da tabela `empresa` e fica guardado no celular (a van abre sem sinal);
// antes do login (e sem nada guardado) vale VITE_NOME_EMPRESA, com o nome de hoje como padrão.
import { useSyncExternalStore } from 'react'

export const NOME_PADRAO: string = import.meta.env.VITE_NOME_EMPRESA?.trim() || 'Studio Pet Móvel'

/** Responsável antes de ler o banco (U41): VITE_NOME_RESPONSAVEL, com o nome de hoje como padrão. */
export const RESPONSAVEL_PADRAO: string = import.meta.env.VITE_NOME_RESPONSAVEL?.trim() || 'Carlos'

/** nome_responsavel: ausente = ainda não leu o banco (vale o padrão); nulo ou vazio = "o administrador". */
export type NomesEmpresa = { nome: string; razao_social: string | null; nome_responsavel?: string | null; modulos?: Modulo[] | null }

/** Módulos que ligam e desligam (200200); o núcleo não entra aqui. Ausente = tudo ligado. */
export type Modulo = 'financeiro' | 'email' | 'ponto' | 'pedidos_rotina'
export const MODULOS: [Modulo, string, string][] = [
  ['financeiro', 'Financeiro', 'Despesas, Contas a pagar, Previsão, fatura do cartão e extrato do banco'],
  ['email', 'E-mail', 'Caixa de e-mail dentro do app'],
  ['ponto', 'Ponto por hora', 'Aba Ponto no app da van para quem recebe por hora'],
  ['pedidos_rotina', 'Pedidos e Rotina da equipe', 'Abas Pedidos e Rotina no app da van'],
]

/** Se o módulo está ligado (sem a informação do banco, vale ligado: nada some por engano). */
export function moduloLigado(m: Modulo, e: NomesEmpresa = atual): boolean {
  return !e.modulos || e.modulos.includes(m)
}

const CHAVE = 'pet-movel-empresa'
const PADRAO: NomesEmpresa = { nome: NOME_PADRAO, razao_social: null, nome_responsavel: RESPONSAVEL_PADRAO }

function lerGuardado(): NomesEmpresa {
  try {
    const e = JSON.parse(localStorage.getItem(CHAVE) ?? 'null') as NomesEmpresa | null
    if (!e || typeof e.nome !== 'string' || !e.nome.trim()) return PADRAO
    return {
      nome: e.nome, razao_social: e.razao_social ?? null,
      nome_responsavel: e.nome_responsavel === undefined ? RESPONSAVEL_PADRAO : e.nome_responsavel,
      modulos: Array.isArray(e.modulos) ? e.modulos : null,
    }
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
  atual = nome
    ? {
        nome, razao_social: e?.razao_social?.trim() || null,
        nome_responsavel: e?.nome_responsavel === undefined ? RESPONSAVEL_PADRAO : e.nome_responsavel?.trim() || null,
        modulos: Array.isArray(e?.modulos) ? e.modulos : null,
      }
    : PADRAO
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

// ---------------------------------------------------------------- responsável (U41)
// Textos da tela com o nome de quem administra: "Avisar o Carlos"; sem nome, "Avisar o administrador".
// PROVISÓRIA (D-182): artigo masculino fixo ("o Carlos"); para um nome feminino, um campo de artigo depois.

/** Nome do responsável guardado (null = sem nome cadastrado). */
export function nomeResponsavel(): string | null {
  const n = atual.nome_responsavel
  return n === undefined ? RESPONSAVEL_PADRAO : n?.trim() || null
}

/** "o Carlos" ou "o administrador" (nome vazio). */
export function oResponsavel(nome: string | null = nomeResponsavel()): string {
  return nome?.trim() ? `o ${nome.trim()}` : 'o administrador'
}
/** "O Carlos" (início de frase). */
export const OResponsavel = (nome?: string | null): string => maiuscula(oResponsavel(nome === undefined ? nomeResponsavel() : nome))
/** "do Carlos" */
export const doResponsavel = (nome?: string | null): string => `d${oResponsavel(nome === undefined ? nomeResponsavel() : nome)}`
/** "ao Carlos" */
export const aoResponsavel = (nome?: string | null): string => `a${oResponsavel(nome === undefined ? nomeResponsavel() : nome)}`
/** "pelo Carlos" */
export const peloResponsavel = (nome?: string | null): string => `pel${oResponsavel(nome === undefined ? nomeResponsavel() : nome)}`

function maiuscula(t: string): string {
  return t.charAt(0).toUpperCase() + t.slice(1)
}
