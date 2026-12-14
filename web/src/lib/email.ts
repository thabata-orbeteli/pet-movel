/** Formato de e-mail aceito no cadastro (o mesmo do banco, 0176, e da Edge Function "email"). */
export const emailValido = (e: string) => /^[^@\s<>"]+@[^@\s<>"]+\.[^@\s<>"]+$/.test(e) && e.length <= 254
