import type { EmailLido } from '../dados/email'

/** "14/12 10:05" no horário de Brasília; mensagem sem data fica em branco. */
export function quandoEmail(iso: string | null): string {
  if (!iso) return ''
  const d = new Date(iso)
  const f = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
  return f.format(d).replace(',', '')
}

/** Resposta pronta: "Re: assunto" (sem repetir o Re:) e a mensagem original citada embaixo. */
export function rascunhoResposta(m: EmailLido): { para: string; assunto: string; texto: string } {
  const assunto = /^re:/i.test(m.assunto.trim()) ? m.assunto.trim() : `Re: ${m.assunto.trim()}`
  const quem = m.de.nome || m.de.email
  const citado = m.texto.split('\n').map((l) => `> ${l}`).join('\n')
  return { para: m.de.email, assunto, texto: `\n\n${quandoEmail(m.data) ? `Em ${quandoEmail(m.data)}, ` : ''}${quem} escreveu:\n${citado}` }
}
