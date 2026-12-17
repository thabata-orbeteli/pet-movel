import { useState } from 'react'
import { Link } from 'react-router'
import Botao from '../componentes/Botao'
import { useCarregar } from '../componentes/Carregavel'
import ListaBusca from '../componentes/ListaBusca'
import * as dados from '../dados/faseTestes'
import type { ItemPrevia } from '../dados/faseTestes'
import { avisoFotos, contarFotos, textoFotos } from '../lib/fotosFaseTestes'

const caixa = 'bg-white rounded-2xl border border-borda p-4 flex flex-col gap-3'

/** Texto da prévia: "1 Cliente, 2 Atendimento, …" (o registro escolhido primeiro). */
export function textoPrevia(itens: ItemPrevia[]): string {
  return itens.map((i) => `${i.quantidade} × ${i.rotulo}`).join(', ')
}

/** Confirmação digitando uma palavra (APAGAR / ENCERRAR). */
function Confirmar({ palavra, aviso, botao, onConfirmar }: {
  palavra: string; aviso: string; botao: string; onConfirmar: (texto: string) => Promise<void>
}) {
  const [aberto, setAberto] = useState(false)
  const [texto, setTexto] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [rodando, setRodando] = useState(false)
  if (!aberto) return <Botao variante="secundario" onClick={() => setAberto(true)}>{botao}</Botao>
  async function confirmar() {
    setErro(null)
    setRodando(true)
    try {
      await onConfirmar(texto)
      setAberto(false)
      setTexto('')
    } catch (e) {
      setErro((e as Error).message)
    } finally {
      setRodando(false)
    }
  }
  return (
    <div className="bg-fundo rounded-xl p-3 flex flex-col gap-2">
      <p>{aviso}</p>
      <label className="flex flex-col gap-1 font-semibold">
        Digite {palavra} para confirmar
        <input className="campo" value={texto} onChange={(e) => setTexto(e.target.value)} autoComplete="off" />
      </label>
      {erro && <p role="alert" className="text-erro">{erro}</p>}
      <div className="flex flex-wrap gap-2">
        <Botao disabled={rodando || texto.trim().toUpperCase() !== palavra} onClick={confirmar}>{botao}</Botao>
        <Botao variante="secundario" onClick={() => { setAberto(false); setTexto(''); setErro(null) }}>Cancelar</Botao>
      </div>
    </div>
  )
}

function ExcluirUm({ aoExcluir }: { aoExcluir: () => void }) {
  const { dados: tipos, erro: erroTipos } = useCarregar(dados.listarTipos)
  const [tabela, setTabela] = useState<string | null>(null)
  const [versao, setVersao] = useState(0)
  const { dados: registros, erro: erroRegs } = useCarregar(
    () => (tabela ? dados.listarRegistros(tabela) : Promise.resolve([])), `${tabela}-${versao}`)
  // cliente: mostra o endereço embaixo do nome e deixa buscar por ele (ex.: "441")
  const { dados: enderecos } = useCarregar(
    () => (tabela === 'cliente' ? dados.enderecosClientes() : Promise.resolve({} as Record<string, string>)), `${tabela}-${versao}`)
  const [id, setId] = useState<string | null>(null)
  const [previa, setPrevia] = useState<ItemPrevia[] | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [feito, setFeito] = useState<string | null>(null)
  const [avisoFoto, setAvisoFoto] = useState<string | null>(null)
  const [rodando, setRodando] = useState(false)

  const rotuloTipo = tipos?.find((t) => t.tabela === tabela)?.rotulo ?? ''
  const descricao = registros?.find((r) => r.id === id)?.descricao ?? ''
  const enderecoEscolhido = id ? enderecos?.[id] : undefined

  function limpar() { setPrevia(null); setErro(null) }

  async function verPrevia() {
    if (!tabela || !id) return
    setErro(null); setFeito(null); setAvisoFoto(null); setRodando(true)
    try { setPrevia(await dados.previaExclusao(tabela, id)) } catch (e) { setErro((e as Error).message) } finally { setRodando(false) }
  }
  async function excluir() {
    if (!tabela || !id) return
    setErro(null); setRodando(true)
    try {
      const r = await dados.excluirRegistro(tabela, id)
      const f = contarFotos(r) > 0 ? await dados.removerFotos(r) : { removidas: 0, falharam: 0 }
      setFeito(`Excluído: ${[textoPrevia(r), textoFotos(f.removidas)].filter(Boolean).join(' ')}.`)
      setAvisoFoto(avisoFotos(f.falharam) || null)
      setPrevia(null); setId(null); setVersao((v) => v + 1)
      aoExcluir()
    } catch (e) {
      setErro((e as Error).message)
    } finally {
      setRodando(false)
    }
  }

  return (
    <section className={caixa} aria-labelledby="sec-excluir">
      <h2 id="sec-excluir" className="text-2xl font-bold">Excluir um registro</h2>
      <ListaBusca rotulo="Tipo" obrigatorio valor={tabela}
        opcoes={(tipos ?? []).map((t) => ({ valor: t.tabela, rotulo: t.rotulo, detalhe: t.lancamento ? 'lançamento' : 'cadastro' }))}
        onChange={(v) => { setTabela(v); setId(null); limpar(); setFeito(null) }} />
      {tabela && (
        <ListaBusca rotulo={rotuloTipo || 'Registro'} obrigatorio valor={id}
          placeholder={registros && registros.length === 0 ? 'Nenhum registro'
            : tabela === 'cliente' ? 'Digite o nome ou o endereço' : 'Digite para buscar'}
          opcoes={(registros ?? []).map((r) => ({ valor: r.id, rotulo: r.descricao, detalhe: enderecos?.[r.id] || undefined }))}
          onChange={(v) => { setId(v); limpar() }} />
      )}
      {(erroTipos || erroRegs) && <p role="alert" className="text-erro">{erroTipos ?? erroRegs}</p>}
      {id && !previa && <Botao disabled={rodando} onClick={verPrevia}>Excluir</Botao>}
      {previa && (
        <div className="bg-fundo rounded-xl p-3 flex flex-col gap-2" role="group" aria-label="Confirmar exclusão">
          <p className="font-semibold">Excluir “{descricao}”{enderecoEscolhido ? ` (${enderecoEscolhido})` : ''}?</p>
          <p>Vai junto, sem volta:</p>
          <ul className="list-disc pl-6">
            {previa.map((p) => <li key={p.tabela}>{p.quantidade} × {p.rotulo}</li>)}
          </ul>
          {contarFotos(previa) > 0 && <p>{textoFotos(contarFotos(previa))}</p>}
          <div className="flex flex-wrap gap-2">
            <Botao disabled={rodando} onClick={excluir}>Sim, excluir</Botao>
            <Botao variante="secundario" onClick={() => setPrevia(null)}>Cancelar</Botao>
          </div>
        </div>
      )}
      {erro && <p role="alert" className="text-erro">{erro}</p>}
      {feito && <p role="status" className="font-semibold">{feito}</p>}
      {avisoFoto && <p role="alert" className="text-erro">{avisoFoto}</p>}
    </section>
  )
}

/** Apagar todos os lançamentos, menos os tipos marcados para manter (Thábata 09/12). */
function ApagarLancamentos({ aoApagar }: { aoApagar: (aviso: string, avisoFoto: string | null) => void }) {
  const { dados: tipos } = useCarregar(dados.listarTipos)
  const [manter, setManter] = useState<string[]>([])
  const lancamentos = (tipos ?? []).filter((t) => t.lancamento)
  const rotulosMantidos = lancamentos.filter((t) => manter.includes(t.tabela)).map((t) => t.rotulo)
  function alternar(tabela: string) {
    setManter((m) => (m.includes(tabela) ? m.filter((x) => x !== tabela) : [...m, tabela]))
  }
  return (
    <section className={caixa} aria-labelledby="sec-lancamentos">
      <h2 id="sec-lancamentos" className="text-2xl font-bold">Apagar todos os lançamentos</h2>
      <p>Atendimentos, escala, caixas, ponto, faturas, pagamentos, despesas e contas a pagar, vales, multas, avisos e
        fechamentos, com as fotos (cupons e autos de multa). Os cadastros (clientes, pets, prestadores, vans, serviços,
        preços, fornecedores, contas fixas) ficam.</p>
      {lancamentos.length > 0 && (
        <fieldset className="flex flex-col gap-1">
          <legend className="font-semibold">Manter (não apagar)</legend>
          <p className="text-sm">Para manter só alguns de um tipo, marque o tipo aqui e exclua os outros um por um em
            “Excluir um registro”.</p>
          <div className="grid sm:grid-cols-2 gap-x-4">
            {lancamentos.map((t) => (
              <label key={t.tabela} className="min-h-11 flex items-center gap-2">
                <input type="checkbox" className="w-5 h-5" checked={manter.includes(t.tabela)} onChange={() => alternar(t.tabela)} />
                {t.rotulo}
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <Confirmar palavra="APAGAR" botao="Apagar todos os lançamentos"
        aviso={rotulosMantidos.length
          ? `Os lançamentos da empresa serão apagados, sem volta, menos: ${rotulosMantidos.join(', ')}.`
          : 'Todos os lançamentos da empresa serão apagados, sem volta.'}
        onConfirmar={async (t) => {
          const r = await dados.apagarLancamentos(t, manter)
          const n = r.reduce((s, i) => s + i.quantidade, 0)
          const f = contarFotos(r) > 0 ? await dados.removerFotos(r) : { removidas: 0, falharam: 0 }
          aoApagar(`${[`${n} lançamento(s) apagado(s)`, textoFotos(f.removidas)].filter(Boolean).join(' ')}.`,
            avisoFotos(f.falharam) || null)
        }} />
    </section>
  )
}

export default function FaseTestes() {
  const { dados: modoTeste, erro, recarregar } = useCarregar(dados.lerModoTeste)
  const [aviso, setAviso] = useState<string | null>(null)
  const [avisoFoto, setAvisoFoto] = useState<string | null>(null)

  if (erro) return <main className="p-4 sm:p-6"><p role="alert" className="text-erro">{erro}</p></main>
  if (modoTeste === null) return <main className="p-4 sm:p-6"><p>Carregando…</p></main>
  if (!modoTeste) {
    return (
      <main className="p-4 sm:p-6 flex flex-col gap-4 max-w-3xl w-full mx-auto">
        <h1 className="text-3xl font-bold">Fase de testes</h1>
        <p>A fase de testes foi encerrada. Nada mais se exclui.</p>
        <Link to="/admin/cadastros" className="min-h-11 inline-flex items-center underline">Voltar para Cadastros</Link>
      </main>
    )
  }

  return (
    <main className="p-4 sm:p-6 flex flex-col gap-4 max-w-3xl w-full mx-auto">
      <h1 className="text-3xl font-bold">Fase de testes</h1>
      <p className="bg-aviso rounded-xl p-3">
        Enquanto o sistema está em testes, dá para excluir qualquer cadastro ou lançamento, junto com tudo que depende
        dele, inclusive as fotos (cupons do caixa, autos de multa). A exclusão não tem volta (fica só no histórico de alterações).
      </p>
      {aviso && <p role="status" className="font-semibold">{aviso}</p>}
      {avisoFoto && <p role="alert" className="text-erro">{avisoFoto}</p>}
      <ExcluirUm aoExcluir={() => { setAviso(null); setAvisoFoto(null) }} />

      <ApagarLancamentos aoApagar={(a, f) => { setAviso(a); setAvisoFoto(f) }} />

      <section className={caixa} aria-labelledby="sec-encerrar">
        <h2 id="sec-encerrar" className="text-2xl font-bold">Encerrar a fase de testes</h2>
        <p>Depois de encerrar, nada mais se exclui e esta tela some. Não dá para voltar.</p>
        <Confirmar palavra="ENCERRAR" botao="Encerrar a fase de testes"
          aviso="O sistema passa a valer de verdade: exclusões ficam proibidas para sempre."
          onConfirmar={async (t) => {
            await dados.encerrarFaseTestes(t)
            recarregar()
          }} />
      </section>
    </main>
  )
}

/** Atalho em Cadastros: só aparece com a fase de testes ligada. */
export function AtalhoFaseTestes() {
  const { dados: modoTeste } = useCarregar(dados.lerModoTeste)
  if (!modoTeste) return null
  return (
    <section className={caixa} aria-labelledby="sec-fase-testes">
      <h2 id="sec-fase-testes" className="text-2xl font-bold">Fase de testes</h2>
      <p>Excluir cadastros e lançamentos de teste, apagar todos os lançamentos ou encerrar a fase de testes.</p>
      <Link to="/admin/fase-de-testes" className="botao-secundario self-start no-underline">Abrir fase de testes</Link>
    </section>
  )
}
