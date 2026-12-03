import { whatsappParaBanco } from './formatos'

export type QuemE = 'dono' | 'familiar' | 'funcionaria' | 'portaria' | 'outro'
export type Papel = 'paga' | 'agenda' | 'leva_busca'

export const QUEM_E: { valor: QuemE; rotulo: string }[] = [
  { valor: 'dono', rotulo: 'Dono(a)' },
  { valor: 'familiar', rotulo: 'Familiar' },
  { valor: 'funcionaria', rotulo: 'Funcionária' },
  { valor: 'portaria', rotulo: 'Portaria' },
  { valor: 'outro', rotulo: 'Outro' },
]

export const PAPEIS: { valor: Papel; rotulo: string; ajuda: string }[] = [
  { valor: 'paga', rotulo: 'Paga', ajuda: 'recebe a cobrança' },
  { valor: 'agenda', rotulo: 'Agenda', ajuda: 'marca e remarca' },
  { valor: 'leva_busca', rotulo: 'Leva e busca', ajuda: 'entrega e recebe o pet' },
]

export type Contato = {
  id?: string
  chave: string // identificador na tela (id do banco ou temporário)
  nome: string
  whatsapp: string | null // +55DDDnúmero
  quem_e: QuemE | null
  paga: boolean
  agenda: boolean
  leva_busca: boolean
  principal_paga: boolean
  principal_agenda: boolean
  principal_leva_busca: boolean
}

const principal = (p: Papel) => `principal_${p}` as const

export function contatoVazio(chave: string): Contato {
  return {
    chave, nome: '', whatsapp: null, quem_e: null, paga: false, agenda: false, leva_busca: false,
    principal_paga: false, principal_agenda: false, principal_leva_busca: false,
  }
}

/**
 * Mantém exatamente um principal em cada papel que tenha alguém:
 * tira a marca de quem perdeu o papel e, se o papel ficou sem principal, o primeiro assume.
 */
export function ajustarPrincipais(contatos: Contato[]): Contato[] {
  const lista = contatos.map((c) => ({ ...c }))
  for (const { valor: p } of PAPEIS) {
    for (const c of lista) if (!c[p]) c[principal(p)] = false
    const marcados = lista.filter((c) => c[principal(p)])
    marcados.slice(1).forEach((c) => (c[principal(p)] = false))
    if (marcados.length === 0) {
      const primeiro = lista.find((c) => c[p])
      if (primeiro) primeiro[principal(p)] = true
    }
  }
  return lista
}

/** Marca um contato como principal de um papel (e desmarca os outros). */
export function tornarPrincipal(contatos: Contato[], chave: string, p: Papel): Contato[] {
  return contatos.map((c) => ({ ...c, [principal(p)]: c.chave === chave && c[p] }))
}

export type DadosCliente = {
  nome: string
  tipo: 'condominio' | 'casa'
  condominio_id: string | null
  cep: string
  rua: string
}

/** Erros que impedem salvar, em português, prontos para mostrar. */
export function validarCliente(cliente: DadosCliente, contatos: Contato[]): string[] {
  const erros: string[] = []
  if (!cliente.nome.trim()) erros.push('Informe o nome do cliente.')
  if (cliente.tipo === 'condominio' && !cliente.condominio_id) erros.push('Escolha o condomínio.')
  if (cliente.tipo === 'casa' && cliente.cep.length !== 8) erros.push('Informe o CEP (8 números).')
  if (contatos.length === 0) erros.push('Cadastre pelo menos um contato.')
  contatos.forEach((c, i) => {
    const quem = c.nome.trim() || `Contato ${i + 1}`
    if (!c.nome.trim()) erros.push(`Contato ${i + 1}: informe o nome.`)
    if (!c.whatsapp || !whatsappParaBanco(c.whatsapp)) erros.push(`${quem}: WhatsApp incompleto.`)
    if (!c.paga && !c.agenda && !c.leva_busca) erros.push(`${quem}: marque pelo menos um papel.`)
  })
  for (const { valor: p, rotulo } of PAPEIS) {
    if (!contatos.some((c) => c[p])) erros.push(`Ninguém tem o papel "${rotulo}".`)
  }
  return erros
}
