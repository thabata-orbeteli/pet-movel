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

/** "1,2 MB", "340 KB" */
export function tamanhoArquivo(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB`
  return `${Math.max(1, Math.round(bytes / 1024))} KB`
}

/** Limite da soma dos anexos de um envio (o mesmo da Edge Function). */
export const LIMITE_ANEXOS = 7 * 1024 * 1024

/** Arquivo escolhido → base64 (sem o "data:...;base64,"). */
export function arquivoParaBase64(f: Blob): Promise<string> {
  return new Promise((ok, erro) => {
    const r = new FileReader()
    r.onload = () => ok(String(r.result).replace(/^data:[^,]*,/, ''))
    r.onerror = () => erro(new Error('Não deu para ler o arquivo.'))
    r.readAsDataURL(f)
  })
}

/** Baixa um anexo recebido em base64. */
export function salvarArquivo(nome: string, tipo: string, base64: string) {
  const bin = atob(base64)
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0))
  const url = URL.createObjectURL(new Blob([bytes], { type: tipo || 'application/octet-stream' }))
  const a = document.createElement('a')
  a.href = url
  a.download = nome
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
