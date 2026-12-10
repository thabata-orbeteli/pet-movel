// Amostra sintética da fatura do cartão (scripts/amostras), embutida em base64 pelo Vite (só nos testes).
import dados from '../../../scripts/amostras/fatura_cartao_amostra.xlsx?inline'

export function amostraFatura(): Uint8Array {
  const b64 = dados.slice(dados.indexOf(',') + 1)
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
}
