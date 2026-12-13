/** Caixa da van: tipos, saldo (com o que ainda está na fila) e redução da foto do cupom. */

export type CaixaVan = {
  id: string; data: string; saldo_inicial: number; fechado_em: string | null
  /** U17: última conferência da equipe ("Conferi o caixa"); ausente em dados guardados antes da U17 */
  equipe_conferiu_em?: string | null; equipe_contado?: number | null; equipe_saldo_calculado?: number | null
}

/** 'dinheiro_carlos': "Suprimento", dinheiro que a empresa coloca na van (U12, nome da U17); entra no saldo, não é recebimento de cliente. */
export type TipoMovimento = 'gasto' | 'recebimento' | 'vale' | 'dinheiro_carlos'

/** Entradas somam no saldo; gastos e vales tiram. */
export const ehEntrada = (tipo: TipoMovimento) => tipo === 'recebimento' || tipo === 'dinheiro_carlos'

export type Movimento = {
  id: string
  tipo: TipoMovimento
  valor: number
  hora: string
  descricao: string
  /** ainda guardado no celular */
  aEnviar?: boolean
  /** chegou com o caixa já fechado (o dinheiro está na van; o Carlos confere à parte) */
  aposFechamento?: boolean
}

/** Ação do caixa ainda guardada no celular. */
export type PendenteCaixa = { id: string; funcao: string; args: Record<string, unknown>; hora: string }

export const FUNCOES_CAIXA = ['abrir_caixa', 'registrar_gasto', 'registrar_recebimento', 'registrar_vale', 'registrar_dinheiro_carlos', 'conferir_caixa_van', 'anexar_foto_gasto']

/** Nome que o usuário vê para o tipo 'dinheiro_carlos' (Thábata 09/12, U17: "Suprimento"). */
export const SUPRIMENTO = 'Suprimento'

/** Movimentos ainda na fila, para aparecerem na lista e no saldo (rótulos montados pela tela). */
export function movimentosPendentes(pendentes: PendenteCaixa[], rotulo: (p: PendenteCaixa) => string): Movimento[] {
  const tipo: Record<string, Movimento['tipo']> = {
    registrar_gasto: 'gasto', registrar_recebimento: 'recebimento', registrar_vale: 'vale',
    registrar_dinheiro_carlos: 'dinheiro_carlos',
  }
  return pendentes
    .filter((p) => tipo[p.funcao])
    .map((p) => ({ id: p.id, tipo: tipo[p.funcao], valor: Number(p.args.p_valor), hora: p.hora, descricao: rotulo(p), aEnviar: true }))
}

/** Saldo em dinheiro: sobrou do dia anterior + recebimentos + suprimento − gastos − vales (centavos inteiros). */
export function saldo(saldoInicial: number, movimentos: Pick<Movimento, 'tipo' | 'valor'>[]): number {
  const centavos = movimentos.reduce(
    (t, m) => t + (ehEntrada(m.tipo) ? 1 : -1) * Math.round(m.valor * 100),
    Math.round(saldoInicial * 100),
  )
  return centavos / 100
}

/**
 * Abertura que ainda está na fila (caixa aberto sem sinal): conta como 0 até o banco responder, porque o
 * saldo inicial vem do caixa anterior da van (R60); nulo = não há abertura na fila.
 */
export function aberturaPendente(pendentes: PendenteCaixa[]): number | null {
  return pendentes.some((p) => p.funcao === 'abrir_caixa') ? 0 : null
}

// ---------------------------------------------------------------- foto do cupom

/** Lado maior até `maxLado`, mantendo a proporção (nunca aumenta). */
export function dimensoesReduzidas(largura: number, altura: number, maxLado = 1280): { largura: number; altura: number } {
  const escala = Math.min(1, maxLado / Math.max(largura, altura))
  return { largura: Math.round(largura * escala), altura: Math.round(altura * escala) }
}

/**
 * Reduz para cerca de `alvoBytes` (padrão 150 KB): tenta qualidades decrescentes e, se ainda passar,
 * diminui o tamanho. `codificar` desenha e gera o JPEG (no navegador, com canvas).
 */
export async function reduzirAte(
  largura: number, altura: number,
  codificar: (largura: number, altura: number, qualidade: number) => Promise<Blob>,
  alvoBytes = 150_000,
): Promise<Blob> {
  let dim = dimensoesReduzidas(largura, altura)
  let ultimo: Blob | null = null
  for (let tentativa = 0; tentativa < 4; tentativa++) {
    for (const q of [0.8, 0.65, 0.5]) {
      ultimo = await codificar(dim.largura, dim.altura, q)
      if (ultimo.size <= alvoBytes) return ultimo
    }
    dim = { largura: Math.round(dim.largura * 0.75), altura: Math.round(dim.altura * 0.75) }
  }
  return ultimo!
}

/** No navegador: lê a foto da câmera e devolve um JPEG de ~150 KB. */
export async function reduzirFoto(arquivo: Blob): Promise<Blob> {
  const imagem = await createImageBitmap(arquivo)
  const canvas = document.createElement('canvas')
  const blob = await reduzirAte(imagem.width, imagem.height, (l, a, q) => {
    canvas.width = l
    canvas.height = a
    canvas.getContext('2d')!.drawImage(imagem, 0, 0, l, a)
    return new Promise((ok, falha) => canvas.toBlob((b) => (b ? ok(b) : falha(new Error('Não foi possível ler a foto.'))), 'image/jpeg', q))
  })
  imagem.close()
  return blob
}
