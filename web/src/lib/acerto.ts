/**
 * Acerto com o sócio (Tata 30/12), em despesas e contas fixas:
 * 'socio_paga' = conta da empresa paga na conta pessoal do sócio; 'do_socio' = a empresa paga, mas o custo é do sócio.
 */
export type Acerto = 'socio_paga' | 'do_socio'
export type SocioAcerto = { id: string; nome: string; ativo: boolean }

export const primeiroNome = (nome: string) => nome.trim().split(/\s+/)[0] ?? nome

export function opcoesAcerto(socios: SocioAcerto[]): { valor: string; rotulo: string }[] {
  return [
    { valor: '', rotulo: 'A empresa paga, conta da empresa' },
    ...socios.flatMap((s) => [
      { valor: `socio_paga:${s.id}`, rotulo: `${primeiroNome(s.nome)} paga, conta da empresa` },
      { valor: `do_socio:${s.id}`, rotulo: `A empresa paga, conta de ${primeiroNome(s.nome)}` },
    ]),
  ]
}

/** Etiqueta curta da linha */
export function rotuloAcerto(acerto: Acerto | null | undefined, socio: string | undefined): string | null {
  if (!acerto) return null
  const nome = primeiroNome(socio ?? 'o sócio')
  return acerto === 'socio_paga' ? `${nome} paga` : `Conta de ${nome}`
}
