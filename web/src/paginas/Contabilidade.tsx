// Cartão e banco, antes Contabilidade (Thábata 19/12): Fatura do cartão (subir e conferir) e Extrato bancário (subir e conciliar).
// "Contabilidade" (/admin/contador, antes "Para o contador") saiu daqui e tem tela própria (Tata 31/12). /admin/fatura-cartao e /admin/extrato-banco abrem a aba certa.
import Abas from '../componentes/Abas'
import { useState } from 'react'
import { useSearchParams } from 'react-router'
import Botao from '../componentes/Botao'
import ExtratoBanco from './ExtratoBanco'
import FaturaCartao from './FaturaCartao'
import AvisosDoAssunto from '../componentes/AvisosDoAssunto'
import RedirecionaTela from '../componentes/RedirecionaTela'

export const ABAS_CONTABILIDADE = [
  ['cartao', 'Fatura do cartão'],
  ['extrato', 'Extrato bancário'],
] as const
type Aba = (typeof ABAS_CONTABILIDADE)[number][0]

export default function Contabilidade() {
  const [params] = useSearchParams()
  // até 31/12 "Contabilidade" (/admin/contador, antes "Para o contador") era a terceira aba daqui
  return params.get('aba') === 'contador' ? <RedirecionaTela para="/admin/contador" mais={{ aba: 'enviar' }} /> : <CartaoBanco />
}

function CartaoBanco() {
  const [params, setParams] = useSearchParams()
  const pedida = params.get('aba')
  const aba: Aba = ABAS_CONTABILIDADE.some(([k]) => k === pedida) ? (pedida as Aba) : 'cartao'
  // conferência da fatura ainda não guardada: sair da aba a perderia, então pergunta antes
  const [conferindo, setConferindo] = useState(false)
  const [irPara, setIrPara] = useState<Aba | null>(null)
  if (irPara && !conferindo) setIrPara(null)   // guardou ou salvou: a pergunta não vale mais
  function abrir(k: Aba) {
    setIrPara(null)
    // o mês escolhido vale nas duas abas
    setParams((p) => { const n = new URLSearchParams(p); n.set('aba', k); return n })
  }
  return (
    <div className="flex flex-col max-w-6xl">
      <div className="px-4 pt-4 flex flex-col gap-4">
        <h1 className="font-titulo font-bold text-3xl uppercase">Cartão e banco</h1>
        <Abas rotulo="Abas de Cartão e banco" abas={ABAS_CONTABILIDADE} atual={aba} onTrocar={(k) => (conferindo && k !== aba ? setIrPara(k) : abrir(k))} />
        {irPara && (
          <div role="group" aria-label="Sair da conferência" className="rounded-xl bg-aviso p-3 flex flex-wrap items-center gap-2">
            <p className="font-semibold">A conferência da fatura não foi guardada. Se sair agora, ela se perde.</p>
            <Botao onClick={() => setIrPara(null)}>Continuar na fatura</Botao>
            <Botao variante="secundario" onClick={() => { setConferindo(false); abrir(irPara) }}>Sair sem guardar</Botao>
          </div>
        )}
      </div>
      {aba === 'cartao' && <div className="px-4 pt-3"><AvisosDoAssunto assunto="cartao" /></div>}
      {aba === 'cartao' ? <FaturaCartao aoConferir={setConferindo} /> : <ExtratoBanco />}
    </div>
  )
}
