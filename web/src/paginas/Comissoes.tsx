import { useCarregar } from '../componentes/Carregavel'
import TiposComissao from '../componentes/TiposComissao'
import { listarServicos, listarTiposComissao } from '../dados/precos'

/** Equipe › Comissões (U96, Tata 22/12): saiu da tabela de preços e fica junto com o pagamento dos prestadores. */
export default function Comissoes() {
  const servicos = useCarregar(listarServicos)
  const comissoes = useCarregar(listarTiposComissao)
  const erro = [servicos, comissoes].find((c) => c.erro)?.erro
  return (
    <main className="p-4 sm:p-6 flex flex-col gap-4 max-w-3xl lg:max-w-5xl w-full mx-auto">
      <h1 className="font-titulo font-bold text-3xl uppercase">Comissões</h1>
      {erro && <p role="alert" className="text-erro font-semibold">{erro}</p>}
      {(servicos.carregando || comissoes.carregando) && <p className="text-suave">Carregando…</p>}
      <TiposComissao tipos={comissoes.dados ?? []} servicos={servicos.dados ?? []} onMudou={comissoes.recarregar} />
    </main>
  )
}
