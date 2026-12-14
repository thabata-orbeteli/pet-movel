import { supabase } from '../lib/supabase'

/** Chama a Edge Function "email" (falecom pela Locaweb; senha só no servidor). Só administrador. */
async function chamarEmail<T>(body: Record<string, unknown>): Promise<T> {
  if (!supabase) throw new Error('O sistema ainda não está ligado ao banco.')
  const { data, error } = await supabase.functions.invoke('email', { body })
  if (error) {
    let msg = 'Não foi possível falar com o e-mail. Tente de novo.'
    try {
      const corpo = await (error as { context?: Response }).context?.json()
      if (corpo?.erro) msg = corpo.erro
    } catch {
      /* corpo sem JSON: fica a mensagem padrão */
    }
    throw new Error(msg)
  }
  return data as T
}

export const testarEmail = () => chamarEmail<{ ok: true; email: string }>({ acao: 'testar' })

export type AnexoEnvio = { nome: string; tipo: string; base64: string }

export const enviarEmail = (e: { para: string; assunto: string; texto: string; responde_a?: string | null; anexos?: AnexoEnvio[] }) =>
  chamarEmail<{ ok: true; copia_enviados: boolean }>({ acao: 'enviar', ...e })

export type Pasta = {
  nome: string; rotulo: string; especial: 'entrada' | 'enviados' | 'lixeira' | 'rascunhos' | 'spam' | null; selecionavel: boolean
}
export type ResumoEmail = {
  uid: number; de: { nome: string; email: string }; assunto: string; data: string | null; lido: boolean; tamanho: number
  anexo?: boolean
}
export type AnexoLido = { indice: number; nome: string; tipo: string; tamanho: number }
export type EmailLido = {
  uid: number; de: { nome: string; email: string }; para: string; assunto: string; data: string | null
  message_id: string | null; texto: string; anexos: AnexoLido[]
}

export const listarPastas = () => chamarEmail<{ pastas: Pasta[]; separador: string }>({ acao: 'pastas' })
export const criarPasta = (nome: string) => chamarEmail<{ ok: true; nome: string }>({ acao: 'criar_pasta', nome })

/** 30 mais recentes da pasta (mais novas primeiro); `antesDe` = menor uid já mostrado; `busca` procura no remetente, assunto e texto. */
export const listarEmails = (pasta = 'INBOX', opcoes: { antesDe?: number; busca?: string } = {}) =>
  chamarEmail<{ mensagens: ResumoEmail[]; total: number; mais: boolean }>({
    acao: 'listar', pasta, antes_de: opcoes.antesDe ?? null, busca: opcoes.busca?.trim() || null,
  })

/** Abre uma mensagem (marca como lida na Locaweb). */
export const lerEmail = (uid: number, pasta = 'INBOX') => chamarEmail<EmailLido>({ acao: 'ler', pasta, uid })
export const baixarAnexo = (uid: number, indice: number, pasta = 'INBOX') =>
  chamarEmail<AnexoEnvio>({ acao: 'anexo', pasta, uid, indice })
export const moverEmails = (uids: number[], pasta: string, destino: string) =>
  chamarEmail<{ ok: true }>({ acao: 'mover', pasta, uids, destino })
/** Vai para a Lixeira; quem já está na Lixeira é apagado de vez (`definitivo`). */
export const apagarEmails = (uids: number[], pasta: string) =>
  chamarEmail<{ ok: true; definitivo: boolean }>({ acao: 'apagar', pasta, uids })
export const marcarNaoLida = (uid: number, pasta: string) => chamarEmail<{ ok: true }>({ acao: 'nao_lida', pasta, uid })
export const renomearPasta = (pasta: string, nome: string) => chamarEmail<{ ok: true; nome: string }>({ acao: 'renomear_pasta', pasta, nome })
/** Mensagens da pasta vão antes para a Lixeira. */
export const apagarPasta = (pasta: string) => chamarEmail<{ ok: true; movidas_para_lixeira: number }>({ acao: 'apagar_pasta', pasta })
