/**
 * Abrir o cadastro do cliente (ou do pet) de qualquer tela e voltar para ela (Thábata 16/12).
 * O endereço da tela de origem vai em ?voltar=; só aceita telas do admin (nada de site de fora).
 */
const TELAS: [RegExp, string][] = [
  [/^\/admin\/?(\?|$)/, 'a Agenda'],
  [/^\/admin\/semana/, 'a semana'],
  [/^\/admin\/painel/, 'o Painel'],
  [/^\/admin\/encaixar/, 'Pendências'],
  [/^\/admin\/caixas/, 'o Caixa das vans'],
  [/^\/admin\/fechamento/, 'o Fechamento'],
  [/^\/admin\/faturas\//, 'a fatura'],
  [/^\/admin\/cobrancas/, 'as cobranças'],
  [/^\/admin\/relatorios/, 'os Relatórios'],
  [/^\/admin\/precos/, 'Preços'],
  [/^\/admin\/lembretes/, 'os lembretes'],
  [/^\/admin\/clientes\/?(\?|$)/, 'clientes'],
]

/** O endereço de volta, se for uma tela do admin; senão null. */
export function voltarSeguro(v: string | null | undefined): string | null {
  if (!v || !v.startsWith('/admin') || v.startsWith('//') || v.includes('://') || v.includes('\\')) return null
  return v
}

/** "Voltar para a Agenda", "Voltar para o Fechamento"…; tela desconhecida: "Voltar". */
export function rotuloVoltar(v: string): string {
  const t = TELAS.find(([re]) => re.test(v))
  return t ? `Voltar para ${t[1]}` : 'Voltar'
}

/** Link para o cadastro do cliente (e do pet, se vier) com a volta para a tela de agora. */
export function linkCadastro(clienteId: string, aqui: string, petId?: string | null): string {
  return `/admin/clientes/${clienteId}?voltar=${encodeURIComponent(aqui)}${petId ? `&pet=${petId}` : ''}`
}
