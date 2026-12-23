import { diaSemExpediente } from './capacidade'

export type Abrangencia = 'nacional' | 'estadual' | 'municipal' | 'empresa'

export const ABRANGENCIAS: { valor: Abrangencia; rotulo: string }[] = [
  { valor: 'nacional', rotulo: 'Nacional' },
  { valor: 'estadual', rotulo: 'Estadual (SP)' },
  { valor: 'municipal', rotulo: 'Municipal' },
  { valor: 'empresa', rotulo: 'Dia da empresa (folga ou meio expediente)' },
]

/** Dia da empresa (U51): sem expediente conta 0 dia útil; meio expediente conta 0,5. */
export const EXPEDIENTES = [
  { valor: 'sem', rotulo: 'Sem expediente' },
  { valor: 'meio', rotulo: 'Meio expediente' },
]

/** Cidades atendidas; o Carlos pode cadastrar outra digitando. */
export const CIDADES_FERIADO = ['São Bernardo do Campo', 'Santo André', 'São Caetano do Sul']

export type FeriadoForm = {
  data: string
  nome: string
  abrangencia: Abrangencia
  cidade: string | null
  /** Só no dia da empresa: true = meio expediente (0,5 dia útil). */
  meio_expediente: boolean
}
export type Feriado = FeriadoForm & { id: string; /** nacional ou estadual: vai trabalhar? nulo = ainda não disse */ trabalha?: boolean | null }

/** Feriado em que o Carlos diz se trabalha: o municipal não para a empresa, e o dia da empresa já diz o expediente. */
export const perguntaSeTrabalha = (f: { abrangencia: Abrangencia }) => f.abrangencia === 'nacional' || f.abrangencia === 'estadual'

const DIAS = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado']
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']

export function nomeMes(m: number): string {
  return MESES[m - 1] ?? ''
}

/** Dia da semana por extenso de uma data ISO (sem depender do fuso). */
export function diaDaSemana(iso: string): string {
  const [a, m, d] = iso.split('-').map(Number)
  return DIAS[new Date(Date.UTC(a, m - 1, d)).getUTCDay()]
}

/** Troca de abrangência: fora de municipal a cidade é limpa; fora do dia da empresa, o meio expediente. */
export function trocarAbrangencia(f: FeriadoForm, abrangencia: Abrangencia): FeriadoForm {
  return {
    ...f,
    abrangencia,
    cidade: abrangencia === 'municipal' ? f.cidade : null,
    meio_expediente: abrangencia === 'empresa' ? f.meio_expediente : false,
  }
}

function dataValida(iso: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false
  const [a, m, d] = iso.split('-').map(Number)
  const dt = new Date(Date.UTC(a, m - 1, d))
  return dt.getUTCFullYear() === a && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d
}

/** Devolve a mensagem de erro, ou null se estiver tudo certo. */
export function validarFeriado(f: FeriadoForm): string | null {
  if (!dataValida(f.data)) return 'Informe a data do feriado.'
  if (!f.nome.trim()) return 'Informe o nome do feriado.'
  if (f.abrangencia === 'municipal' && !f.cidade?.trim()) return 'Escolha a cidade do feriado municipal.'
  return null
}

/** Dados prontos para gravar: nome aparado e cidade só quando municipal. */
export function feriadoParaGravar(f: FeriadoForm): FeriadoForm {
  return {
    data: f.data,
    nome: f.nome.trim(),
    abrangencia: f.abrangencia,
    cidade: f.abrangencia === 'municipal' ? (f.cidade?.trim() ?? null) : null,
    meio_expediente: f.abrangencia === 'empresa' && f.meio_expediente,
  }
}

export type GrupoMes = { mes: number; nome: string; feriados: Feriado[] }

/** Agrupa por mês (ordem do calendário) e ordena por data dentro do mês. */
export function agruparPorMes(lista: Feriado[]): GrupoMes[] {
  const ordenada = [...lista].sort((a, b) => a.data.localeCompare(b.data) || a.nome.localeCompare(b.nome, 'pt-BR'))
  const grupos: GrupoMes[] = []
  for (const f of ordenada) {
    const mes = Number(f.data.slice(5, 7))
    let g = grupos.find((x) => x.mes === mes)
    if (!g) grupos.push((g = { mes, nome: nomeMes(mes), feriados: [] }))
    g.feriados.push(f)
  }
  return grupos
}

export function rotuloAbrangencia(f: Pick<FeriadoForm, 'abrangencia' | 'cidade'> & { meio_expediente?: boolean }): string {
  if (f.abrangencia === 'nacional') return 'Nacional'
  if (f.abrangencia === 'estadual') return 'Estadual (SP)'
  if (f.abrangencia === 'empresa') return f.meio_expediente ? 'Empresa · meio expediente' : 'Empresa · sem expediente'
  return `Municipal · ${f.cidade ?? ''}`
}

export const SENHA_MINIMA = 6

/** Valida a senha digitada duas vezes. Devolve a mensagem de erro, ou null. */
export function validarSenha(senha: string, repetida: string): string | null {
  if (senha.length < SENHA_MINIMA) return `A senha precisa de pelo menos ${SENHA_MINIMA} caracteres.`
  if (senha !== repetida) return 'As duas senhas não são iguais.'
  return null
}

/** Um por dia (nacional e estadual juntos), sem os que já têm resposta e os dias em que a empresa não abre de qualquer jeito. */
export function feriadosSemResposta(
  feriados: { data: string; nome: string; abrangencia: Abrangencia; meio_expediente?: boolean | null; trabalha?: boolean | null }[],
  diasTrabalho?: readonly number[] | null,
): { data: string; nome: string }[] {
  const porDia = new Map<string, string[]>()
  for (const f of feriados) {
    if (!perguntaSeTrabalha(f) || f.trabalha != null || diaSemExpediente(f.data, diasTrabalho, feriados)) continue
    porDia.set(f.data, [...(porDia.get(f.data) ?? []), f.nome])
  }
  return [...porDia].map(([data, nomes]) => ({ data, nome: nomes.join(' e ') }))
}
