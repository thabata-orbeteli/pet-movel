/** Nota fiscal do cliente (U60): CPF ou CNPJ do tomador, opcional; se preenchido, conferido pelos dígitos. */
import { cnpjValido } from './prestadores'
import { cpfValido } from './socios'

export type NotaFiscalCliente = {
  emite_nf: boolean
  /** Só dígitos (11 = CPF, 14 = CNPJ); null = sem CPF/CNPJ */
  nf_documento: string | null
  /** Nome do tomador na nota; null = nome do cliente */
  nf_nome: string | null
}

export const nfVazia: NotaFiscalCliente = { emite_nf: false, nf_documento: null, nf_nome: null }

/** Máscara enquanto digita: até 11 dígitos como CPF, de 12 a 14 como CNPJ. */
export function mascararDocumento(texto: string): string {
  const n = texto.replace(/\D/g, '').slice(0, 14)
  if (n.length <= 11) {
    return n.replace(/^(\d{3})(\d)/, '$1.$2').replace(/^(\d{3})\.(\d{3})(\d)/, '$1.$2.$3')
      .replace(/^(\d{3})\.(\d{3})\.(\d{3})(\d)/, '$1.$2.$3-$4')
  }
  return n.replace(/^(\d{2})(\d)/, '$1.$2').replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3')
    .replace(/^(\d{2})\.(\d{3})\.(\d{3})(\d)/, '$1.$2.$3/$4')
    .replace(/^(\d{2})\.(\d{3})\.(\d{3})\/(\d{4})(\d)/, '$1.$2.$3/$4-$5')
}

/** "PF" (CPF), "PJ" (CNPJ) ou null (vazio ou tamanho que não é nenhum dos dois). */
export function tipoDocumento(texto: string | null): 'PF' | 'PJ' | null {
  const n = (texto ?? '').replace(/\D/g, '')
  return n.length === 11 ? 'PF' : n.length === 14 ? 'PJ' : null
}

/** Mensagem de erro do CPF/CNPJ, ou null se está vazio ou válido. */
export function erroDocumento(texto: string | null): string | null {
  const n = (texto ?? '').replace(/\D/g, '')
  if (!n) return null
  if (n.length === 11) return cpfValido(n) ? null : 'CPF da nota inválido: confira os números.'
  if (n.length === 14) return cnpjValido(n) ? null : 'CNPJ da nota inválido: confira os números.'
  return 'CPF/CNPJ da nota incompleto: CPF tem 11 números e CNPJ tem 14.'
}

/** Como vai para o banco: documento só com dígitos, vazios como nulo. */
export function nfParaGravar(nf: NotaFiscalCliente): NotaFiscalCliente {
  const doc = (nf.nf_documento ?? '').replace(/\D/g, '')
  return { emite_nf: nf.emite_nf, nf_documento: doc || null, nf_nome: nf.nf_nome?.trim() || null }
}
