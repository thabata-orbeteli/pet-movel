/**
 * U64 · Outros endereços do cliente (creche, casa de parente) e o endereço de cada dia.
 * O endereço do cadastro continua sendo o principal; o atendimento pode usar outro endereço do cliente
 * (`endereco_id`) ou um endereço digitado só para aquele dia (`endereco_avulso`).
 */
import { formatarCep } from './formatos'

export type EnderecoExtra = {
  id: string
  cliente_id: string
  nome: string
  condominio_id: string | null
  torre: string | null
  apto: string | null
  cep: string | null
  rua: string | null
  numero: string | null
  bairro: string | null
  cidade: string | null
  recado_equipe: string | null
  ativo: boolean
  condominio?: { nome: string; bairro: string | null } | null
}

/** O que a tela manda ao banco (sem id = novo). */
export type EnderecoExtraNovo = Omit<EnderecoExtra, 'id' | 'ativo' | 'condominio'> & { id?: string }

/** Mensagem de erro do formulário, ou null se está certo. `nomesUsados`: nomes dos outros endereços ativos do cliente. */
export function validarEnderecoExtra(e: EnderecoExtraNovo, nomesUsados: string[]): string | null {
  const nome = e.nome.trim()
  if (!nome) return 'Dê um nome ao endereço (ex.: Creche, Casa da avó).'
  if (nome.length > 40) return 'Nome do endereço muito longo (até 40 letras).'
  if (nomesUsados.some((n) => n.trim().toLocaleLowerCase('pt-BR') === nome.toLocaleLowerCase('pt-BR'))) {
    return `O cliente já tem um endereço chamado “${nome}”.`
  }
  if (!e.condominio_id && !e.rua?.trim()) return 'Escolha o condomínio ou preencha a rua.'
  if (e.cep && e.cep.length !== 8) return 'O CEP tem 8 números.'
  return null
}

/** Resumo de uma linha: "Condomínio X · Torre 1 Apto 2" ou "Rua Y, 10 · Bairro · Cidade". */
export function resumoEnderecoExtra(e: EnderecoExtra): string {
  if (e.condominio_id) {
    const unidade = [e.torre, e.apto].filter(Boolean).join(' ')
    return [e.condominio?.nome ?? 'Condomínio', unidade, e.condominio?.bairro].filter(Boolean).join(' · ')
  }
  const rua = [e.rua, e.numero].filter(Boolean).join(', ')
  return [rua, e.bairro, e.cidade, e.cep && `CEP ${formatarCep(e.cep)}`].filter(Boolean).join(' · ')
}

// ---------------------------------------------------------------- endereço do dia

/** Escolha na tela: o do cadastro, outro endereço do cliente (id) ou um endereço só deste dia. */
export type EscolhaEndereco = { endereco_id: string | null; endereco_avulso: string | null }
export const ENDERECO_PRINCIPAL: EscolhaEndereco = { endereco_id: null, endereco_avulso: null }

export function mesmaEscolha(a: EscolhaEndereco, b: EscolhaEndereco): boolean {
  return (a.endereco_id ?? null) === (b.endereco_id ?? null) && (a.endereco_avulso?.trim() || null) === (b.endereco_avulso?.trim() || null)
}

/** Erro da escolha (avulso em branco), ou null. */
export function validarEscolha(e: EscolhaEndereco, avulsoAberto: boolean): string | null {
  if (avulsoAberto && !e.endereco_avulso?.trim()) return 'Escreva o endereço deste dia (ou escolha outro).'
  return null
}

type ClienteComEndereco = {
  torre: string | null
  apto: string | null
  rua: string | null
  numero: string | null
  bairro: string | null
  cidade: string | null
  empresa_nome?: string | null
  recado_equipe?: string | null
  condominio: object | null
}

/** Endereço extra como vem do banco junto do atendimento. */
export type EnderecoDoDia<Cond> = {
  nome: string
  torre: string | null
  apto: string | null
  rua: string | null
  numero: string | null
  bairro: string | null
  cidade: string | null
  recado_equipe: string | null
  condominio: Cond | null
}

/**
 * O cliente "visto" no endereço do dia: troca condomínio, torre/apto e rua pelos do outro endereço (ou pelo
 * texto avulso), para que endereço, parada, Waze e Maps sigam sozinhos. O recado para a equipe passa a ser
 * o do outro endereço (portaria e interfone são do lugar); no avulso, o próprio texto diz o que precisa.
 */
export function clienteNoEndereco<C extends ClienteComEndereco>(
  c: C,
  endereco: EnderecoDoDia<C['condominio']> | null | undefined,
  avulso: string | null | undefined,
): C {
  const comRecado = (r: string | null) => ('recado_equipe' in c ? { recado_equipe: r } : {})
  if (avulso?.trim()) {
    return {
      ...c, condominio: null, torre: null, apto: null, rua: avulso.trim(), numero: null, bairro: null, cidade: null,
      ...('empresa_nome' in c ? { empresa_nome: null } : {}), ...comRecado(null),
    }
  }
  if (endereco) {
    const cond = endereco.condominio ?? null
    return {
      ...c,
      condominio: cond,
      torre: cond ? endereco.torre : null,
      apto: cond ? endereco.apto : null,
      rua: cond ? null : endereco.rua,
      numero: cond ? null : endereco.numero,
      bairro: cond ? null : endereco.bairro,
      cidade: cond ? null : endereco.cidade,
      ...('empresa_nome' in c ? { empresa_nome: null } : {}),
      ...comRecado(endereco.recado_equipe),
    }
  }
  return c
}

/** Nome do lugar quando não é o endereço do cadastro ("Creche", "Outro endereço: Rua X"); null = o de sempre. */
export function nomeDoLocal(endereco: { nome: string } | null | undefined, avulso: string | null | undefined): string | null {
  if (avulso?.trim()) return `Outro endereço: ${avulso.trim()}`
  return endereco?.nome ?? null
}
