// U121 · Prestadores › Escala da semana: a mesma grade do Painel, com os dias de costume de todos embaixo.
import { useState } from 'react'
import { Link } from 'react-router'
import AbasPrestadores from '../componentes/AbasPrestadores'
import { useCarregar } from '../componentes/Carregavel'
import DiasCostume from '../componentes/DiasCostume'
import EscalaSemana from '../componentes/EscalaSemana'
import { useSemanaNoEndereco } from '../componentes/SeletorSemana'
import { salvarDiasCostume } from '../dados/escalaSemana'
import { listarPrestadores } from '../dados/prestadores'
import { moduloLigado, useEmpresa } from '../lib/empresa'
import { rotuloFuncao } from '../lib/prestadores'
import { useHoje } from '../lib/useHoje'

export default function EscalaPrestadores() {
  const hoje = useHoje()
  const semana = useSemanaNoEndereco(hoje)
  const financeiro = moduloLigado('financeiro', useEmpresa())
  const { dados, erro, recarregar } = useCarregar(listarPrestadores)
  const [versao, setVersao] = useState(0)
  const [gravando, setGravando] = useState<string | null>(null)
  const [falha, setFalha] = useState<string | null>(null)

  async function trocar(id: string, dias: number[]) {
    setGravando(id)
    setFalha(null)
    try {
      await salvarDiasCostume(id, dias)
      setVersao((v) => v + 1)
    } catch (e) {
      setFalha((e as Error).message)
    } finally {
      recarregar()
      setGravando(null)
    }
  }

  return (
    <main className="p-4 sm:p-6 flex flex-col gap-4 max-w-7xl w-full mx-auto">
      <h1 className="font-titulo font-bold text-3xl uppercase">Escala da semana</h1>
      <AbasPrestadores />
      <section aria-label="Montar a semana" className="min-w-0 bg-white rounded-2xl border border-borda p-4">
        <EscalaSemana hoje={hoje} financeiro={financeiro} versao={versao} semana={semana} />
      </section>
      <section aria-labelledby="sec-costume" className="bg-white rounded-2xl border border-borda p-4 flex flex-col gap-3">
        <div>
          <h2 id="sec-costume" className="text-xl font-bold">Dias de costume</h2>
          <p className="text-sm text-suave">Os dias em que cada pessoa costuma vir. Ela já entra na escala desta semana e da próxima, na van em que trabalhou por último naquele dia; depois você troca à vontade. Quem ainda não trabalhou aparece em “Vêm hoje”. Sem nenhum dia, entra só quando você chama.</p>
        </div>
        {(erro || falha) && <p role="alert" className="text-erro font-semibold">{falha ?? erro}</p>}
        {!dados && !erro && <p className="text-suave">Carregando…</p>}
        <ul className="divide-y divide-borda">
          {dados?.filter((p) => p.ativo).map((p) => (
            <li key={p.id} className="py-2 flex flex-wrap items-center justify-between gap-2">
              <span><Link className="font-semibold" to={`/admin/prestadores/${p.id}`}>{p.nome}</Link> <span className="text-sm text-suave">{rotuloFuncao(p.funcao).toLowerCase()}</span></span>
              <DiasCostume rotulo={`Dias de costume de ${p.nome}`} dias={p.dias_costume ?? []} desabilitado={gravando !== null} onTrocar={(d) => void trocar(p.id, d)} />
            </li>
          ))}
        </ul>
      </section>
    </main>
  )
}
