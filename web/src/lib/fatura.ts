/** Tela da fatura do cliente (T50): atendimentos com valor, pagamentos e saldo. Só o Carlos. */
import type { ValorItem } from './valores'

export type PagamentoFatura = {
  id: string
  valor: number
  data: string
  origem: 'carlos' | 'van'
  /** baixa do Carlos: Pix ou Dinheiro (Thábata 16/12); antigas sem forma */
  forma?: 'pix' | 'dinheiro' | null
  obs: string | null
  conferido_em: string | null
  estornado_em: string | null
  estorno_motivo: string | null
}

export type AtendimentoBruto = {
  id: string
  data: string
  situacao: string
  itens: { id: string; feito: boolean | null; pet: { id?: string; nome: string } | null; servico: { nome: string } | null }[]
}
export type LinhaServico = { itemId: string; petId?: string; pet: string; servico: string; valor: number | null; ajustado: boolean }
export type DiaFatura = { atendimentoId: string; data: string; linhas: LinhaServico[] }

/** Só finalizados e só os serviços que contam (feito diferente de "não"), com o valor gravado. */
export function montarAtendimentos(atendimentos: AtendimentoBruto[], valores: Map<string, ValorItem[]>): DiaFatura[] {
  return atendimentos
    .filter((a) => a.situacao === 'finalizado')
    .map((a) => {
      const v = valores.get(a.id) ?? []
      return {
        atendimentoId: a.id,
        data: a.data,
        linhas: a.itens.filter((i) => i.feito !== false).map((i) => {
          const x = v.find((y) => y.atendimento_item_id === i.id)
          return { itemId: i.id, ...(i.pet?.id ? { petId: i.pet.id } : {}), pet: i.pet?.nome ?? '', servico: i.servico?.nome ?? '', valor: x?.valor ?? null, ajustado: !!x?.ajustado }
        }),
      }
    })
    .sort((a, b) => a.data.localeCompare(b.data))
}

export const pagamentoConta = (p: Pick<PagamentoFatura, 'estornado_em'>) => !p.estornado_em
export const aConferir = (p: Pick<PagamentoFatura, 'estornado_em' | 'conferido_em'>) => !p.estornado_em && !p.conferido_em

/**
 * Link da fatura para o cliente. Tata 22/12: com VITE_DOMINIO_COBRANCA (ex.: https://cobranca.studiopetmovel.com.br),
 * o link usa o endereço só de cobrança, que não tem tela de login; sem a variável, o endereço do app (como antes).
 */
export function linkDaFatura(token: string, origem: string, cobranca: string | undefined = import.meta.env.VITE_DOMINIO_COBRANCA): string {
  const base = cobranca?.trim() || origem
  return `${base.replace(/\/$/, '')}/f/${token}`
}

/** O app está aberto no endereço de cobrança? Lá só abre a fatura do link. */
export function ehEnderecoCobranca(host: string, cobranca: string | undefined = import.meta.env.VITE_DOMINIO_COBRANCA): boolean {
  if (host.startsWith('cobranca.')) return true
  try { return !!cobranca?.trim() && new URL(cobranca.trim()).host === host } catch { return false }
}
