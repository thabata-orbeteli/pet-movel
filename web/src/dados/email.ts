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

export const enviarEmail = (e: { para: string; assunto: string; texto: string; responde_a?: string | null }) =>
  chamarEmail<{ ok: true; copia_enviados: boolean }>({ acao: 'enviar', ...e })

export type ResumoEmail = {
  uid: number; de: { nome: string; email: string }; assunto: string; data: string | null; lido: boolean; tamanho: number
}
export type EmailLido = {
  uid: number; de: { nome: string; email: string }; para: string; assunto: string; data: string | null
  message_id: string | null; texto: string; anexos: string[]
}

/** Últimas 30 da caixa de entrada (mais novas primeiro); `antesDe` = menor uid já mostrado, para ver as anteriores. */
export const listarEmails = (antesDe?: number) =>
  chamarEmail<{ mensagens: ResumoEmail[]; total: number; mais: boolean }>({ acao: 'listar', antes_de: antesDe ?? null })

/** Abre uma mensagem (marca como lida na Locaweb). */
export const lerEmail = (uid: number) => chamarEmail<EmailLido>({ acao: 'ler', uid })
