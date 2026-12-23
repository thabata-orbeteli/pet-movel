import { useState, type FormEvent } from 'react'
import Botao from '../componentes/Botao'
import { useCarregar } from '../componentes/Carregavel'
import ListaBusca from '../componentes/ListaBusca'
import { criarRaca, listarEspecies, listarRacas, mudarPelagemRaca, mudarPorteRaca } from '../dados/precos'
import { opcoesPelagem } from '../lib/pets'
import { PORTES, type Porte } from '../lib/precos'

/** Sem padrão: escolhe na ficha do pet (no lugar do ×, que não cabia na linha no celular). */
const NO_PET = { valor: '', rotulo: 'no pet' }

/**
 * Configurações › Raças (U96, Tata 22/12): saiu da tabela de preços. A raça só sugere o porte e a pelagem do pet
 * novo; o preço vem do pet ou da tabela por espécie e porte.
 */
export default function Racas() {
  const especies = useCarregar(listarEspecies)
  const racas = useCarregar(listarRacas)
  const [especieId, setEspecieId] = useState<string | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const especieAtual = especieId ?? especies.dados?.[0]?.id ?? null

  const [novaRaca, setNovaRaca] = useState<{ nome: string; porte: Porte | null; pelagem: string | null } | null>(null)
  async function enviarRaca(e: FormEvent) {
    e.preventDefault()
    if (!novaRaca?.nome.trim() || !especieAtual) return setErro('Informe o nome da raça.')
    try {
      await criarRaca(especieAtual, novaRaca.nome.trim(), novaRaca.porte, novaRaca.pelagem)
      setNovaRaca(null)
      setErro(null)
      racas.recarregar()
    } catch (x) {
      setErro((x as Error).message)
    }
  }

  const racasDaEspecie = (racas.dados ?? []).filter((r) => r.especie_id === especieAtual)
  const erroCarga = [especies, racas].find((c) => c.erro)?.erro

  return (
    <main className="p-4 sm:p-6 flex flex-col gap-4 max-w-3xl lg:max-w-5xl w-full mx-auto">
      <h1 className="font-titulo font-bold text-3xl uppercase">Raças</h1>
      {(erro || erroCarga) && <p role="alert" className="text-erro font-semibold">{erro ?? erroCarga}</p>}
      {(especies.carregando || racas.carregando) && <p className="text-suave">Carregando…</p>}
      <section aria-label="Raças" className="bg-white rounded-2xl border border-borda p-4 flex flex-col gap-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <span className="w-44">
            <ListaBusca
              rotulo="Espécie"
              opcoes={(especies.dados ?? []).map((e) => ({ valor: e.id, rotulo: e.nome }))}
              valor={especieAtual ?? null}
              onChange={(v) => { if (v) setEspecieId(v) }}
              obrigatorio
            />
          </span>
          {!novaRaca && <Botao variante="secundario" onClick={() => setNovaRaca({ nome: '', porte: null, pelagem: null })}>+ Raça</Botao>}
        </div>
        <p className="text-sm text-suave">
          A raça só sugere o porte e a pelagem do pet novo. O preço vem do preço do pet ou, sem ele, da tabela por espécie e porte.
        </p>
        {novaRaca && (
          <form onSubmit={enviarRaca} className="flex flex-wrap gap-2 items-end rounded-xl border-2 border-amarelo p-3" aria-label="Nova raça">
            <label className="flex flex-col gap-1 font-semibold">
              Nome da raça
              <input className="campo" value={novaRaca.nome} onChange={(e) => setNovaRaca({ ...novaRaca, nome: e.target.value })} />
            </label>
            <span className="w-44">
              <ListaBusca rotulo="Porte-padrão da nova raça" opcoes={PORTES.map((p) => ({ valor: p, rotulo: p }))} valor={novaRaca.porte}
                placeholder="no pet" onChange={(p) => setNovaRaca({ ...novaRaca, porte: p as Porte | null })} />
            </span>
            <span className="w-44">
              <ListaBusca rotulo="Pelagem padrão da nova raça" opcoes={opcoesPelagem()} valor={novaRaca.pelagem}
                placeholder="no pet" onChange={(p) => setNovaRaca({ ...novaRaca, pelagem: p })} />
            </span>
            <Botao variante="voltar" onClick={() => setNovaRaca(null)}>Cancelar</Botao>
            <Botao type="submit">Salvar</Botao>
          </form>
        )}
        <div className="rolagem max-h-[40rem]!">
          <table className="w-full table-fixed" aria-label="Lista de raças">
            <thead>
              <tr className="text-left text-sm text-suave">
                <th scope="col" className="py-1 pr-2 font-semibold z-20!">Raça</th>
                <th scope="col" className="py-1 px-1 font-semibold z-20! w-[36%]">Pelagem</th>
                <th scope="col" className="py-1 pl-1 font-semibold z-20! w-[24%]">Porte</th>
              </tr>
            </thead>
            <tbody>
              {racasDaEspecie.map((r) => (
                <tr key={r.id} className="border-t border-borda">
                  <th scope="row" className="py-1.5 pr-2 text-left font-semibold">{r.nome}</th>
                  <td className="py-1.5 px-1">
                    <ListaBusca rotulo={`Pelagem padrão de ${r.nome}`} semRotulo obrigatorio opcoes={[NO_PET, ...opcoesPelagem()]} valor={r.pelagem_padrao ?? ''}
                      onChange={(p) => mudarPelagemRaca(r.id, p || null).then(racas.recarregar, (x: Error) => setErro(x.message))} />
                  </td>
                  <td className="py-1.5 pl-1">
                    <ListaBusca rotulo={`Porte-padrão de ${r.nome}`} semRotulo obrigatorio opcoes={[NO_PET, ...PORTES.map((p) => ({ valor: p, rotulo: p }))]} valor={r.porte_padrao ?? ''}
                      onChange={(p) => mudarPorteRaca(r.id, (p || null) as Porte | null).then(racas.recarregar, (x: Error) => setErro(x.message))} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  )
}
