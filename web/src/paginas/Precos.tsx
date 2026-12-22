import { useEffect, useMemo, useState, type FormEvent } from 'react'
import Botao from '../componentes/Botao'
import CampoDinheiro from '../componentes/CampoDinheiro'
import { useCarregar } from '../componentes/Carregavel'
import ListaBusca from '../componentes/ListaBusca'
import NovosPrecos from '../componentes/NovosPrecos'
import {
  criarServico, listarEspecies, listarPrecosProprios, listarPrecosServico, listarServicos, listarTabelas, mudarServico,
  salvarPrecoServico,
} from '../dados/precos'
import { formatarReais, lerReais } from '../lib/formatos'
import { PORTES, formatarData, montarGrade, tabelaVigente, type Porte } from '../lib/precos'

const hoje = () => new Date().toLocaleDateString('sv-SE') // AAAA-MM-DD local

/** Campo de preço da grade: grava ao sair do campo. */
function CelulaPreco({ valor, rotulo, onSalvar }: { valor?: number; rotulo: string; onSalvar: (v: number | null) => Promise<void> }) {
  const [texto, setTexto] = useState(valor == null ? '' : formatarReais(valor))
  const [estado, setEstado] = useState<'ok' | 'salvando' | 'erro'>('ok')

  async function sair() {
    const lido = lerReais(texto)
    if (Number.isNaN(lido) || (lido != null && lido < 0)) return setEstado('erro')
    if (lido === (valor ?? null)) return setTexto(lido == null ? '' : formatarReais(lido))
    setEstado('salvando')
    try {
      await onSalvar(lido)
      setEstado('ok')
      setTexto(lido == null ? '' : formatarReais(lido))
    } catch {
      setEstado('erro')
    }
  }

  return (
    <input
      aria-label={rotulo}
      aria-invalid={estado === 'erro'}
      className={`campo w-full min-w-24 text-right ${estado === 'erro' ? 'border-erro' : ''} ${estado === 'salvando' ? 'opacity-60' : ''}`}
      inputMode="decimal"
      placeholder="—"
      value={texto}
      onChange={(e) => setTexto(e.target.value)}
      onBlur={sair}
    />
  )
}

/** U82: peso do serviço na capacidade da van (0 a 5, uma casa decimal); grava ao sair do campo. */

/**
 * Tabela de preços (U96, Tata 22/12, prévia aprovada): só a escolha da tabela e as grades Cão e Gato (P/M/G/GG) com
 * "+ Serviço". "+ Tabela" e os dois reajustes viraram "Novos preços a partir de…". Comissões foram para Equipe ›
 * Comissões, Raças para Configurações › Raças e o peso na van para Configurações › Empresa.
 */
export default function Precos() {
  const servicos = useCarregar(listarServicos)
  const tabelas = useCarregar(listarTabelas)
  const especies = useCarregar(listarEspecies)
  const proprios = useCarregar(() => listarPrecosProprios())

  const [tabelaId, setTabelaId] = useState<string | null>(null)
  const [precos, setPrecos] = useState<Awaited<ReturnType<typeof listarPrecosServico>>>([])
  const [erro, setErro] = useState<string | null>(null)
  const [novos, setNovos] = useState(false)
  const [msgNovos, setMsgNovos] = useState<string | null>(null)

  // Padrão: tabela vigente hoje
  const tabelaAtual = tabelaId ?? tabelaVigente(tabelas.dados ?? [], hoje())?.id ?? tabelas.dados?.[0]?.id ?? null
  const tabela = tabelas.dados?.find((t) => t.id === tabelaAtual)

  useEffect(() => {
    if (!tabelaAtual) return
    listarPrecosServico(tabelaAtual).then(setPrecos, (e: Error) => setErro(e.message))
  }, [tabelaAtual])

  // uma grade por espécie (Cão e Gato em tabelas separadas, Tata 20/12)
  const grades = useMemo(
    () => Object.fromEntries((especies.dados ?? []).map((e) => [e.id, montarGrade(precos, e.id)])),
    [precos, especies.dados],
  )

  async function salvarCelula(especie: string, servicoId: string, porte: Porte, valor: number | null) {
    await salvarPrecoServico(tabelaAtual!, servicoId, especie, porte, valor)
    setPrecos(await listarPrecosServico(tabelaAtual!))
  }

  // ---------------------------------------------------------------- novo serviço
  const [novoServico, setNovoServico] = useState<{ nome: string; descricao: string; comissao: number | null } | null>(null)
  async function enviarServico(e: FormEvent) {
    e.preventDefault()
    if (!novoServico?.nome.trim()) return setErro('Informe o nome do serviço.')
    try {
      await criarServico(novoServico.nome.trim(), novoServico.descricao.trim() || null, novoServico.comissao)
      setNovoServico(null)
      setErro(null)
      servicos.recarregar()
    } catch (x) {
      setErro((x as Error).message)
    }
  }

  function criada(id: string, msg: string) {
    setNovos(false)
    setMsgNovos(msg)
    tabelas.recarregar()
    proprios.recarregar()
    setTabelaId(id)
  }

  const carregando = [servicos, tabelas, especies].some((c) => c.carregando)
  const erroCarga = [servicos, tabelas, especies].find((c) => c.erro)?.erro

  return (
    <main className="p-4 sm:p-6 flex flex-col gap-4 max-w-5xl w-full mx-auto">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="font-titulo font-bold text-3xl uppercase">Tabela de preços</h1>
        {!novos && <Botao onClick={() => { setNovos(true); setMsgNovos(null) }}>Novos preços a partir de…</Botao>}
      </div>
      {(erro || erroCarga) && <p role="alert" className="text-erro font-semibold">{erro ?? erroCarga}</p>}
      {carregando && <p className="text-suave">Carregando…</p>}
      {novos && (
        <NovosPrecos proprios={proprios.dados ?? []} temTabela={!!tabelas.dados?.length} hoje={hoje()}
          onCriada={criada} onCancelar={() => setNovos(false)} />
      )}
      {msgNovos && <p role="status" className="font-semibold">{msgNovos}</p>}

      {/* ------------------------------------------------------------ escolha da tabela */}
      <section className="bg-white rounded-2xl border border-borda p-4 flex flex-col gap-3">
        <div className="flex flex-wrap gap-3 items-end justify-between">
          <span className="w-full sm:w-96">
            <ListaBusca
              rotulo="Tabela"
              obrigatorio
              opcoes={(tabelas.dados ?? []).map((t) => ({
                valor: t.id,
                rotulo: t.nome,
                detalhe: t.vigencia_inicio > hoje() ? `vale a partir de ${formatarData(t.vigencia_inicio)}` : `vale desde ${formatarData(t.vigencia_inicio)}`,
              }))}
              valor={tabelaAtual}
              onChange={setTabelaId}
            />
          </span>
          {!novoServico && (
            <Botao variante="secundario" onClick={() => setNovoServico({ nome: '', descricao: '', comissao: null })}>+ Serviço</Botao>
          )}
        </div>
        {tabela && tabela.vigencia_inicio > hoje() && (
          <p className="rounded-xl bg-aviso p-3 text-sm font-semibold">
            Você está mexendo na {tabela.nome}, que só vale a partir de {formatarData(tabela.vigencia_inicio)}. Até lá, os atendimentos usam a tabela atual.
          </p>
        )}
        {tabelas.dados && tabelas.dados.length === 0 && (
          <p className="text-suave">Nenhuma tabela ainda. Crie a primeira em "Novos preços a partir de…".</p>
        )}
        <p className="text-sm text-suave">
          O valor de cada atendimento vem do preço do pet, se ele tiver; senão, desta tabela, pela espécie e pelo porte do
          pet. O valor grava ao sair do campo; campo vazio = sem preço.
        </p>
        {novoServico && (
          <form onSubmit={enviarServico} className="rounded-xl border-2 border-amarelo p-3 grid sm:grid-cols-3 gap-3 items-end" aria-label="Novo serviço">
            <label className="flex flex-col gap-1 font-semibold">
              Nome do serviço
              <input className="campo" value={novoServico.nome} onChange={(e) => setNovoServico({ ...novoServico, nome: e.target.value })} />
            </label>
            <label className="flex flex-col gap-1 font-semibold">
              Descrição
              <input className="campo" value={novoServico.descricao} onChange={(e) => setNovoServico({ ...novoServico, descricao: e.target.value })} />
            </label>
            <CampoDinheiro rotulo="Comissão (opcional)" valor={novoServico.comissao} onChange={(v) => setNovoServico({ ...novoServico, comissao: v })} />
            <div className="sm:col-span-3 flex gap-2 justify-end">
              <Botao variante="secundario" onClick={() => setNovoServico(null)}>Cancelar</Botao>
              <Botao type="submit">Salvar</Botao>
            </div>
          </form>
        )}
      </section>

      {/* ------------------------------------------------------------ uma tabela por espécie (Tata 20/12) */}
      {tabela && (especies.dados ?? []).map((esp) => (
        <section key={esp.id} aria-labelledby={`grade-${esp.id}`} className="bg-white rounded-2xl border border-borda p-4 flex flex-col gap-2">
          <h2 id={`grade-${esp.id}`} className="text-xl font-bold">{esp.nome}</h2>
          <div className="overflow-x-auto rolagem">
            <table className="w-full border-collapse" aria-label={`Preços de ${esp.nome}`}>
              <thead>
                <tr className="text-left text-sm text-suave">
                  <th className="py-2 pr-2">Serviço</th>
                  {PORTES.map((p) => <th key={p} className="py-2 px-1 text-right w-32">{p}</th>)}
                  <th className="w-28" />
                </tr>
              </thead>
              <tbody>
                {(servicos.dados ?? []).map((s) => (
                  <tr key={s.id} className="border-t border-borda">
                    <td className="py-1.5 pr-2">
                      <span className={s.ativo ? 'font-semibold' : 'text-suave'}>{s.nome}{!s.ativo && ' · desativado'}</span>
                      {s.descricao && <span className="block text-sm text-suave">{s.descricao}</span>}
                    </td>
                    {PORTES.map((p) => (
                      <td key={p} className={`py-1.5 px-1 ${s.ativo ? '' : 'opacity-50'}`}>
                        <CelulaPreco
                          key={`${tabelaAtual}-${grades[esp.id]?.[s.id]?.[p] ?? ''}`}
                          rotulo={`${esp.nome} · ${s.nome} ${p}`}
                          valor={grades[esp.id]?.[s.id]?.[p]}
                          onSalvar={(v) => salvarCelula(esp.id, s.id, p, v)}
                        />
                      </td>
                    ))}
                    <td className="py-1.5 pl-2 text-right">
                      <Botao variante="discreto" className="w-24" aria-label={`${s.ativo ? 'Desativar' : 'Reativar'} ${s.nome} (${esp.nome})`}
                        onClick={() => mudarServico(s.id, { ativo: !s.ativo }).then(servicos.recarregar, (x: Error) => setErro(x.message))}>
                        {s.ativo ? 'Desativar' : 'Reativar'}
                      </Botao>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {Object.values(grades[esp.id] ?? {}).length > 0 && (servicos.dados ?? []).some((s) => s.ativo && grades[esp.id]?.[s.id]?.GG == null) && (
            <p className="text-sm text-suave">GG sem valor: até preencher, atendimento de pet GG aparece com o aviso "sem preço".</p>
          )}
        </section>
      ))}
    </main>
  )
}
