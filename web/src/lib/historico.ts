// Registro de alterações do cliente: transforma as linhas de log_alteracao em frases em português.
import { formatarCep, formatarReais, formatarWhatsApp } from './formatos'
import { formatarData } from './precos'

export type LinhaLog = {
  id: number
  tabela: string
  registro_id: string | null
  operacao: 'INSERT' | 'UPDATE' | 'DELETE'
  campo: string | null
  valor_antigo: unknown
  valor_novo: unknown
  usuario_id: string | null
  quando: string
}

/** Nomes para traduzir ids: autores (usuario), cadastros (contato, pet, raça, serviço…) por id. */
export type NomesHistorico = {
  autores: ReadonlyMap<string, string>
  cadastros: ReadonlyMap<string, string>
}

export type EntradaHistorico = {
  chave: string
  /** ISO original, para ordenar. */
  quando: string
  quandoTexto: string
  autor: string
  frase: string
}

const AUTOR_SISTEMA = 'Sistema/migração'

const TABELAS: Record<string, string> = {
  cliente: 'Cliente',
  contato: 'Contato',
  pet: 'Pet',
  preco_cliente: 'Preço do pet',
}

const ESCONDIDOS = new Set(['id', 'empresa_id', 'created_at', 'updated_at', 'cliente_id'])

const CAMPOS: Record<string, string> = {
  nome: 'Nome',
  condominio_id: 'Condomínio',
  torre: 'Torre / Quadra',
  apto: 'Apto / Casa',
  endereco: 'Endereço',
  rua: 'Rua',
  numero: 'Número',
  bairro: 'Bairro',
  cidade: 'Cidade',
  cep: 'CEP',
  restricao_horario: 'Restrição de horário',
  recado_equipe: 'Observação do cliente',
  observacao_dia: 'Observação somente desta data',
  forma_cobranca: 'Forma de cobrança',
  cliente_desde: 'Cliente desde',
  ativo: 'Ativo',
  completar_endereco: 'Endereço a completar',
  whatsapp: 'WhatsApp',
  quem_e: 'Quem é',
  paga: 'Paga',
  agenda: 'Agenda',
  leva_busca: 'Leva e busca',
  principal_paga: 'Principal de paga',
  principal_agenda: 'Principal de agenda',
  especie_id: 'Espécie',
  raca_id: 'Raça',
  sexo: 'Sexo',
  porte: 'Porte',
  pelagem: 'Pelagem',
  nascimento: 'Nascimento',
  observacoes: 'Observações',
  comissoes_padrao: 'Comissões marcadas por padrão',
  servico_id: 'Serviço',
  pet_id: 'Pet',
  valor: 'Valor',
  valor_novo: 'Valor novo (reajuste)',
  valor_novo_desde: 'Valor novo a partir de',
}

const FORMA_COBRANCA: Record<string, string> = { plano: 'Mensal (fatura)', na_hora: 'No dia' }
const QUEM_E: Record<string, string> = {
  dono: 'Dono(a)', familiar: 'Familiar', funcionaria: 'Funcionária', portaria: 'Portaria', outro: 'Outro',
}
const SEXO: Record<string, string> = { macho: 'Macho', femea: 'Fêmea' }

const ROTULO_DE_CAMPO_CAIXA = (campo: string) => {
  const t = campo.replace(/_/g, ' ')
  return t.charAt(0).toUpperCase() + t.slice(1)
}

export const ehCampoEscondido = (campo: string) => ESCONDIDOS.has(campo)
export const nomeDoCampo = (campo: string) => CAMPOS[campo] ?? ROTULO_DE_CAMPO_CAIXA(campo)

const ehUuid = (t: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(t)

/** Valor legível. Texto comum vai entre aspas; vazio, sim/não, reais e datas, não. */
export function formatarValor(campo: string, valor: unknown, nomes: NomesHistorico): string {
  if (valor === null || valor === undefined || valor === '') return 'vazio'
  if (typeof valor === 'boolean') return valor ? 'sim' : 'não'
  if (Array.isArray(valor)) {
    if (valor.length === 0) return 'vazio'
    return valor.map((v) => nomes.cadastros.get(String(v)) ?? 'cadastro apagado').join(', ')
  }
  if (typeof valor === 'number') return campo === 'valor' ? formatarReais(valor) : String(valor)
  const t = String(valor)
  switch (campo) {
    case 'whatsapp': return `"${formatarWhatsApp(t)}"`
    case 'cep': return `"${formatarCep(t)}"`
    case 'forma_cobranca': return FORMA_COBRANCA[t] ?? t
    case 'quem_e': return QUEM_E[t] ?? t
    case 'sexo': return SEXO[t] ?? t
    case 'valor': {
      const n = Number(t)
      return Number.isFinite(n) ? formatarReais(n) : t
    }
    case 'nascimento':
    case 'cliente_desde':
      return /^\d{4}-\d{2}-\d{2}/.test(t) ? formatarData(t.slice(0, 10)) : t
  }
  if (ehUuid(t)) return nomes.cadastros.get(t) ?? 'cadastro apagado'
  return `"${t}"`
}

/** "02/12/2026 às 14:05", no horário de Brasília. */
export function formatarQuando(iso: string): string {
  const partes = new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(iso))
  const p = (tipo: string) => partes.find((x) => x.type === tipo)?.value ?? ''
  return `${p('day')}/${p('month')}/${p('year')} às ${p('hour')}:${p('minute')}`
}

function registroDe(l: LinhaLog): Record<string, unknown> {
  const v = l.operacao === 'DELETE' ? l.valor_antigo : l.valor_novo
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {}
}

/** Nome de um registro: o cadastro atual, ou o nome que aparece no próprio log (criado/apagado/renomeado). */
function nomeDosRegistros(linhas: LinhaLog[], nomes: NomesHistorico): Map<string, string> {
  const mapa = new Map<string, string>()
  // do mais antigo ao mais novo: vale o último nome conhecido
  for (const l of [...linhas].sort((a, b) => new Date(a.quando).getTime() - new Date(b.quando).getTime() || a.id - b.id)) {
    if (!l.registro_id) continue
    if (l.operacao === 'UPDATE') {
      if (l.campo === 'nome' && typeof l.valor_novo === 'string') mapa.set(l.registro_id, l.valor_novo)
    } else {
      const nome = registroDe(l).nome
      if (typeof nome === 'string') mapa.set(l.registro_id, nome)
    }
  }
  for (const [id, nome] of nomes.cadastros) mapa.set(id, nome)
  return mapa
}

function alvo(l: LinhaLog, nomeReg: Map<string, string>, nomes: NomesHistorico): string {
  const rotulo = TABELAS[l.tabela] ?? ROTULO_DE_CAMPO_CAIXA(l.tabela)
  if (l.tabela === 'cliente') return `o ${rotulo}`
  if (l.tabela === 'preco_cliente') {
    const reg = registroDe(l)
    const servico = typeof reg.servico_id === 'string' ? nomes.cadastros.get(reg.servico_id) : undefined
    return servico ? `o ${rotulo} de ${servico}` : `o ${rotulo}`
  }
  const nome = l.registro_id ? nomeReg.get(l.registro_id) : undefined
  return nome ? `o ${rotulo} ${nome}` : `o ${rotulo}`
}

function detalheInsercao(l: LinhaLog, nomes: NomesHistorico): string {
  if (l.tabela !== 'preco_cliente') return ''
  const reg = registroDe(l)
  if (typeof reg.valor !== 'number' && typeof reg.valor !== 'string') return ''
  const pet = typeof reg.pet_id === 'string' ? nomes.cadastros.get(reg.pet_id) : undefined
  return `: ${formatarValor('valor', reg.valor, nomes)}${pet ? ` (${pet})` : ''}`
}

/**
 * Agrupa linhas do mesmo registro, mesmo autor e mesmo segundo numa só entrada; mais recentes primeiro.
 * Linhas só de campos técnicos (ex.: updated_at) somem.
 */
export function montarHistorico(linhas: LinhaLog[], nomes: NomesHistorico): EntradaHistorico[] {
  const nomeReg = nomeDosRegistros(linhas, nomes)
  const grupos = new Map<string, LinhaLog[]>()
  for (const l of linhas) {
    const ms = new Date(l.quando).getTime()
    const segundo = ms - (ms % 1000)
    const k = [l.tabela, l.registro_id, l.usuario_id, l.operacao === 'UPDATE' ? 'U' : l.operacao, segundo].join('|')
    const g = grupos.get(k)
    if (g) g.push(l)
    else grupos.set(k, [l])
  }

  const entradas: EntradaHistorico[] = []
  for (const [chave, grupo] of grupos) {
    const primeira = grupo[0]
    const autor = (primeira.usuario_id && nomes.autores.get(primeira.usuario_id)) || (primeira.usuario_id ? 'Usuário removido' : AUTOR_SISTEMA)
    const o = alvo(primeira, nomeReg, nomes)
    let frase: string
    if (primeira.operacao === 'INSERT') frase = `${autor} criou ${o}${detalheInsercao(primeira, nomes)}`
    else if (primeira.operacao === 'DELETE') frase = `${autor} apagou ${o}${detalheInsercao(primeira, nomes)}`
    else {
      const mudancas = grupo
        .filter((l) => l.campo && !ehCampoEscondido(l.campo))
        .map((l) => {
          const campo = l.campo as string
          return `${nomeDoCampo(campo)} de ${formatarValor(campo, l.valor_antigo, nomes)} para ${formatarValor(campo, l.valor_novo, nomes)}`
        })
      if (mudancas.length === 0) continue
      frase = `${autor} alterou ${o}: ${mudancas.join('; ')}`
    }
    entradas.push({ chave: `${chave}|${primeira.id}`, quando: primeira.quando, quandoTexto: formatarQuando(primeira.quando), autor, frase })
  }
  return entradas
    .sort((a, b) => new Date(b.quando).getTime() - new Date(a.quando).getTime() || b.chave.localeCompare(a.chave))
}
