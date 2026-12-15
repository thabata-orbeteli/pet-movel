import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import Botao from '../componentes/Botao'
import CampoDinheiro from '../componentes/CampoDinheiro'
import { useCarregar } from '../componentes/Carregavel'
import ListaBusca from '../componentes/ListaBusca'
import ReajustePrecosProprios from '../componentes/ReajustePrecosProprios'
import TiposComissao from '../componentes/TiposComissao'
import {
  apagarPrecoRaca, criarRaca, criarReajuste, criarServico, listarEspecies, listarPrecosProprios, listarPrecosRaca,
  listarPrecosServico, listarRacas, listarServicos, listarTabelas, listarTiposComissao, mudarComissao, mudarPorteRaca,
  mudarServico, salvarPrecoRaca, salvarPrecoServico,
} from '../dados/precos'
import { formatarReais, lerReais } from '../lib/formatos'
import { PORTES, formatarData, montarGrade, precoRacaVigente, tabelaVigente, valorProprioNaData, vigenciasFuturas, type Porte } from '../lib/precos'

const hoje = () => new Date().toLocaleDateString('sv-SE') // AAAA-MM-DD local
const amanha = () => new Date(Date.now() + 86_400_000).toLocaleDateString('sv-SE')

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

export default function Precos() {
  const servicos = useCarregar(listarServicos)
  const tabelas = useCarregar(listarTabelas)
  const especies = useCarregar(listarEspecies)
  const racas = useCarregar(listarRacas)
  const comissoes = useCarregar(listarTiposComissao)
  const precosRaca = useCarregar(listarPrecosRaca)
  const proprios = useCarregar(() => listarPrecosProprios())

  const [tabelaId, setTabelaId] = useState<string | null>(null)
  const [especieId, setEspecieId] = useState<string | null>(null)
  const [precos, setPrecos] = useState<Awaited<ReturnType<typeof listarPrecosServico>>>([])
  const [erro, setErro] = useState<string | null>(null)

  // Padrões: tabela vigente hoje e a primeira espécie (Cão)
  const tabelaAtual = tabelaId ?? tabelaVigente(tabelas.dados ?? [], hoje())?.id ?? tabelas.dados?.[0]?.id ?? null
  const especieAtual = especieId ?? especies.dados?.[0]?.id ?? null
  const tabela = tabelas.dados?.find((t) => t.id === tabelaAtual)

  useEffect(() => {
    if (!tabelaAtual) return
    listarPrecosServico(tabelaAtual).then(setPrecos, (e: Error) => setErro(e.message))
  }, [tabelaAtual])

  const grade = useMemo(() => (especieAtual ? montarGrade(precos, especieAtual) : {}), [precos, especieAtual])

  async function salvarCelula(servicoId: string, porte: Porte, valor: number | null) {
    await salvarPrecoServico(tabelaAtual!, servicoId, especieAtual!, porte, valor)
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

  // ---------------------------------------------------------------- preço de raça
  const [pr, setPr] = useState<{ raca: string | null; servico: string | null; valor: number | null; inicio: string }>({
    raca: null, servico: null, valor: null, inicio: hoje(),
  })
  async function enviarPrecoRaca(e: FormEvent) {
    e.preventDefault()
    if (!pr.raca || !pr.servico || pr.valor == null) return setErro('Escolha raça, serviço e valor.')
    try {
      await salvarPrecoRaca(pr.raca, pr.servico, pr.valor, pr.inicio)
      setPr({ raca: null, servico: null, valor: null, inicio: hoje() })
      setErro(null)
      precosRaca.recarregar()
    } catch (x) {
      setErro((x as Error).message)
    }
  }
  const [novaRaca, setNovaRaca] = useState<{ nome: string; porte: Porte | null } | null>(null)
  async function enviarRaca(e: FormEvent) {
    e.preventDefault()
    if (!novaRaca?.nome.trim() || !especieAtual) return setErro('Informe o nome da raça.')
    try {
      await criarRaca(especieAtual, novaRaca.nome.trim(), novaRaca.porte)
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
      setMsgReajuste('Tabela nova criada. Confira e ajuste os valores por serviço abaixo.')
      setReajuste({ nome: '', inicio: '', percentual: '' })
      tabelas.recarregar()
      precosRaca.recarregar()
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
      setMsgNova(`Tabela nova criada, valendo a partir de ${formatarData(novaTabela.inicio)}. Ela começou com os valores de hoje: digite os novos valores na grade abaixo. Até essa data, vale a tabela atual. Clientes com preço próprio não mudam com a tabela: para eles, use "Reajustar preços próprios" no fim da tela.`)
      setNovaTabela(null)
      tabelas.recarregar()
      precosRaca.recarregar()
      setTabelaId(id)
    } catch (x) {
      setMsgNova((x as Error).message)
    }
  }

  const nomeServico = (id: string) => servicos.dados?.find((s) => s.id === id)?.nome ?? ''
  const nomeRaca = (id: string) => racas.dados?.find((r) => r.id === id)?.nome ?? ''
  const racasDaEspecie = (racas.dados ?? []).filter((r) => r.especie_id === especieAtual)
  const precosRacaHoje = precoRacaVigente(
    precosRaca.dados ?? [],
    tabela?.vigencia_inicio && tabela.vigencia_inicio > hoje() ? tabela.vigencia_inicio : hoje(),
  ).filter((p) => p.valor != null)
  const futuros = (precosRaca.dados ?? []).filter((p) => p.vigencia_inicio > hoje())
  const carregando = [servicos, tabelas, especies, racas, comissoes].some((c) => c.carregando)
  const erroCarga = [servicos, tabelas, especies, racas, comissoes, precosRaca].find((c) => c.erro)?.erro

  return (
    <main className="p-4 sm:p-6 flex flex-col gap-4 max-w-5xl w-full mx-auto">
      <div>
        <p className="text-sm text-suave">Só o administrador vê esta tela.</p>
        <h1 className="text-3xl font-bold">Tabela de preços</h1>
      </div>
      {(erro || erroCarga) && <p role="alert" className="text-erro font-semibold">{erro ?? erroCarga}</p>}
      {carregando && <p className="text-suave">Carregando…</p>}

      {/* ------------------------------------------------------------ grade */}
      <section className="bg-white rounded-2xl border border-borda p-4 flex flex-col gap-3">
        <div className="grid sm:grid-cols-2 gap-3 items-end">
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
          <ListaBusca
            rotulo="Espécie"
            opcoes={(especies.dados ?? []).map((e) => ({ valor: e.id, rotulo: e.nome }))}
            valor={especieAtual ?? null}
            onChange={(v) => { if (v) setEspecieId(v) }}
            obrigatorio
          />
        </div>
        {novaTabela ? (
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
              <Botao type="submit">Criar e digitar os valores</Botao>
              <Botao variante="secundario" onClick={() => { setNovaTabela(null); setMsgNova(null) }}>Cancelar</Botao>
            </div>
          </form>
        ) : (
          <Botao variante="secundario" className="self-start" onClick={() => { setNovaTabela({ nome: '', inicio: '' }); setMsgNova(null) }}>
            + Nova tabela
          </Botao>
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
        {tabela && (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse">
              <thead>
                <tr className="text-left text-sm text-suave">
                  <th className="py-2 pr-2">Serviço</th>
                  {PORTES.map((p) => <th key={p} className="py-2 px-1 text-right">{p}</th>)}
                  <th className="py-2 pl-3">Comissão</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {(servicos.dados ?? []).map((s) => {
                  const comissao = comissoes.dados?.find((c) => c.servico_id === s.id)
                  return (
                    <tr key={s.id} className={`border-t border-borda ${s.ativo ? '' : 'opacity-50'}`}>
                      <td className="py-2 pr-2">
                        <span className="font-semibold">{s.nome}</span>
                        {s.descricao && <span className="block text-sm text-suave">{s.descricao}</span>}
                      </td>
                      {PORTES.map((p) => (
                        <td key={p} className="py-2 px-1">
                          <CelulaPreco
                            key={`${tabelaAtual}-${especieAtual}-${grade[s.id]?.[p] ?? ''}`}
                            rotulo={`${s.nome} ${p}`}
                            valor={grade[s.id]?.[p]}
                            onSalvar={(v) => salvarCelula(s.id, p, v)}
                          />
                        </td>
                      ))}
                      <td className="py-2 pl-3 min-w-28">
                        {comissao ? (
                          <CelulaPreco
                            key={comissao.valor}
                            rotulo={`Comissão ${comissao.nome}`}
                            valor={Number(comissao.valor)}
                            onSalvar={async (v) => {
                              if (v == null) throw new Error('vazio')
                              await mudarComissao(comissao.id, v)
                              comissoes.recarregar()
                            }}
                          />
                        ) : (
                          <span className="text-suave">—</span>
                        )}
                      </td>
                      <td className="py-2 pl-2">
                        <Botao variante="secundario" className="text-sm" onClick={() => mudarServico(s.id, { ativo: !s.ativo }).then(servicos.recarregar, (x: Error) => setErro(x.message))}>
                          {s.ativo ? 'Desativar' : 'Reativar'}
                        </Botao>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
        <p className="text-sm text-suave">
          O valor grava ao sair do campo. Campo vazio = sem preço nesta tabela. O porte G da tabela não tem relação com a
          comissão G (cão muito grande, marcada pela equipe). Comissão sem serviço ligado (como a G) fica na seção Comissões, logo abaixo.
        </p>
        {novoServico ? (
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
              <Botao type="submit">Criar serviço</Botao>
            </div>
          </form>
        ) : (
          <Botao variante="secundario" className="self-start" onClick={() => setNovoServico({ nome: '', descricao: '', comissao: null })}>
            + Serviço
          </Botao>
        )}
      </section>

      {/* ------------------------------------------------------------ comissões */}
      <TiposComissao tipos={comissoes.dados ?? []} servicos={servicos.dados ?? []} onMudou={comissoes.recarregar} />

      {/* ------------------------------------------------------------ raças */}
      <section className="bg-white rounded-2xl border border-borda p-4 flex flex-col gap-3">
        <h2 className="text-xl font-bold">Raças e preço exclusivo</h2>
        <p className="text-sm text-suave">
          Ordem do preço: preço do pet → preço do cliente → preço exclusivo da raça → tabela por espécie e porte.
        </p>
        <ul className="divide-y divide-borda">
          {racasDaEspecie.map((r) => {
            const exclusivos = precosRacaHoje.filter((p) => p.raca_id === r.id)
            return (
              <li key={r.id} className="py-2 flex flex-wrap items-center justify-between gap-2">
                <span>
                  <span className="font-semibold">{r.nome}</span>
                  {exclusivos.map((p) => (
                    <span key={p.id} className="block text-sm text-suave">
                      {nomeServico(p.servico_id)}: {formatarReais(Number(p.valor))} desde {formatarData(p.vigencia_inicio)}
                      <button
                        type="button"
                        className="ml-2 min-h-11 px-2 text-erro underline"
                        onClick={() =>
                          salvarPrecoRaca(p.raca_id, p.servico_id, null, amanha()).then(precosRaca.recarregar, (x: Error) => setErro(x.message))
                        }
                      >
                        encerrar a partir de amanhã
                      </button>
                    </span>
                  ))}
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
              </li>
            )
          })}
        </ul>
        {novaRaca ? (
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
            <Botao variante="secundario" onClick={() => setNovaRaca(null)}>Cancelar</Botao>
            <Botao type="submit">Criar raça</Botao>
          </form>
        ) : (
          <Botao variante="secundario" className="self-start" onClick={() => setNovaRaca({ nome: '', porte: null })}>+ Raça</Botao>
        )}

        <form onSubmit={enviarPrecoRaca} className="rounded-xl border border-borda p-3 grid sm:grid-cols-4 gap-3 items-end" aria-label="Preço exclusivo de raça">
          <ListaBusca rotulo="Raça" opcoes={racasDaEspecie.map((r) => ({ valor: r.id, rotulo: r.nome }))} valor={pr.raca} onChange={(v) => setPr({ ...pr, raca: v })} />
          <ListaBusca rotulo="Serviço" opcoes={(servicos.dados ?? []).filter((s) => s.ativo).map((s) => ({ valor: s.id, rotulo: s.nome }))} valor={pr.servico} onChange={(v) => setPr({ ...pr, servico: v })} />
          <CampoDinheiro rotulo="Valor" valor={pr.valor} onChange={(v) => setPr({ ...pr, valor: v })} />
          <label className="flex flex-col gap-1 font-semibold">
            A partir de
            <input type="date" className="campo" value={pr.inicio} onChange={(e) => setPr({ ...pr, inicio: e.target.value })} />
          </label>
          <Botao type="submit" className="sm:col-span-4 justify-self-end">Gravar preço da raça</Botao>
        </form>
        {futuros.length > 0 && (
          <div className="text-sm">
            <p className="font-semibold">Preços de raça programados</p>
            <ul>
              {futuros.map((p) => (
                <li key={p.id} className="flex items-center gap-2">
                  {nomeRaca(p.raca_id)} · {nomeServico(p.servico_id)}:{' '}
                  {p.valor == null ? 'volta para a tabela' : formatarReais(Number(p.valor))} a partir de {formatarData(p.vigencia_inicio)}
                  <button type="button" className="min-h-11 px-2 text-erro underline" onClick={() => apagarPrecoRaca(p.id).then(precosRaca.recarregar)}>
                    remover
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {/* ------------------------------------------------------------ reajuste */}
      <section className="bg-white rounded-2xl border border-borda p-4 flex flex-col gap-3">
        <h2 className="text-xl font-bold">Reajuste</h2>
        <p className="text-sm text-suave">
          Cria uma tabela nova com data de início, copiando a tabela em vigor com o percentual (use 0% para mudar valor por
          serviço depois). Os preços exclusivos de raça sobem junto. Até a data, vale a tabela atual.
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
          <p className="font-semibold">Preços próprios (não mudam no reajuste da tabela; use "Reajustar preços próprios" abaixo)</p>
          {proprios.dados?.length === 0 && <p className="text-sm text-suave">Nenhum cliente com preço próprio.</p>}
          <ul className="text-sm">
            {(proprios.dados ?? []).map((p) => (
              <li key={p.id} className="min-h-11 flex items-center">
                <Link to={`/admin/clientes/${p.cliente_id}`}>{p.cliente.nome}</Link>
                {p.pet && <span>&nbsp;· {p.pet.nome}</span>}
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
