import Botao from './Botao'
import { baixarPlanilha, nomeArquivo, type Aba } from '../lib/planilha'

/** "Baixar planilha": um arquivo .xlsx por relatório, com o nome do relatório e do mês (T78). */
export default function BotaoPlanilha({ relatorio, mes, abas }: { relatorio: string; mes: string; abas: () => Aba[] }) {
  return (
    <Botao variante="secundario" className="text-sm self-start" aria-label={`Baixar planilha: ${relatorio}`}
      onClick={() => baixarPlanilha(nomeArquivo(relatorio, mes), abas())}>
      Baixar planilha
    </Botao>
  )
}
