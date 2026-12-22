/** Formato de e-mail aceito no cadastro (o mesmo do banco, 0176, e da Edge Function "email"). */
export const emailValido = (e: string) => /^[^@\s<>"]+@[^@\s<>"]+\.[^@\s<>"]+$/.test(e) && e.length <= 254

/** U115: aviso na tela quando o e-mail foi enviado e a cópia em Enviados não ficou. */
export const avisoSemCopia = (erro?: string) =>
  `O e-mail foi enviado, mas a cópia não ficou em Enviados${erro ? ` (${erro})` : ''}.`
