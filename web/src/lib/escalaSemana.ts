// U121 · Escala da semana de montar: quem costuma vir, quem está em cada van, quem não vem e o previsto a pagar.
import { diaSemTrabalho, papelDaFuncao, type FeriadoDia, type Papel } from './planejamento'
import { rotuloFuncao, valorVigente, type FormaPagamento, type Funcao } from './prestadores'
import { diasDaSemana } from './visaoSemana'

export type PessoaEscala = {
  id: string
  nome: string
  ativo: boolean
  funcao: Funcao
  /** administrador que trabalha na van: em quais funções (sem custo) */
  funcoes: Funcao[] | null
  sem_custo: boolean
  forma_pagamento: FormaPagamento | null
  /** 1 = segunda … 7 = domingo; vazio = só quando o Carlos chama */
  dias_costume: number[]
  valores: { valor: number; vigencia_inicio: string }[]
}
export type LinhaEscala = { data: string; van_id: string; prestador_id: string; funcao: Funcao }
export type FaltaEscala = { data: string; prestador_id: string; vem: boolean; comentario: string | null }
export type DadosEscalaSemana = {
  segunda: string
  vans: { id: string; nome: string }[]
  pessoas: PessoaEscala[]
  escala: LinhaEscala[]
  disponibilidade: FaltaEscala[]
  feriados: (FeriadoDia & { data: string })[]
  diasTrabalho: number[] | null
}

export type DiaEscala = {
  data: string
  /** dia em que a empresa não trabalha: nada para montar */
  folga: string | null
  /** feriado em que se pode trabalhar: aparece, mas não cobra dupla */
  feriado: string | null
  /** no feriado, o Carlos disse que trabalha? nulo = ainda não disse */
  trabalha: boolean | null
  passou: boolean
  /** vêm pelos dias de costume (ou marcaram "vem") e ainda não estão numa van */
  livres: PessoaEscala[]
  faltas: { pessoa: PessoaEscala; motivo: string | null }[]
}
export type LugarEscala = { papel: Papel; pessoa: PessoaEscala | null }
export type CelulaEscala = { lugares: LugarEscala[]; incompleta: boolean }

export const diaIso = (data: string) => new Date(`${data}T12:00:00Z`).getUTCDay() || 7
const doPapel = (e: LinhaEscala, papel: Papel) => papelDaFuncao(e.funcao) === papel

/** Lugares que a pessoa pode ocupar na van. */
export const papeisDaPessoa = (p: PessoaEscala): Papel[] => [...new Set((p.funcoes?.length ? p.funcoes : [p.funcao]).map(papelDaFuncao))]
/** A função do cadastro (Thábata 23/12); o administrador que trabalha na van não tem uma só: vale o lugar. */
export const funcaoDaPessoa = (p: PessoaEscala, papel: Papel) =>
  (p.funcoes?.length ? (papel === 'motorista' ? 'motorista' : 'banhista') : rotuloFuncao(p.funcao).toLowerCase())
export const temCostume = (d: DadosEscalaSemana) => d.pessoas.some((p) => p.ativo && p.dias_costume.length > 0)

export function montarEscala(d: DadosEscalaSemana, hoje: string): { dias: DiaEscala[]; linhas: { van: { id: string; nome: string }; celulas: CelulaEscala[] }[] } {
  const pessoa = new Map(d.pessoas.map((p) => [p.id, p]))
  const dias = diasDaSemana(d.segunda).map((data): DiaEscala => {
    const feriados = d.feriados.filter((f) => f.data === data)
    const marca = new Map(d.disponibilidade.filter((x) => x.data === data).map((x) => [x.prestador_id, x]))
    const naVan = new Set(d.escala.filter((e) => e.data === data).map((e) => e.prestador_id))
    const inteiro = feriados.find((f) => f.abrangencia !== 'empresa' && f.abrangencia !== 'municipal' && !f.meio_expediente)
    return {
      data,
      folga: diaSemTrabalho(data, d.diasTrabalho ?? undefined, feriados),
      feriado: inteiro?.nome ?? null,
      trabalha: inteiro?.trabalha ?? null,
      passou: data < hoje,
      livres: d.pessoas.filter((p) => p.ativo && !naVan.has(p.id) && (marca.get(p.id)?.vem ?? p.dias_costume.includes(diaIso(data)))),
      faltas: [...marca.values()].filter((x) => !x.vem && pessoa.get(x.prestador_id)?.ativo)
        .map((x) => ({ pessoa: pessoa.get(x.prestador_id)!, motivo: x.comentario })),
    }
  })
  return {
    dias,
    linhas: d.vans.map((van) => ({
      van,
      celulas: dias.map((dia) => {
        const daVan = d.escala.filter((e) => e.data === dia.data && e.van_id === van.id)
        const lugares = (['motorista', 'banho'] as const).map((papel) => ({
          papel, pessoa: pessoa.get(daVan.find((e) => doPapel(e, papel))?.prestador_id ?? '') ?? null,
        }))
        return { lugares, incompleta: !dia.passou && !dia.folga && !dia.feriado && lugares.some((l) => !l.pessoa) }
      }),
    })),
  }
}

export type OpcaoEscala = { pessoa: PessoaEscala; detalhe: string; naoVem: boolean }

/** Quem pode entrar no lugar: primeiro quem vem no dia e está livre, depois quem não tem dia de costume e os outros, depois quem está noutra van, e quem não vem. */
export function opcoesDoLugar(d: DadosEscalaSemana, data: string, vanId: string, papel: Papel): OpcaoEscala[] {
  const lista = d.pessoas.filter((p) => p.ativo && papeisDaPessoa(p).includes(papel)).flatMap((p) => {
    const aqui = d.escala.find((e) => e.data === data && e.prestador_id === p.id)
    if (aqui?.van_id === vanId) return []
    const marca = d.disponibilidade.find((x) => x.data === data && x.prestador_id === p.id)
    const naoVem = marca?.vem === false
    const vem = marca?.vem ?? p.dias_costume.includes(diaIso(data))
    const [ordem, detalhe] = naoVem ? [4, `não vem${marca?.comentario ? ` (${marca.comentario})` : ''}`]
      : aqui ? [3, `está na ${d.vans.find((v) => v.id === aqui.van_id)?.nome ?? 'outra van'}`]
        : vem ? [0, 'vem hoje']
          : p.funcoes?.length ? [2, 'sem custo']
            : p.dias_costume.length ? [2, 'não é dia de costume'] : [1, rotuloFuncao(p.funcao).toLowerCase()]
    return [{ pessoa: p, detalhe, naoVem, ordem }]
  })
  return lista.sort((a, b) => a.ordem - b.ordem || a.pessoa.nome.localeCompare(b.pessoa.nome, 'pt-BR'))
    .map(({ pessoa, detalhe, naoVem }) => ({ pessoa, detalhe, naoVem }))
}

export type Previsto = { pessoa: PessoaEscala; dias: number; porHora: boolean; semValor: boolean; total: number }

/** Diárias da semana × valor vigente em cada dia. Quem recebe por hora entra só com os dias; sem custo fica fora. */
export function previstoSemana(d: DadosEscalaSemana): Previsto[] {
  return d.pessoas.flatMap((pessoa) => {
    const datas = d.escala.filter((e) => e.prestador_id === pessoa.id).map((e) => e.data)
    if (!datas.length || pessoa.sem_custo || pessoa.funcoes?.length) return []
    const porHora = pessoa.forma_pagamento === 'hora'
    const valores = datas.map((x) => valorVigente(pessoa.valores, x)?.valor ?? null)
    return [{
      pessoa, dias: datas.length, porHora, semValor: !porHora && valores.some((v) => v == null),
      total: porHora ? 0 : valores.reduce<number>((s, v) => s + (v ?? 0), 0),
    }]
  }).sort((a, b) => b.dias - a.dias || a.pessoa.nome.localeCompare(b.pessoa.nome, 'pt-BR'))
}
