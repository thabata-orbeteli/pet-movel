/** Tela "Ponto" do Carlos (R42): semana de pagamento, horas do dia e montagem da correção. */
import { minutosTrabalhados, type PontoDia } from './ponto'

/** Semana de pagamento que contém `data`: de domingo (conta na semana seguinte) a sábado. */
export function semanaDe(data: string): string[] {
  const d = new Date(`${data}T12:00:00Z`)
  const domingo = new Date(d.getTime() - d.getUTCDay() * 86_400_000)
  return Array.from({ length: 7 }, (_, i) => new Date(domingo.getTime() + i * 86_400_000).toISOString().slice(0, 10))
}

export function somarDiasData(data: string, n: number): string {
  return new Date(new Date(`${data}T12:00:00Z`).getTime() + n * 86_400_000).toISOString().slice(0, 10)
}

/** Minutos pagos do dia, igual ao banco; nulo = pendente (sem entrada ou sem saída). */
export function minutosDoDia(p: PontoDia): number | null {
  if (!p.entrada || !p.saida) return null
  return minutosTrabalhados(p, 0).minutos
}

/** Hora "HH:MM" de Brasília no dia → ISO com o fuso de Brasília (sem horário de verão desde 2019). */
export function horaParaIso(data: string, hhmm: string): string | null {
  return /^\d{2}:\d{2}$/.test(hhmm) ? `${data}T${hhmm}:00-03:00` : null
}

export type FormCorrecao = { entrada: string; saida_almoco: string; volta_almoco: string; saida: string; semAlmoco: boolean; motivo: string }

/**
 * Argumentos de `corrigir_ponto` a partir do formulário, ou a mensagem do que falta.
 * "Não fez almoço": saída e volta do almoço iguais à saída (almoço de 0 min, não desconta a 1 h).
 */
export function montarCorrecao(data: string, f: FormCorrecao):
  { erro: string } | { entrada: string | null; saida_almoco: string | null; volta_almoco: string | null; saida: string | null; motivo: string } {
  // motivo opcional para o admin (Thábata 16/12)
  const motivo = f.motivo.trim() || 'Corrigido pelo administrador'
  const entrada = horaParaIso(data, f.entrada)
  const saida = horaParaIso(data, f.saida)
  if (f.semAlmoco) {
    if (!entrada || !saida) return { erro: 'Para "não fez almoço", preencha a entrada e a saída.' }
    return { entrada, saida_almoco: saida, volta_almoco: saida, saida, motivo }
  }
  return { entrada, saida_almoco: horaParaIso(data, f.saida_almoco), volta_almoco: horaParaIso(data, f.volta_almoco), saida, motivo }
}
