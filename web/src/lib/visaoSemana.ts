// U58 · Visão da semana no Planejamento: grade de segunda a sábado, uma linha por van ativa.
import { avisosFeriado, contaComoFeito, somarDias, type AtendimentoDia, type ClienteDia, type FeriadoDia, type Van } from './planejamento'

export type AtendimentoSemana = {
  id: string
  data: string
  van_id: string
  situacao: AtendimentoDia['situacao']
  cliente: Pick<ClienteDia, 'cidade' | 'condominio'>
  itens: { pet_id: string; feito?: boolean | null }[]
}
export type FeriadoSemana = FeriadoDia & { data: string }
export type Contagem = { clientes: number; pets: number }
export type DiaSemana = { data: string; avisos: string[]; total: Contagem }
export type Semana = { dias: DiaSemana[]; linhas: { van: Van; celulas: Contagem[] }[] }

/** Segunda-feira da semana da data (AAAA-MM-DD); domingo vai para a semana seguinte, como a grade começa na segunda. */
export function segundaDaSemana(iso: string): string {
  const dow = new Date(`${iso}T00:00:00Z`).getUTCDay()
  return somarDias(iso, dow === 0 ? 1 : 1 - dow)
}

/** Seis dias (segunda a sábado) a partir da segunda. */
export function diasDaSemana(segunda: string): string[] {
  return Array.from({ length: 6 }, (_, i) => somarDias(segunda, i))
}

/** Clientes = atendimentos não cancelados; pets contados por atendimento (pet repetido no mesmo atendimento conta 1;
 * o que foi desmarcado na finalização não conta). */
function contar(lista: AtendimentoSemana[]): Contagem {
  const ativos = lista.filter((a) => a.situacao !== 'cancelado')
  return { clientes: ativos.length, pets: ativos.reduce((n, a) => n + new Set(a.itens.filter(contaComoFeito).map((i) => i.pet_id)).size, 0) }
}

export function montarSemana(segunda: string, vans: Van[], atendimentos: AtendimentoSemana[], feriados: FeriadoSemana[]): Semana {
  const datas = diasDaSemana(segunda)
  const doDia = (d: string) => atendimentos.filter((a) => a.data === d)
  return {
    dias: datas.map((d) => ({
      data: d,
      avisos: avisosFeriado(feriados.filter((f) => f.data === d), doDia(d), vans).map((a) => a.texto),
      total: contar(doDia(d)),
    })),
    linhas: vans.map((van) => ({ van, celulas: datas.map((d) => contar(doDia(d).filter((a) => a.van_id === van.id))) })),
  }
}

/** "3 clientes · 4 pets" (singular quando 1). */
export function textoContagem(c: Contagem): string {
  return `${c.clientes} ${c.clientes === 1 ? 'cliente' : 'clientes'} · ${c.pets} ${c.pets === 1 ? 'pet' : 'pets'}`
}
