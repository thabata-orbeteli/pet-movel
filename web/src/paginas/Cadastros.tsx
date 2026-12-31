import { textoPadrao } from '../lib/lembretes'
import ItensReposicao from '../componentes/ItensReposicao'
import { useState, type FormEvent, type ReactNode } from 'react'
import { Navigate, useSearchParams } from 'react-router'
import Abas from '../componentes/Abas'
import Botao from '../componentes/Botao'
import CampoDinheiro from '../componentes/CampoDinheiro'
import { useCarregar } from '../componentes/Carregavel'
import ListaBusca from '../componentes/ListaBusca'
import TestarEmail from '../componentes/TestarEmail'
import MultasVan from '../componentes/MultasVan'
import DocumentosVan from '../componentes/DocumentosVan'
import { SecaoFornecedores } from '../componentes/CadastrosContas'
import SecaoCondominios from '../componentes/SecaoCondominios'
import { SecaoRotina } from '../componentes/CadastrosRotina'
import { AtalhoFaseTestes } from './FaseTestes'
import * as dados from '../dados/cadastros'
import type { CategoriaGasto, UsoCategoria, Van } from '../dados/cadastros'
import {
  ABRANGENCIAS, CIDADES_FERIADO, EXPEDIENTES, agruparPorMes, diaDaSemana, feriadoParaGravar, perguntaSeTrabalha, rotuloAbrangencia,
  trocarAbrangencia, validarFeriado, type Abrangencia, type Feriado, type FeriadoForm,
} from '../lib/feriados'
import { formatarData } from '../lib/precos'
import { formatarReais } from '../lib/formatos'
import { cpfParaGravar, formatarCpf } from '../lib/socios'
import {
  cadastrarBairroAtendido, listarBairrosAtendidos, listarCondominios, listarEnderecosClientes, removerBairroAtendido,
} from '../dados/clientes'
import { agruparAreas, chaveArea, descreverOrigem } from '../lib/areas'
import CampoCep from '../componentes/CampoCep'
import CampoCidade from '../componentes/CampoCidade'
import { MODULOS } from '../lib/empresa'
import AvisosDoAssunto from '../componentes/AvisosDoAssunto'
import TrabalhaFeriado from '../componentes/TrabalhaFeriado'
import { useHoje } from '../lib/useHoje'
import TempoServicos from '../componentes/TempoServicos'
import TemposReais from '../componentes/TemposReais'

/** Executa uma ação e mostra o erro na seção, sem quebrar a tela. */
function useAcao(depois: () => void) {
  const [erro, setErro] = useState<string | null>(null)
  async function rodar(fn: () => Promise<unknown>): Promise<boolean> {
    setErro(null)
    try {
      await fn()
      depois()
      return true
    } catch (e) {
      setErro((e as Error).message)
      return false
    }
  }
  return { erro, setErro, rodar }
}

const caixa = 'bg-white rounded-2xl border border-borda p-4 flex flex-col gap-3'
const rolagem = `${caixa} caixa-rolagem`

// ---------------------------------------------------------------- bairros atendidos (U19)

/** Lista que junta clientes ativos, condomínios e bairros cadastrados à mão (U53). Só consulta: não trava nada. */
function SecaoBairros() {
  const enderecos = useCarregar(listarEnderecosClientes)
  const condominios = useCarregar(listarCondominios)
  const manuais = useCarregar(listarBairrosAtendidos)
  const [busca, setBusca] = useState('')
  const [novo, setNovo] = useState<{ cep: string; bairro: string; cidade: string } | null>(null)
  const { erro, setErro, rodar } = useAcao(manuais.recarregar)
  const areas = agruparAreas(enderecos.dados ?? [], condominios.dados ?? [], manuais.dados ?? [])
  const filtro = chaveArea(busca, '')?.split('|')[0] ?? ''
  const lista = filtro ? areas.filter((a) => (chaveArea(a.bairro, a.cidade) ?? '').includes(filtro)) : areas
  const carregou = !!enderecos.dados && !!condominios.dados && !!manuais.dados
  const erroCarga = enderecos.erro ?? condominios.erro ?? manuais.erro

  async function salvar(e: FormEvent) {
    e.preventDefault()
    if (!novo) return
    if (!novo.bairro.trim()) return setErro('Informe o bairro.')
    if (novo.cep && novo.cep.length !== 8) return setErro('CEP incompleto (8 números).')
    const ok = await rodar(() => cadastrarBairroAtendido({ bairro: novo.bairro.trim(), cidade: novo.cidade.trim(), cep: novo.cep || null }))
    if (ok) setNovo(null)
  }

  return (
    <section className={caixa} aria-labelledby="sec-bairros">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="sec-bairros" className="text-xl font-bold">Bairros atendidos ({areas.length})</h2>
        {!novo && <Botao variante="secundario" onClick={() => { setErro(null); setNovo({ cep: '', bairro: '', cidade: '' }) }}>+ Bairro</Botao>}
      </div>
      <p className="text-sm text-suave">Bairros dos clientes e condomínios. Bairro novo no cadastro do cliente só gera aviso.</p>
      {novo && (
        <form onSubmit={salvar} className="flex flex-col gap-3 rounded-2xl border-2 border-amarelo p-3" aria-label="Cadastrar bairro">
          <CampoCep rotulo="CEP (opcional)" valor={novo.cep} onChange={(cep) => setNovo((a) => a && { ...a, cep })}
            onEndereco={(x) => setNovo((a) => a && { ...a, bairro: x.bairro || a.bairro, cidade: x.cidade || a.cidade })} />
          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1 font-semibold">
              Bairro
              <input className="campo" value={novo.bairro} onChange={(e) => setNovo({ ...novo, bairro: e.target.value })} />
            </label>
            <CampoCidade valor={novo.cidade || null} onChange={(x) => setNovo((a) => a && { ...a, cidade: x ?? '' })} />
          </div>
          <div className="flex gap-2 justify-end">
            <Botao variante="voltar" onClick={() => { setErro(null); setNovo(null) }}>Cancelar</Botao>
            <Botao type="submit">Salvar bairro</Botao>
          </div>
        </form>
      )}
      {erro && <p role="alert" className="text-erro font-semibold">{erro}</p>}
      <input className="campo" placeholder="Buscar bairro ou cidade" aria-label="Buscar bairro" value={busca} onChange={(e) => setBusca(e.target.value)} />
      {erroCarga && <p role="alert" className="text-erro">{erroCarga}</p>}
      <ul className="flex flex-col divide-y divide-borda max-h-96 overflow-auto">
        {lista.map((a) => (
          <li key={`${a.bairro}|${a.cidade}`} className="py-2 flex items-center justify-between gap-2">
            <div>
              <p className="font-semibold">{a.bairro}{a.cidade ? ` · ${a.cidade}` : ''}</p>
              <p className="text-sm text-suave">{descreverOrigem(a)}{a.ceps.length ? ` · CEP ${a.ceps.join(', ')}` : ''}</p>
            </div>
            {a.manual && (
              <Botao variante="discreto" className="min-w-24" aria-label={`Remover ${a.bairro}`}
                onClick={() => rodar(() => removerBairroAtendido(a.manual!))}>Remover</Botao>
            )}
          </li>
        ))}
        {carregou && lista.length === 0 && <li className="py-2 text-suave">Nenhum bairro.</li>}
      </ul>
    </section>
  )
}

// ---------------------------------------------------------------- vans
function SecaoVans() {
  const { dados: vans, erro: erroCarga, recarregar } = useCarregar(dados.listarVans)
  const { erro, rodar } = useAcao(recarregar)
  const [editando, setEditando] = useState<Partial<Van> | null>(null)
  const [nome, setNome] = useState('')
  const [placa, setPlaca] = useState('')
  const [licenciamento, setLicenciamento] = useState('')
  const [multasDe, setMultasDe] = useState<string | null>(null)
  const [documentosDe, setDocumentosDe] = useState<string | null>(null)

  function abrir(v: Partial<Van>) {
    setEditando(v)
    setNome(v.nome ?? '')
    setPlaca(v.placa ?? '')
    setLicenciamento(v.vencimento_licenciamento ?? '')
  }
  async function salvar(e: FormEvent) {
    e.preventDefault()
    if (!nome.trim()) return
    const p = placa.trim() || null
    const l = licenciamento || null
    const feito = await rodar(() => (editando?.id ? dados.editarVan(editando.id, nome.trim(), p, l) : dados.criarVan(nome.trim(), p, l)))
    if (feito) setEditando(null)
  }

  return (
    <section className={rolagem} aria-labelledby="sec-vans">
      <div className="flex items-center justify-between gap-3">
        <h2 id="sec-vans" className="text-2xl font-bold">Vans</h2>
        <Botao variante="secundario" onClick={() => abrir({})}>+ Van</Botao>
      </div>
      {editando && (
        <form onSubmit={salvar} aria-label="Van" className="grid gap-3 sm:grid-cols-[1fr_1fr_1fr_auto] items-end bg-fundo rounded-xl p-3">
          <label className="flex flex-col gap-1 font-semibold">
            Nome da van
            <input className="campo" value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Van 1" required />
          </label>
          <label className="flex flex-col gap-1 font-semibold">
            Placa
            <input className="campo" value={placa} onChange={(e) => setPlaca(e.target.value.toUpperCase())} />
          </label>
          <label className="flex flex-col gap-1 font-semibold">
            Vencimento do licenciamento
            <input type="date" className="campo" value={licenciamento} onChange={(e) => setLicenciamento(e.target.value)} />
          </label>
          <div className="flex gap-2">
            <Botao type="submit">Salvar</Botao>
            <Botao variante="voltar" onClick={() => setEditando(null)}>Cancelar</Botao>
          </div>
        </form>
      )}
      {(erro || erroCarga) && <p role="alert" className="text-erro">{erro ?? erroCarga}</p>}
      <ul className="divide-y divide-borda">
        {(vans ?? []).map((v) => (
          <li key={v.id} className="py-2 flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className={v.ativa ? '' : 'text-suave'}>
                <span className="font-semibold">{v.nome}</span>
                <span className="block text-sm text-suave">
                  {v.placa ?? 'sem placa'}{!v.ativa && ' · desativada'}
                  {' · '}{v.vencimento_licenciamento ? `licenciamento vence ${formatarData(v.vencimento_licenciamento)}` : 'sem vencimento do licenciamento'}
                </span>
              </span>
              <span className="flex flex-wrap gap-2">
                <Botao variante="discreto" className="min-w-24" aria-expanded={documentosDe === v.id}
                  onClick={() => setDocumentosDe(documentosDe === v.id ? null : v.id)} aria-label={`Documentos da ${v.nome}`}>Documentos</Botao>
                <Botao variante="discreto" className="min-w-24" aria-expanded={multasDe === v.id}
                  onClick={() => setMultasDe(multasDe === v.id ? null : v.id)} aria-label={`Multas da ${v.nome}`}>Multas</Botao>
                <Botao variante="discreto" className="min-w-24" onClick={() => abrir(v)} aria-label={`Editar ${v.nome}`}>Editar</Botao>
                <Botao variante="discreto" className="min-w-24" onClick={() => {
                  if (v.ativa && !window.confirm(`Desativar a ${v.nome}? Ela sai da Agenda, da escala e do Caixa das vans. Nada é apagado e dá para reativar aqui.`)) return
                  void rodar(() => dados.ativarVan(v.id, !v.ativa))
                }}
                  aria-label={`${v.ativa ? 'Desativar' : 'Reativar'} ${v.nome}`}>
                  {v.ativa ? 'Desativar' : 'Reativar'}
                </Botao>
              </span>
            </div>
            {documentosDe === v.id && <DocumentosVan vanId={v.id} vanNome={v.nome} />}
            {multasDe === v.id && <MultasVan vanId={v.id} vanNome={v.nome} />}
          </li>
        ))}
        {vans && vans.length === 0 && <li className="py-2 text-suave">Nenhuma van cadastrada.</li>}
      </ul>
    </section>
  )
}

// ---------------------------------------------------------------- feriados
const FERIADO_VAZIO = (ano: number): FeriadoForm => ({ data: `${ano}-01-01`, nome: '', abrangencia: 'nacional', cidade: null, meio_expediente: false })

function SecaoFeriados() {
  const hoje = useHoje()
  const [ano, setAno] = useState(() => new Date().getFullYear())
  const { dados: lista, erro: erroCarga, recarregar } = useCarregar(() => dados.listarFeriados(ano), ano)
  const { erro, setErro, rodar } = useAcao(recarregar)
  const [editando, setEditando] = useState<{ id?: string; f: FeriadoForm } | null>(null)
  const [cidadesNovas, setCidadesNovas] = useState<string[]>([])

  const cidades = [...new Set([...CIDADES_FERIADO, ...(lista ?? []).map((f) => f.cidade).filter((c): c is string => !!c), ...cidadesNovas])]

  function mudarAno(novo: number) {
    setAno(novo)
    setEditando(null)
  }
  async function salvar(e: FormEvent) {
    e.preventDefault()
    if (!editando) return
    const msg = validarFeriado(editando.f)
    if (msg) return setErro(msg)
    const f = feriadoParaGravar(editando.f)
    const feito = await rodar(() => (editando.id ? dados.editarFeriado(editando.id, f) : dados.criarFeriado(f)))
    if (feito) setEditando(null)
  }
  const grupos = agruparPorMes(lista ?? [])
  const f = editando?.f

  return (
    <section className={rolagem} aria-labelledby="sec-feriados">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="sec-feriados" className="text-2xl font-bold">Feriados</h2>
        <div className="flex items-center gap-2">
          <Botao variante="secundario" aria-label="Ano anterior" onClick={() => mudarAno(ano - 1)}>‹</Botao>
          <span className="font-bold text-lg min-w-14 text-center" aria-live="polite">{ano}</span>
          <Botao variante="secundario" aria-label="Próximo ano" onClick={() => mudarAno(ano + 1)}>›</Botao>
          <Botao variante="secundario" onClick={() => { setErro(null); setEditando({ f: FERIADO_VAZIO(ano) }) }}>+ Feriado</Botao>
        </div>
      </div>
      <p className="text-sm text-suave">Diga em cada feriado se vai trabalhar. “Não”: todos saem da escala e a Agenda não aceita marcar. “Sim”: quem costuma vir entra na escala.</p>

      {editando && f && (
        <form onSubmit={salvar} aria-label="Feriado" className="flex flex-col gap-3 bg-fundo rounded-xl p-3">
          <div className="grid gap-3 sm:grid-cols-[10rem_1fr]">
            <label className="flex flex-col gap-1 font-semibold">
              Data
              <input type="date" className="campo" value={f.data}
                onChange={(e) => setEditando({ ...editando, f: { ...f, data: e.target.value } })} />
            </label>
            <label className="flex flex-col gap-1 font-semibold">
              Nome do feriado
              <input className="campo" value={f.nome}
                onChange={(e) => setEditando({ ...editando, f: { ...f, nome: e.target.value } })} />
            </label>
          </div>
          <ListaBusca
            rotulo="Abrangência"
            opcoes={ABRANGENCIAS}
            valor={f.abrangencia}
            onChange={(v) => { if (v) setEditando({ ...editando, f: trocarAbrangencia(f, v as Abrangencia) }) }}
            obrigatorio
          />
          {f.abrangencia === 'municipal' && (
            <ListaBusca rotulo="Cidade" obrigatorio
              opcoes={cidades.map((c) => ({ valor: c, rotulo: c }))}
              valor={f.cidade}
              onChange={(c) => setEditando({ ...editando, f: { ...f, cidade: c } })}
              onCriar={(c) => {
                setCidadesNovas((x) => [...x, c])
                setEditando({ ...editando, f: { ...f, cidade: c } })
              }} />
          )}
          {f.abrangencia === 'empresa' && (
            <ListaBusca rotulo="Expediente" obrigatorio
              opcoes={EXPEDIENTES}
              valor={f.meio_expediente ? 'meio' : 'sem'}
              onChange={(v) => { if (v) setEditando({ ...editando, f: { ...f, meio_expediente: v === 'meio' } }) }} />
          )}
          <div className="flex gap-2">
            <Botao type="submit">Salvar feriado</Botao>
            <Botao variante="voltar" onClick={() => setEditando(null)}>Cancelar</Botao>
          </div>
        </form>
      )}
      {(erro || erroCarga) && <p role="alert" className="text-erro">{erro ?? erroCarga}</p>}
      {lista && grupos.length === 0 && <p className="text-suave">Nenhum feriado cadastrado em {ano}.</p>}
      {grupos.map((g) => (
        <div key={g.mes}>
          <h3 className="font-titulo font-bold uppercase tracking-wide text-suave">{g.nome}</h3>
          <ul className="divide-y divide-borda">
            {g.feriados.map((x: Feriado) => (
              <li key={x.id} className="py-2 flex flex-wrap items-center justify-between gap-2">
                <span>
                  <span className="font-semibold">{formatarData(x.data)} · {x.nome}</span>
                  <span className="block text-sm text-suave">{diaDaSemana(x.data)} · {rotuloAbrangencia(x)}</span>
                </span>
                <span className="flex flex-wrap items-center gap-2">
                  {perguntaSeTrabalha(x) && x.data >= hoje && (
                    <TrabalhaFeriado rotulo={x.nome} trabalha={x.trabalha ?? null} onTrocar={(t) => void rodar(() => dados.definirTrabalhaFeriado(x.data, t))} />
                  )}
                  <Botao variante="discreto" className="min-w-24" aria-label={`Editar ${x.nome}`}
                    onClick={() => { setErro(null); setEditando({ id: x.id, f: { data: x.data, nome: x.nome, abrangencia: x.abrangencia, cidade: x.cidade, meio_expediente: x.meio_expediente } }) }}>
                    Editar
                  </Botao>
                  <Botao variante="discreto" className="min-w-24" aria-label={`Apagar ${x.nome}`}
                    onClick={() => { if (window.confirm(`Apagar o feriado "${x.nome}"?`)) rodar(() => dados.apagarFeriado(x.id)) }}>
                    Apagar
                  </Botao>
                </span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  )
}

// ---------------------------------------------------------------- categorias de gasto
const USOS: { valor: UsoCategoria; rotulo: string }[] = [
  { valor: 'ambos', rotulo: 'As duas' },
  { valor: 'van', rotulo: 'Caixa da van' },
  { valor: 'mes', rotulo: 'Despesas do mês' },
]
const rotuloUso = (u: UsoCategoria) => USOS.find((x) => x.valor === u)?.rotulo ?? u

function EscolherUso({ valor, rotulo, mudar, semRotulo }: {
  valor: UsoCategoria; rotulo: string; mudar: (u: UsoCategoria) => void; semRotulo?: boolean
}) {
  return (
    <span className={semRotulo ? 'block w-full' : 'w-48'}>
      <ListaBusca rotulo={rotulo} opcoes={USOS} valor={valor} obrigatorio semRotulo={semRotulo}
        onChange={(v) => { if (v && v !== valor) mudar(v as UsoCategoria) }} />
    </span>
  )
}

/** Colunas fixas da lista de categorias: nome | onde aparece | todas as vans | botões (celular: nome em cima, o resto embaixo). */
const LINHA_CAT = 'grid-cols-[minmax(0,1fr)_auto] md:grid-cols-[minmax(0,1fr)_11rem_8rem_12rem] items-center gap-x-3 gap-y-1'

function SecaoCategorias() {
  const { dados: cats, erro: erroCarga, recarregar } = useCarregar(dados.listarCategoriasGasto)
  const { erro, rodar } = useAcao(recarregar)
  const [novo, setNovo] = useState('')
  const [criando, setCriando] = useState(false)
  const [grupoNovo, setGrupoNovo] = useState<string | null>(null)
  const [usoNovo, setUsoNovo] = useState<UsoCategoria>('ambos')
  const [editando, setEditando] = useState<{ id: string; nome: string; grupo: string | null } | null>(null)
  const [gruposCriados, setGruposCriados] = useState<string[]>([])
  const lista: CategoriaGasto[] = cats ?? []
  // grupos na ordem em que aparecem (a lista vem pela ordem); sem grupo fica no fim
  const grupos = [...new Set(lista.map((c) => c.grupo ?? ''))].sort((x, y) => (x === '' ? 1 : y === '' ? -1 : 0))
  const opGrupo = [...new Set([...grupos.filter(Boolean), ...gruposCriados])].map((g) => ({ valor: g, rotulo: g }))

  async function criar(e: FormEvent) {
    e.preventDefault()
    if (!novo.trim()) return
    const proxima = Math.max(0, ...lista.map((c) => c.ordem)) + 1
    if (await rodar(() => dados.criarCategoriaGasto(novo.trim(), proxima, usoNovo, grupoNovo))) { setNovo(''); setCriando(false) }
  }
  async function salvarEdicao(e: FormEvent) {
    e.preventDefault()
    if (!editando?.nome.trim()) return
    const c = lista.find((x) => x.id === editando.id)
    const ok = await rodar(async () => {
      if (c && c.nome !== editando.nome.trim()) await dados.renomearCategoriaGasto(editando.id, editando.nome.trim())
      if (c && (c.grupo ?? null) !== editando.grupo) await dados.mudarGrupoCategoriaGasto(editando.id, editando.grupo)
    })
    if (ok) setEditando(null)
  }
  const escolherGrupo = (rotulo: string, valor: string | null, mudar: (g: string | null) => void) => (
    <span className="w-56">
      <ListaBusca rotulo={rotulo} opcoes={opGrupo} valor={valor} onChange={mudar}
        onCriar={(t) => { const g = t.trim().slice(0, 60); setGruposCriados((x) => [...x, g]); mudar(g) }} />
    </span>
  )

  return (
    <section className={rolagem} aria-labelledby="sec-categorias">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="sec-categorias" className="text-2xl font-bold">Categorias de gasto</h2>
        {!criando && <Botao variante="secundario" onClick={() => setCriando(true)}>+ Categoria</Botao>}
      </div>
      <p className="text-suave">Cada categoria fica num grupo (ex.: Vans › Manutenção). Escolha se aparece no caixa da van, em
        Despesas ou nos dois.</p>
      {criando && <form onSubmit={criar} aria-label="Nova categoria" className="flex flex-wrap items-end gap-2">
        {escolherGrupo('Grupo da nova categoria', grupoNovo, setGrupoNovo)}
        <input className="campo flex-1" value={novo} onChange={(e) => setNovo(e.target.value)}
          placeholder="Nova categoria (ex.: Pneus)" aria-label="Nome da nova categoria" />
        <EscolherUso valor={usoNovo} rotulo="Onde a nova categoria aparece" mudar={setUsoNovo} />
        <Botao variante="voltar" onClick={() => { setNovo(''); setCriando(false) }}>Cancelar</Botao>
        <Botao type="submit">Salvar</Botao>
      </form>}
      {(erro || erroCarga) && <p role="alert" className="text-erro">{erro ?? erroCarga}</p>}
      {grupos.length > 0 && (
        <div className={`${LINHA_CAT} hidden md:grid text-sm font-semibold text-suave border-b border-borda pb-1`} aria-hidden="true">
          <span>Categoria</span><span>Onde aparece</span><span>Cartão</span><span />
        </div>
      )}
      {grupos.map((g) => {
        const doGrupo = lista.filter((c) => (c.grupo ?? '') === g)
        return (
          <div key={g || 'sem-grupo'}>
            <h3 className="font-titulo font-bold text-lg uppercase mt-2">{g || 'Sem grupo'}</h3>
            <ul className="divide-y divide-borda">
              {doGrupo.map((c) => (
                <li key={c.id} className="py-1.5">
                  {editando?.id === c.id ? (
                    <form onSubmit={salvarEdicao} className="flex flex-wrap items-end gap-2" aria-label="Renomear categoria">
                      {escolherGrupo('Grupo', editando.grupo, (gr) => setEditando({ ...editando, grupo: gr }))}
                      <input className="campo flex-1" value={editando.nome} aria-label="Novo nome"
                        onChange={(e) => setEditando({ ...editando, nome: e.target.value })} />
                      <Botao type="submit">Salvar</Botao>
                      <Botao variante="voltar" onClick={() => setEditando(null)}>Cancelar</Botao>
                    </form>
                  ) : (
                    <div className={`${LINHA_CAT} grid`}>
                      <span className={`col-span-full md:col-span-1 ${c.ativa ? 'font-semibold' : 'text-suave'}`}>
                        {c.nome}{!c.ativa && ' · desativada'}
                      </span>
                      {c.codigo ? (
                        <span className="col-span-full md:col-span-3 text-sm text-suave">fixa · {rotuloUso(c.uso)}</span>
                      ) : (
                        <>
                          <EscolherUso semRotulo valor={c.uso} rotulo={`Onde ${c.rotulo} aparece`}
                            mudar={(u) => rodar(() => dados.mudarUsoCategoriaGasto(c.id, u))} />
                          <span>
                            {c.uso !== 'van' && (
                              <label className="flex items-center gap-1 text-sm whitespace-nowrap" title="Na fatura do cartão, a compra já vem dividida entre todas as vans">
                                <input type="checkbox" checked={!!c.dividir_todas} aria-label={`Dividir ${c.rotulo} entre todas as vans`}
                                  onChange={(e) => rodar(() => dados.dividirTodasCategoriaGasto(c.id, e.target.checked))} />
                                Todas as vans
                              </label>
                            )}
                          </span>
                          <span className="col-span-full md:col-span-1 flex gap-2 md:justify-end">
                            <Botao variante="discreto" className="min-w-24" aria-label={`Editar ${c.rotulo}`}
                              onClick={() => setEditando({ id: c.id, nome: c.nome, grupo: c.grupo })}>Editar</Botao>
                            <Botao variante="discreto" className="min-w-24" aria-label={`${c.ativa ? 'Desativar' : 'Reativar'} ${c.rotulo}`}
                              onClick={() => rodar(() => dados.ativarCategoriaGasto(c.id, !c.ativa))}>
                              {c.ativa ? 'Desativar' : 'Reativar'}
                            </Botao>
                          </span>
                        </>
                      )}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )
      })}
      {cats && cats.length === 0 && <p className="py-2 text-suave">Nenhuma categoria cadastrada.</p>}
    </section>
  )
}

// ---------------------------------------------------------------- alerta de espera
function SecaoAlerta() {
  const { dados: atual, erro: erroCarga, recarregar } = useCarregar(dados.lerMinutosAlerta)
  const { erro, setErro, rodar } = useAcao(recarregar)
  const [texto, setTexto] = useState<string | null>(null)
  const [salvo, setSalvo] = useState(false)
  const valor = texto ?? (atual !== undefined && atual !== null ? String(atual) : '')

  async function salvar(e: FormEvent) {
    e.preventDefault()
    setSalvo(false)
    const n = Number(valor)
    if (!Number.isInteger(n) || n < 1 || n > 120) {
      setErro('Use um número inteiro de 1 a 120 minutos.')
      return
    }
    if (await rodar(() => dados.salvarMinutosAlerta(n))) {
      setTexto(null)
      setSalvo(true)
    }
  }

  return (
    <section className={rolagem} aria-labelledby="sec-alerta">
      <h2 id="sec-alerta" className="text-2xl font-bold">Alerta de espera</h2>
      <p className="text-sm text-suave">
        A van tocou "Cliente demorando"? Você é avisado na hora. Passado este tempo, toca de novo.
      </p>
      <form onSubmit={salvar} className="flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1">
          <span className="font-semibold">Minutos de espera</span>
          <input className="campo w-28" inputMode="numeric" value={valor}
            onChange={(e) => { setTexto(e.target.value.replace(/\D/g, '')); setSalvo(false) }} />
        </label>
        <Botao type="submit">Salvar</Botao>
        {salvo && <span role="status" className="text-sm font-semibold">Salvo.</span>}
      </form>
      {(erro || erroCarga) && <p role="alert" className="text-erro">{erro ?? erroCarga}</p>}
    </section>
  )
}

// ---------------------------------------------------------------- dados da empresa (R80)
function SecaoEmpresa() {
  const { dados: atual, erro: erroCarga, recarregar } = useCarregar(dados.lerEmpresa)
  const { erro, rodar } = useAcao(recarregar)
  const [f, setF] = useState<dados.DadosEmpresa | null>(null)
  const [salvo, setSalvo] = useState(false)
  const [erroForm, setErroForm] = useState<string | null>(null)
  const v: dados.DadosEmpresa = f ?? atual ?? { chave_pix: null, whatsapp: null, email: null, site: null, texto_lembrete: null,
    razao_social: null, cnpj: null, endereco: null, cidade_recibo: null, recibo_numero_inicial: null, nome_responsavel: null }
  const muda = (k: keyof dados.DadosEmpresa) => (e: { target: { value: string } }) => {
    setF({ ...v, [k]: e.target.value })
    setSalvo(false)
  }

  async function salvar(e: FormEvent) {
    e.preventDefault()
    const n = v.recibo_numero_inicial
    if (n != null && !(Number.isInteger(n) && n >= 1 && n <= 999999)) { setErroForm('Número do primeiro recibo: um número inteiro'); return }
    const lim = v.limite_pets_van
    if (lim != null && !(Number.isInteger(lim) && lim >= 1 && lim <= 50)) { setErroForm('Limite de pets por van: um número inteiro de 1 a 50'); return }
    setErroForm(null)
    if (await rodar(() => dados.salvarEmpresa(v))) {
      setF(null)
      setSalvo(true)
    }
  }

  const campo = (k: keyof dados.DadosEmpresa, rotulo: string, extra: { inputMode?: 'tel' | 'email' | 'url' } = {}) => (
    <label className="flex flex-col gap-1">
      <span className="font-semibold">{rotulo}</span>
      <input className="campo" value={String(v[k] ?? '')} onChange={muda(k)} inputMode={extra.inputMode} />
    </label>
  )

  return (
    <section className={rolagem} aria-labelledby="sec-empresa">
      <h2 id="sec-empresa" className="text-2xl font-bold">Empresa</h2>
      <form onSubmit={salvar} className="flex flex-col gap-3">
        <label className="flex flex-col gap-1">
          <span className="font-semibold">Nome do responsável</span>
          <input className="campo" maxLength={40} value={v.nome_responsavel ?? ''} onChange={muda('nome_responsavel')} />
          <span className="text-sm text-suave">Aparece nos textos do app (ex.: "Avisar o Carlos") e na assinatura do lembrete. Vazio = "o administrador".</span>
        </label>
        <fieldset className="flex flex-col gap-1">
          <legend className="font-semibold">Dias de trabalho</legend>
          <div className="flex flex-wrap gap-x-4">
            {(['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'] as const).map((d, i) => {
              const dias = v.dias_trabalho ?? [1, 2, 3, 4, 5, 6]
              return (
                <label key={d} className="min-h-11 flex items-center gap-2">
                  <input type="checkbox" className="size-5" checked={dias.includes(i + 1)} onChange={(e) => {
                    setF({ ...v, dias_trabalho: e.target.checked ? [...dias, i + 1] : dias.filter((x) => x !== i + 1) })
                    setSalvo(false)
                  }} />
                  {d}
                </label>
              )
            })}
          </div>
          <span className="text-sm text-suave">Fora destes dias não aparece ponto pendente.</span>
        </fieldset>
        {(atual == null || 'limite_pets_van' in atual) && <label className="flex flex-col gap-1">
          <span className="font-semibold">Limite de pets por van por dia</span>
          <input className="campo w-28" inputMode="numeric" value={v.limite_pets_van ?? 10}
            onChange={(e) => { const d = e.target.value.replace(/\D/g, ''); setF({ ...v, limite_pets_van: d ? Number(d) : null }); setSalvo(false) }} />
          <span className="text-sm text-suave">Cada pet conta 1 (o banho); os outros serviços somam pelo tempo deles (Tempo do serviço, abaixo): banho + tosa = 2. As sugestões de encaixe não passam disso e a Agenda avisa quando passa.</span>
        </label>}
        <fieldset className="flex flex-col gap-1">
          <legend className="font-semibold">Módulos</legend>
          <span className="text-sm text-suave">Desligar só tira do menu; nada é apagado.</span>
          {MODULOS.map(([m, rotulo, detalhe]) => {
            const lig = v.modulos ?? MODULOS.map(([x]) => x)
            return (
              <label key={m} className="min-h-11 flex items-center gap-2">
                <input type="checkbox" className="size-5" checked={lig.includes(m)} onChange={(e) => {
                  setF({ ...v, modulos: e.target.checked ? [...lig, m] : lig.filter((x) => x !== m) })
                  setSalvo(false)
                }} />
                <span><span className="font-semibold">{rotulo}</span> <span className="text-sm text-suave">· {detalhe}</span></span>
              </label>
            )
          })}
        </fieldset>
        {campo('chave_pix', 'Chave Pix (vai na cobrança e na página da fatura)')}
        {campo('whatsapp', 'WhatsApp da empresa', { inputMode: 'tel' })}
        {campo('email', 'E-mail', { inputMode: 'email' })}
        <TestarEmail />
        {campo('site', 'Site', { inputMode: 'url' })}
        <label className="flex flex-col gap-1">
          <span className="font-semibold">Texto do lembrete de amanhã</span>
          <textarea className="campo min-h-32" value={v.texto_lembrete ?? ''} onChange={muda('texto_lembrete')}
            placeholder={textoPadrao()} />
          <span className="text-sm text-suave">
            Vazio usa o texto padrão. Partes trocadas sozinhas: {'{nome}'}, {'{dia}'}, {'{data}'}, {'{serviço}'}, {'{do/da}'},
            {' '}{'{pet(s)}'}, {'{período}'} (manhã ou tarde), {'{início}'} e {'{fim}'}.
          </span>
        </label>
        <fieldset className="flex flex-col gap-3">
          <legend className="font-semibold">Recibo de distribuição de lucros</legend>
          {campo('razao_social', 'Razão social')}
          {campo('cnpj', 'CNPJ')}
          <label className="flex flex-col gap-1">
            <span className="font-semibold">Endereço (uma ou duas linhas)</span>
            <textarea className="campo min-h-20" maxLength={300} value={v.endereco ?? ''} onChange={muda('endereco')} />
          </label>
          {campo('cidade_recibo', 'Cidade que vai antes da data do recibo')}
          <label className="flex flex-col gap-1">
            <span className="font-semibold">Número do primeiro recibo do sistema</span>
            <input className="campo" inputMode="numeric" value={v.recibo_numero_inicial ?? ''}
              onChange={(e) => { const t = e.target.value.replace(/\D/g, ''); setF({ ...v, recibo_numero_inicial: t ? Number(t) : null }); setSalvo(false) }} />
            <span className="text-sm text-suave">Continua a numeração dos recibos de papel. Depois do primeiro recibo, o sistema segue sozinho.</span>
          </label>
        </fieldset>
        {erroForm && <p role="alert" className="text-erro">{erroForm}</p>}
        <div className="flex items-center gap-2">
          <Botao type="submit">Salvar dados da empresa</Botao>
          {salvo && <span role="status" className="text-sm font-semibold">Salvo.</span>}
        </div>
      </form>
      {(erro || erroCarga) && <p role="alert" className="text-erro">{erro ?? erroCarga}</p>}
    </section>
  )
}

const SOCIO_VAZIO: dados.SocioForm = { nome: '', cpf: null, pro_labore: null, retirada_padrao: null, ativo: true }

/** Sócios (U33): pró-labore e retirada padrão de cada um; só o administrador. A retirada do mês fica em Financeiro › Sócios. */
function SecaoSocios() {
  const { dados: lista, erro: erroCarga, recarregar } = useCarregar(dados.listarSocios)
  const { erro, setErro, rodar } = useAcao(recarregar)
  const [edit, setEdit] = useState<{ id?: string; f: dados.SocioForm; cpf: string } | null>(null)

  const abrir = (s?: dados.Socio) => {
    if (!s) return setEdit({ f: { ...SOCIO_VAZIO }, cpf: '' })
    const { id, ...f } = s
    setEdit({ id, f, cpf: formatarCpf(s.cpf) })
  }
  const muda = (k: 'pro_labore' | 'retirada_padrao') => (n: number | null) =>
    setEdit((e) => (e ? { ...e, f: { ...e.f, [k]: n } } : e))

  async function salvar(ev: FormEvent) {
    ev.preventDefault()
    if (!edit) return
    if (!edit.f.nome.trim()) return setErro('Diga o nome do sócio')
    let cpf: string | null
    try {
      cpf = cpfParaGravar(edit.cpf)
    } catch (e) {
      return setErro((e as Error).message)
    }
    if (await rodar(() => dados.salvarSocio({ ...edit.f, nome: edit.f.nome.trim(), cpf }, edit.id))) setEdit(null)
  }

  return (
    <section className={rolagem} aria-labelledby="sec-socios">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="sec-socios" className="text-2xl font-bold">Sócios</h2>
        {!edit && <Botao variante="secundario" onClick={() => abrir()}>+ Sócio</Botao>}
      </div>
      <ul className="flex flex-col divide-y divide-borda">
        {(lista ?? []).map((s) => (
          <li key={s.id} className="py-2 flex items-center justify-between gap-2">
            <span>
              <span className="font-semibold">{s.nome}</span>
              {!s.ativo && <span className="text-suave"> · inativo</span>}
              <span className="block text-sm text-suave">
                {s.cpf ? `CPF ${formatarCpf(s.cpf)} · ` : 'sem CPF · '}
                pró-labore {s.pro_labore == null ? '—' : formatarReais(s.pro_labore)} · retirada padrão{' '}
                {s.retirada_padrao == null ? '—' : formatarReais(s.retirada_padrao)}
              </span>
            </span>
            <Botao variante="discreto" className="min-w-24" onClick={() => abrir(s)}>Editar</Botao>
          </li>
        ))}
        {lista?.length === 0 && <li className="py-2 text-suave">Nenhum sócio cadastrado.</li>}
      </ul>
      {edit && (
        <form onSubmit={salvar} aria-label="Sócio" className="flex flex-col gap-3 rounded-xl bg-fundo p-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1">
              <span className="font-semibold">Nome</span>
              <input className="campo" value={edit.f.nome} maxLength={120}
                onChange={(e) => setEdit({ ...edit, f: { ...edit.f, nome: e.target.value } })} />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold">CPF</span>
              <input className="campo" value={edit.cpf} inputMode="numeric" placeholder="000.000.000-00"
                onChange={(e) => setEdit({ ...edit, cpf: e.target.value })} />
            </label>
            <CampoDinheiro rotulo="Pró-labore" valor={edit.f.pro_labore} onChange={muda('pro_labore')} />
            <CampoDinheiro rotulo="Retirada padrão por mês" valor={edit.f.retirada_padrao} onChange={muda('retirada_padrao')} />
          </div>
          <label className="flex items-center gap-2 min-h-11">
            <input type="checkbox" className="w-5 h-5" checked={edit.f.ativo}
              onChange={(e) => setEdit({ ...edit, f: { ...edit.f, ativo: e.target.checked } })} />
            <span>Ativo</span>
          </label>
          <p className="text-sm text-suave">
            A Previsão sugere a retirada de cada sócio no fim do mês. Até o pró-labore é pró-labore; o resto é lucro.
            O CPF reconhece o sócio no extrato.
          </p>
          <div className="flex gap-2">
            <Botao type="submit">Salvar sócio</Botao>
            <Botao variante="voltar" onClick={() => { setEdit(null); setErro(null) }}>Cancelar</Botao>
          </div>
        </form>
      )}
      {(erro || erroCarga) && <p role="alert" className="text-erro">{erro ?? erroCarga}</p>}
    </section>
  )
}

/** Tata 20/12: no notebook a tela fica mais larga, para os nomes (fornecedores) não espremerem. */
function Tela({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <main className="p-4 sm:p-6 flex flex-col gap-4 max-w-3xl lg:max-w-5xl w-full mx-auto">
      <h1 className="font-titulo font-bold text-3xl uppercase">{titulo}</h1>
      {children}
    </main>
  )
}

/** Aba guardada no endereço (?aba=); a primeira é a padrão. */
function useAba<T extends string>(abas: readonly (readonly [T, string])[]): [T, (a: T) => void] {
  const [params, setParams] = useSearchParams()
  return [abas.find(([a]) => a === params.get('aba'))?.[0] ?? abas[0][0], (aba) => setParams({ aba })]
}

const ABAS_EMPRESA = [['dados', 'Dados'], ['socios', 'Sócios'], ['fornecedores', 'Fornecedores']] as const

/**
 * Configurações › Empresa (U88, Tata 22/12): a antiga tela "Cadastros" virou três: Empresa, Cadastros (vans e região) e Categorias
 * de gasto. /admin/cadastros vem para cá.
 */
export function Empresa() {
  const [aba, ir] = useAba(ABAS_EMPRESA)
  const [params] = useSearchParams()
  if (params.get('aba') === 'contas-fixas') return <Navigate to="/admin/despesas?aba=contas-fixas" replace />   // mudou em 31/12
  return (
    <Tela titulo="Empresa">
      <Abas rotulo="Abas de Empresa" abas={ABAS_EMPRESA} atual={aba} onTrocar={ir} />
      {aba === 'dados' && <><SecaoEmpresa /><TempoServicos /><AtalhoFaseTestes /></>}
      {aba === 'socios' && <SecaoSocios />}
      {aba === 'fornecedores' && <SecaoFornecedores />}
    </Tela>
  )
}

const ABAS_VANS = [['vans', 'Vans'], ['condominios', 'Condomínios'], ['bairros', 'Bairros'], ['feriados', 'Feriados']] as const

/** Configurações › Cadastros (U88; Tata 23/12: antes "Vans e região"): o que é das vans e onde e quando elas atendem. /admin/condominios vem para cá. */
export function VansRegiao() {
  const [aba, ir] = useAba(ABAS_VANS)
  return (
    <Tela titulo="Cadastros">
      <Abas rotulo="Abas de Cadastros" abas={ABAS_VANS} atual={aba} onTrocar={ir} />
      <AvisosDoAssunto assunto="vans" />
      {aba === 'vans' && <><SecaoVans /><SecaoRotina /><ItensReposicao className={rolagem} /><SecaoAlerta /><TemposReais className={rolagem} /></>}
      {aba === 'condominios' && <SecaoCondominios />}
      {aba === 'bairros' && <SecaoBairros />}
      {aba === 'feriados' && <SecaoFeriados />}
    </Tela>
  )
}

/** Configurações › Categorias de gasto (U88). */
export function CategoriasGasto() {
  return <Tela titulo="Categorias de gasto"><SecaoCategorias /></Tela>
}
