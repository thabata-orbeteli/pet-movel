import { useEffect, useMemo, useState, type FormEvent } from 'react'
import LinkCadastro from '../componentes/LinkCadastro'
import Botao from '../componentes/Botao'
import CampoDinheiro from '../componentes/CampoDinheiro'
import { useCarregar } from '../componentes/Carregavel'
import ListaBusca from '../componentes/ListaBusca'
import ReajustePrecosProprios from '../componentes/ReajustePrecosProprios'
import TiposComissao from '../componentes/TiposComissao'
import {
  criarRaca, criarReajuste, criarServico, listarEspecies, listarPrecosProprios,
  listarPrecosServico, listarRacas, listarServicos, listarTabelas, listarTiposComissao, mudarPelagemRaca, mudarPorteRaca,
  mudarServico, salvarPrecoServico,
} from '../dados/precos'
import { formatarReais, lerReais } from '../lib/formatos'
import { PORTES, formatarData, montarGrade, tabelaVigente, valorProprioNaData, vigenciasFuturas, type Porte } from '../lib/precos'
import { opcoesPelagem } from '../lib/pets'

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
function CampoPeso({ valor, rotulo, onSalvar }: { valor: number; rotulo: string; onSalvar: (v: number) => Promise<void> }) {
  const mostrar = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 1 })
  const [texto, setTexto] = useState(mostrar(valor))
  const [estado, setEstado] = useState<'ok' | 'salvando' | 'erro'>('ok')

  async function sair() {
    const n = texto.trim() === '' ? 0 : Number(texto.replace(',', '.'))
    if (Number.isNaN(n) || n < 0 || n > 5) return setEstado('erro')
    const lido = Math.round(n * 10) / 10
    if (lido === valor) return setTexto(mostrar(lido))
    setEstado('salvando')
    try {
      await onSalvar(lido)
      setEstado('ok')
    } catch {
      setEstado('erro')
    }
  }

  return (
    <input aria-label={rotulo} aria-invalid={estado === 'erro'} inputMode="decimal"
      className={`campo w-20 text-right ${estado === 'erro' ? 'border-erro' : ''} ${estado === 'salvando' ? 'opacity-60' : ''}`}
      value={texto} onChange={(e) => setTexto(e.target.value)} onBlur={sair} />
  )
}

export default function Precos() {
  const servicos = useCarregar(listarServicos)
  // U82: coluna "Peso na van" só quando o banco já tem o campo
  const temPeso = (servicos.dados ?? []).some((s) => s.peso_capacidade !== undefined)
  const tabelas = useCarregar(listarTabelas)
  const especies = useCarregar(listarEspecies)
  const racas = useCarregar(listarRacas)
  const comissoes = useCarregar(listarTiposComissao)
  const proprios = useCarregar(() => listarPrecosProprios())

  const [tabelaId, setTabelaId] = useState<string | null>(null)
  const [especieId, setEspecieId] = useState<string | null>(null)
  const [precos, setPrecos] = useState<Awaited<ReturnType<typeof listarPrecosServico>>>([])
  const [erro, setErro] = useState<string | null>(null)

  // Padrões: tabela vigente hoje; nas raças, a primeira espécie (Cão)
  const tabelaAtual = tabelaId ?? tabelaVigente(tabelas.dados ?? [], hoje())?.id ?? tabelas.dados?.[0]?.id ?? null
  const especieAtual = especieId ?? especies.dados?.[0]?.id ?? null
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
      comissoes.recarregar()
    } catch (x) {
      setErro((x as Error).message)
    }
  }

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

  // ---------------------------------------------------------------- reajuste
  const [reajuste, setReajuste] = useState({ nome: '', inicio: '', percentual: '' })
  const [msgReajuste, setMsgReajuste] = useState<string | null>(null)
  async function enviarReajuste(e: FormEvent) {
    e.preventDefault()
    const pct = Number(reajuste.percentual.replace(',', '.') || '0')
    if (!reajuste.inicio || Number.isNaN(pct)) return setMsgReajuste('Informe a data de início e o percentual.')
    if (tabelas.dados?.length && reajuste.inicio <= hoje()) return setMsgReajuste('A data de início precisa ser no futuro.')
    try {
      const id = await criarReajuste(reajuste.nome.trim() || `Reajuste ${formatarData(reajuste.inicio)}`, reajuste.inicio, pct)
      setMsgReajuste(pct !== 0
        ? `Tabela nova criada. Os preços dos pets também sobem ${String(pct).replace('.', ',')}% na mesma data; o valor que o Carlos mudar depois no atendimento vale por cima. Confira os valores por serviço abaixo.`
        : 'Tabela nova criada. Confira e ajuste os valores por serviço abaixo.')
      setReajuste({ nome: '', inicio: '', percentual: '' })
      tabelas.recarregar()
      setTabelaId(id)
    } catch (x) {
      setMsgReajuste((x as Error).message)
    }
  }

  // ---------------------------------------------------------------- nova tabela (Thábata 15/12, U69)
  // Para o Carlos criar a tabela do ano que vem digitando os valores: nasce com os valores da tabela em vigor
  // (o mesmo reajuste de 0%) e fica escolhida na grade para ele trocar valor por valor.
  const [novaTabela, setNovaTabela] = useState<{ nome: string; inicio: string } | null>(null)
  const [msgNova, setMsgNova] = useState<string | null>(null)
  async function enviarNovaTabela(e: FormEvent) {
    e.preventDefault()
    if (!novaTabela) return
    if (!novaTabela.inicio) return setMsgNova('Escolha o dia em que a tabela começa a valer.')
    if (tabelas.dados?.length && novaTabela.inicio <= hoje()) return setMsgNova('A data de início precisa ser no futuro.')
    try {
      const id = await criarReajuste(novaTabela.nome.trim() || `Tabela ${formatarData(novaTabela.inicio)}`, novaTabela.inicio, 0)
      setMsgNova(`Tabela nova criada, valendo a partir de ${formatarData(novaTabela.inicio)}. Ela começou com os valores de hoje: digite os novos valores na grade abaixo. Até essa data, vale a tabela atual. Com 0%, os preços dos pets não mudam: para eles, use "Reajustar preços dos pets" no fim da tela.`)
      setNovaTabela(null)
      tabelas.recarregar()
      setTabelaId(id)
    } catch (x) {
      setMsgNova((x as Error).message)
    }
  }

  const racasDaEspecie = (racas.dados ?? []).filter((r) => r.especie_id === especieAtual)
  const carregando = [servicos, tabelas, especies, racas, comissoes].some((c) => c.carregando)
  const erroCarga = [servicos, tabelas, especies, racas, comissoes].find((c) => c.erro)?.erro

  return (
    <main className="p-4 sm:p-6 flex flex-col gap-4 max-w-5xl w-full mx-auto">
      <div>
        <h1 className="font-titulo font-bold text-3xl uppercase">Tabela de preços</h1>
      </div>
      {(erro || erroCarga) && <p role="alert" className="text-erro font-semibold">{erro ?? erroCarga}</p>}
      {carregando && <p className="text-suave">Carregando…</p>}

      {/* ------------------------------------------------------------ grade */}
      <section className="bg-white rounded-2xl border border-borda p-4 flex flex-col gap-3">
        {/* Tata 20/12 (padrão): os "+" do quadro ficam à direita, na linha da escolha da tabela */}
        <div className="flex flex-wrap gap-3 items-end justify-between">
          <span className="w-full sm:w-80">
          <ListaBusca
            rotulo="Tabela"
            obrigatorio
            opcoes={(tabelas.dados ?? []).map((t) => ({
              valor: t.id,
              rotulo: t.nome,
              detalhe: t.vigencia_inicio > hoje() ? `a partir de ${formatarData(t.vigencia_inicio)}` : `desde ${formatarData(t.vigencia_inicio)}`,
            }))}
            valor={tabelaAtual}
            onChange={setTabelaId}
          />
          </span>
          <span className="flex flex-wrap gap-2">
            {!novaTabela && (
              <Botao variante="secundario" onClick={() => { setNovaTabela({ nome: '', inicio: '' }); setMsgNova(null) }}>+ Tabela</Botao>
            )}
            {!novoServico && (
              <Botao variante="secundario" onClick={() => setNovoServico({ nome: '', descricao: '', comissao: null })}>+ Serviço</Botao>
            )}
          </span>
        </div>
        {novaTabela && (
          <form onSubmit={enviarNovaTabela} className="grid sm:grid-cols-3 gap-3 items-end border-t border-borda pt-3" aria-label="Nova tabela">
            <label className="flex flex-col gap-1 font-semibold">
              Nome (opcional)
              <input className="campo" value={novaTabela.nome} placeholder="Tabela 2027" onChange={(e) => setNovaTabela({ ...novaTabela, nome: e.target.value })} />
            </label>
            <label className="flex flex-col gap-1 font-semibold">
              Começa a valer em
              <input type="date" className="campo" value={novaTabela.inicio} onChange={(e) => setNovaTabela({ ...novaTabela, inicio: e.target.value })} />
            </label>
            <div className="flex gap-2">
              <Botao variante="secundario" onClick={() => { setNovaTabela(null); setMsgNova(null) }}>Cancelar</Botao>
              <Botao type="submit">Salvar e digitar os valores</Botao>
            </div>
          </form>
        )}
        {msgNova && <p role="status" className="font-semibold">{msgNova}</p>}
        {tabela && tabela.vigencia_inicio > hoje() && (
          <p className="rounded-xl bg-aviso p-3 text-sm font-semibold">
            Você está mexendo na {tabela.nome}, que só vale a partir de {formatarData(tabela.vigencia_inicio)}. Até lá, os atendimentos usam a tabela atual.
          </p>
        )}
        {tabelas.dados && tabelas.dados.length === 0 && (
          <p className="text-suave">Nenhuma tabela ainda. Crie a primeira pelo reajuste abaixo (0%), com a data de início.</p>
        )}
        <p className="text-sm text-suave">
          Uma tabela para cão e outra para gato. O valor grava ao sair do campo; campo vazio = sem preço. O porte G não tem
          relação com a comissão G.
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
                  {temPeso && <th className="py-2 px-1 text-right w-24" title="Quanto o serviço soma na capacidade da van; o pet já conta 1 (banho)">Peso na van</th>}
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
                    {temPeso && <td className="py-1.5 px-1">
                      <CampoPeso key={`${s.id}-${s.peso_capacidade ?? 0}`} rotulo={`Peso na van · ${s.nome} (${esp.nome})`}
                        valor={Number(s.peso_capacidade ?? 0)}
                        onSalvar={(v) => mudarServico(s.id, { peso_capacidade: v }).then(servicos.recarregar)} />
                    </td>}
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
        </section>
      ))}

      {/* ------------------------------------------------------------ comissões */}
      <TiposComissao tipos={comissoes.dados ?? []} servicos={servicos.dados ?? []} onMudou={comissoes.recarregar} />

      {/* ------------------------------------------------------------ raças */}
      <section className="bg-white rounded-2xl border border-borda p-4 flex flex-col gap-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 className="text-xl font-bold">Raças</h2>
          <span className="flex flex-wrap items-end gap-2">
          {!novaRaca && <Botao variante="secundario" onClick={() => setNovaRaca({ nome: '', porte: null, pelagem: null })}>+ Raça</Botao>}
          <span className="w-44">
            <ListaBusca
              rotulo="Espécie"
              opcoes={(especies.dados ?? []).map((e) => ({ valor: e.id, rotulo: e.nome }))}
              valor={especieAtual ?? null}
              onChange={(v) => { if (v) setEspecieId(v) }}
              obrigatorio
            />
          </span>
          </span>
        </div>
        <p className="text-sm text-suave">
          O preço vem do pet (na ficha do cliente, seção Preços) ou, sem ele, da tabela por espécie e porte. A raça só
          sugere o porte e a pelagem do pet novo.
        </p>
        {/* Tata 20/12: lista com rolagem própria; título e espécie ficam parados no alto */}
        <ul className="divide-y divide-borda max-h-[32rem] overflow-y-auto pr-1" aria-label="Lista de raças">
          {racasDaEspecie.map((r) => {
            return (
              <li key={r.id} className="py-2 flex flex-wrap items-center justify-between gap-2">
                <span>
                  <span className="font-semibold">{r.nome}</span>
                </span>
                <span className="flex flex-wrap gap-2">
                <span className="w-44">
                  <ListaBusca
                    rotulo={`Pelagem padrão de ${r.nome}`}
                    opcoes={opcoesPelagem()}
                    valor={r.pelagem_padrao}
                    placeholder="no pet"
                    onChange={(p) => mudarPelagemRaca(r.id, p).then(racas.recarregar, (x: Error) => setErro(x.message))}
                  />
                </span>
                <span className="w-36">
                  <ListaBusca
                    rotulo={`Porte-padrão de ${r.nome}`}
                    opcoes={PORTES.map((p) => ({ valor: p, rotulo: p }))}
                    valor={r.porte_padrao}
                    placeholder="no pet"
                    onChange={(p) => mudarPorteRaca(r.id, p as Porte | null).then(racas.recarregar, (x: Error) => setErro(x.message))}
                  />
                </span>
                </span>
              </li>
            )
          })}
        </ul>
        {novaRaca && (
          <form onSubmit={enviarRaca} className="flex flex-wrap gap-2 items-end" aria-label="Nova raça">
            <label className="flex flex-col gap-1 font-semibold">
              Nome da raça
              <input className="campo" value={novaRaca.nome} onChange={(e) => setNovaRaca({ ...novaRaca, nome: e.target.value })} />
            </label>
            <span className="w-44">
              <ListaBusca
                rotulo="Porte-padrão da nova raça"
                opcoes={PORTES.map((p) => ({ valor: p, rotulo: p }))}
                valor={novaRaca.porte}
                placeholder="no pet"
                onChange={(p) => setNovaRaca({ ...novaRaca, porte: p as Porte | null })}
              />
            </span>
            <span className="w-44">
              <ListaBusca
                rotulo="Pelagem padrão da nova raça"
                opcoes={opcoesPelagem()}
                valor={novaRaca.pelagem}
                placeholder="no pet"
                onChange={(p) => setNovaRaca({ ...novaRaca, pelagem: p })}
              />
            </span>
            <Botao variante="secundario" onClick={() => setNovaRaca(null)}>Cancelar</Botao>
            <Botao type="submit">Salvar</Botao>
          </form>
        )}

      </section>

      {/* ------------------------------------------------------------ reajuste */}
      <section className="bg-white rounded-2xl border border-borda p-4 flex flex-col gap-3">
        <h2 className="text-xl font-bold">Reajuste</h2>
        <p className="text-sm text-suave">
          Cria a tabela nova a partir da data, com o percentual (0% só copia). Os preços dos pets sobem junto; valor já
          anotado prevalece.
        </p>
        <form onSubmit={enviarReajuste} className="grid sm:grid-cols-4 gap-3 items-end" aria-label="Criar reajuste">
          <label className="flex flex-col gap-1 font-semibold">
            Nome (opcional)
            <input className="campo" value={reajuste.nome} placeholder="Reajuste 2027" onChange={(e) => setReajuste({ ...reajuste, nome: e.target.value })} />
          </label>
          <label className="flex flex-col gap-1 font-semibold">
            A partir de
            <input type="date" className="campo" value={reajuste.inicio} onChange={(e) => setReajuste({ ...reajuste, inicio: e.target.value })} />
          </label>
          <label className="flex flex-col gap-1 font-semibold">
            Percentual
            <input className="campo text-right" inputMode="decimal" placeholder="0" value={reajuste.percentual}
              onChange={(e) => setReajuste({ ...reajuste, percentual: e.target.value })} />
          </label>
          <Botao type="submit">Criar reajuste</Botao>
        </form>
        {msgReajuste && <p role="status" className="font-semibold">{msgReajuste}</p>}
        <div>
          <p className="font-semibold">Preços dos pets (sobem junto no reajuste com %; o que for anotado depois vale por cima)</p>
          {proprios.dados?.length === 0 && <p className="text-sm text-suave">Nenhum pet com preço diferente da tabela.</p>}
          {/* Tata 20/12: lista com rolagem própria */}
          <ul className="text-sm max-h-[32rem] overflow-y-auto pr-1 divide-y divide-borda" aria-label="Preços dos pets">
            {(proprios.dados ?? []).map((p) => (
              <li key={p.id} className="min-h-11 flex items-center">
                <LinkCadastro clienteId={p.cliente_id}>{p.cliente.nome}</LinkCadastro>
                {p.pet && <span>&nbsp;· {p.pet.nome}</span>}
                {p.desde && p.desde > hoje() && <span className="text-suave">&nbsp;(a partir de {formatarData(p.desde)})</span>}
                <span>&nbsp;· {p.servico.nome}: {formatarReais(valorProprioNaData(p, hoje()))}</span>
                {vigenciasFuturas(p, hoje()).map((v) => (
                  <span key={v.id} className="text-suave">&nbsp;→ {formatarReais(Number(v.valor))} a partir de {formatarData(v.vigencia_inicio)}</span>
                ))}
              </li>
            ))}
          </ul>
        </div>
        <ReajustePrecosProprios proprios={proprios.dados ?? []} onFeito={proprios.recarregar} />
      </section>
    </main>
  )
}
