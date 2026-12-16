import { useCallback, useEffect, useState } from 'react'
import LinkCadastro from '../componentes/LinkCadastro'
import { Link, useParams, useSearchParams } from 'react-router'
import AjustesFatura from '../componentes/AjustesFatura'
import Botao from '../componentes/Botao'
import CampoDinheiro from '../componentes/CampoDinheiro'
import { carregarFatura, confirmarPagamento, darBaixa, estornarPagamento, type DadosFatura } from '../dados/fatura'
import { aConferir, linkDaFatura, type PagamentoFatura } from '../lib/fatura'
import { ROTULO_SITUACAO, rotuloMes } from '../lib/fechamento'
import { formatarReais } from '../lib/formatos'
import { hojeSP } from '../lib/van'
import { doResponsavel } from '../lib/empresa'

const DIAS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado']
const rotuloDia = (d: string) => {
  const nome = DIAS[new Date(`${d}T12:00:00Z`).getUTCDay()]
  return `${nome[0].toUpperCase()}${nome.slice(1)}, ${Number(d.slice(8, 10))}/${Number(d.slice(5, 7))}`
}
const dataCurta = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`

function Pagamento({ p, aoMudar, setErro }: { p: PagamentoFatura; aoMudar: () => Promise<void>; setErro: (e: string | null) => void }) {
  const [estornando, setEstornando] = useState(false)
  const [motivo, setMotivo] = useState('')
  const [ocupado, setOcupado] = useState(false)
  async function agir(f: () => Promise<void>) {
    setOcupado(true)
    try { await f(); setErro(null); await aoMudar() } catch (e) { setErro((e as Error).message) } finally { setOcupado(false) }
  }
  const estado = p.estornado_em ? `estornado: ${p.estorno_motivo ?? ''}` : p.conferido_em ? 'conferido' : 'a conferir'
  return (
    <li aria-label={`Pagamento de ${formatarReais(p.valor)} em ${dataCurta(p.data)}`}
      className={`rounded-xl border border-borda p-3 flex flex-col gap-2 ${p.estornado_em ? 'opacity-60' : ''}`}>
      <div className="flex flex-wrap justify-between gap-2">
        <span className={p.estornado_em ? 'line-through' : 'font-semibold'}>
          {formatarReais(p.valor)} · {dataCurta(p.data)} · {p.origem === 'van' ? 'recebido na van' : `baixa ${doResponsavel()}${p.forma ? ` · ${p.forma === 'pix' ? 'Pix' : 'dinheiro'}` : ''}`}
        </span>
        <span className="text-sm">{estado}</span>
      </div>
      {p.obs && <p className="text-sm text-suave">{p.obs}</p>}
      {!p.estornado_em && !estornando && (
        <div className="flex flex-wrap gap-2">
          {aConferir(p) && <Botao disabled={ocupado} onClick={() => void agir(() => confirmarPagamento(p.id))}>Confirmar</Botao>}
          <Botao variante="secundario" onClick={() => setEstornando(true)}>Estornar</Botao>
        </div>
      )}
      {estornando && (
        <div className="flex flex-col gap-2">
          <label className="flex flex-col gap-1">
            <span className="font-semibold">Motivo do estorno (opcional)</span>
            <input className="campo" value={motivo} maxLength={300} onChange={(e) => setMotivo(e.target.value)} />
          </label>
          <div className="flex gap-2">
            <Botao disabled={ocupado} onClick={() => void agir(() => estornarPagamento(p.id, motivo.trim() || 'Estornado pelo administrador'))}>Estornar este pagamento</Botao>
            <Botao variante="secundario" onClick={() => { setEstornando(false); setMotivo('') }}>Voltar</Botao>
          </div>
        </div>
      )}
    </li>
  )
}

export default function FaturaCliente() {
  const { id = '' } = useParams()
  const [dados, setDados] = useState<DadosFatura | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [baixa, setBaixa] = useState(false)
  const [valor, setValor] = useState<number | null>(null)
  const [data, setData] = useState(() => hojeSP())
  const [obs, setObs] = useState('')
  // Thábata 16/12: como o cliente pagou (Pix vai para a conciliação com o extrato; dinheiro não)
  const [forma, setForma] = useState<'pix' | 'dinheiro' | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [copiado, setCopiado] = useState(false)

  const carregar = useCallback(async () => {
    try {
      setDados(await carregarFatura(id))
    } catch (e) {
      setErro((e as Error).message)
    }
  }, [id])
  useEffect(() => { void carregar() }, [carregar])
  // vindo do "Dar baixa" da ficha do cliente: já abre a baixa com o valor em aberto (Thábata 16/12)
  const [params] = useSearchParams()
  const pedeBaixa = params.get('baixa') === '1'
  useEffect(() => {
    if (pedeBaixa && dados && dados.maisRecente && dados.emAberto > 0) { setBaixa(true); setValor(dados.emAberto) }
  }, [pedeBaixa, dados])

  if (!dados) return <main className="p-4">{erro ? <p role="alert" className="text-erro font-bold">{erro}</p> : 'Carregando…'}</main>
  const f = dados.fatura
  const saldo = dados.emAberto
  const link = linkDaFatura(f.token, window.location.origin)
  const mesNome = rotuloMes(f.mes)

  async function salvarBaixa() {
    if (valor === null || valor <= 0) { setErro('Diga o valor recebido.'); return }
    if (!forma) { setErro('Diga como o cliente pagou: Pix ou Dinheiro.'); return }
    setOcupado(true)
    try {
      await darBaixa(f.id, valor, data, obs.trim() || null, forma)
      setErro(null); setBaixa(false); setValor(null); setObs(''); setForma(null)
      await carregar()
    } catch (e) {
      setErro((e as Error).message)
    } finally {
      setOcupado(false)
    }
  }
  async function copiar() {
    try { await navigator.clipboard.writeText(link); setCopiado(true) } catch { setErro('Não deu para copiar. Selecione o link e copie.') }
  }

  return (
    <main className="p-4 flex flex-col gap-4 max-w-3xl w-full mx-auto">
      <Link to={`/admin/fechamento?mes=${f.mes.slice(0, 7)}`} className="underline min-h-11 inline-flex items-center">← Fechamento de {mesNome}</Link>
      <div>
        <p className="text-sm text-suave">Fatura de {mesNome}</p>
        <h1 className="font-titulo font-bold text-3xl uppercase"><LinkCadastro clienteId={f.cliente_id}>{f.cliente?.nome}</LinkCadastro></h1>
        <p className="flex flex-wrap gap-2 mt-1">
          <span className="px-2 py-1 rounded-full text-sm font-semibold bg-white border border-borda">
            {f.bloqueada ? 'bloqueada' : ROTULO_SITUACAO[f.situacao]}
          </span>
          {f.reenviar && (
            <span role="status" className="px-2 py-1 rounded-full text-sm font-semibold bg-aviso">
              alterada depois de enviada: reenviar
            </span>
          )}
        </p>
      </div>
      {erro && <p role="alert" className="text-erro font-bold">{erro}</p>}
      {f.bloqueada && <p className="rounded-lg bg-aviso p-3">Há atendimento deste mês agendado ou em andamento: confira antes de cobrar.</p>}

      <section aria-label="Atendimentos" className="rounded-xl border border-borda bg-white p-3 flex flex-col gap-3">
        <h2 className="font-bold text-lg">Atendimentos</h2>
        {dados.dias.length === 0 && <p className="text-suave">Nenhum atendimento finalizado neste mês.</p>}
        {dados.dias.map((d) => (
          <div key={d.atendimentoId}>
            <p className="font-semibold">{rotuloDia(d.data)}</p>
            <ul>
              {d.linhas.map((l) => (
                <li key={l.itemId} className="flex justify-between gap-2">
                  <span>{l.petId ? <LinkCadastro clienteId={f.cliente_id} petId={l.petId} className="underline decoration-borda underline-offset-2 hover:decoration-escuro">{l.pet}</LinkCadastro> : l.pet} · {l.servico.toLowerCase()}{l.ajustado ? ' (ajustado)' : ''}</span>
                  <span className={l.valor === null ? 'text-erro' : ''}>{l.valor === null ? 'sem preço' : formatarReais(l.valor)}</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </section>

      <AjustesFatura clienteId={f.cliente_id} mes={f.mes} ajustes={dados.ajustes} fechado={dados.fechado} aoMudar={carregar} />

      <section aria-label="Conta" className="rounded-xl bg-escuro text-white p-3 flex flex-col gap-1">
        {f.saldo_anterior !== 0 && <p className="flex justify-between"><span>Saldo anterior</span><span>{formatarReais(f.saldo_anterior)}</span></p>}
        {f.ajustes !== 0 && <p className="flex justify-between"><span>Serviços do mês</span><span>{formatarReais(f.total - f.ajustes)}</span></p>}
        {f.ajustes !== 0 && <p className="flex justify-between"><span>Ajustes</span><span>{f.ajustes < 0 ? `− ${formatarReais(-f.ajustes)}` : formatarReais(f.ajustes)}</span></p>}
        <p className="flex justify-between"><span>Total do mês</span><span>{formatarReais(f.total)}</span></p>
        <p className="flex justify-between"><span>Pago</span><span>{formatarReais(f.saldo_anterior + f.total - saldo)}</span></p>
        <p className="flex justify-between font-bold text-amarelo text-xl"><span>Em aberto</span><span>{formatarReais(saldo)}</span></p>
      </section>

      <section aria-label="Pagamentos" className="flex flex-col gap-2">
        <h2 className="font-bold text-lg">Pagamentos</h2>
        <ul className="flex flex-col gap-2">
          {f.pagamento.map((p) => <Pagamento key={p.id} p={p} aoMudar={carregar} setErro={setErro} />)}
          {f.pagamento.length === 0 && <li className="text-suave">Nenhum pagamento.</li>}
        </ul>
        {!dados.maisRecente ? (
          <p className="text-sm">
            A baixa entra na fatura mais recente do cliente (ela já carrega o que falta desta).{' '}
            {dados.seguinte && (
              <Link className="underline font-semibold" to={`/admin/faturas/${dados.seguinte.id}`}>
                Dar baixa na fatura de {dados.seguinte.mes.slice(5, 7)}/{dados.seguinte.mes.slice(0, 4)}
              </Link>
            )}
          </p>
        ) : !baixa ? (
          saldo > 0 && <Botao className="self-start" onClick={() => { setBaixa(true); setValor(saldo) }}>Dar baixa</Botao>
        ) : (
          <div role="group" aria-label="Dar baixa" className="rounded-xl border-2 border-amarelo bg-white p-3 flex flex-col gap-2">
            <CampoDinheiro rotulo="Valor recebido" valor={valor} onChange={setValor} />
            <fieldset className="flex flex-col gap-1">
              <legend className="font-semibold">Como pagou?</legend>
              <div className="flex gap-2">
                {(['pix', 'dinheiro'] as const).map((x) => (
                  <Botao key={x} variante={forma === x ? 'principal' : 'secundario'} aria-pressed={forma === x} onClick={() => setForma(x)}>
                    {x === 'pix' ? 'Pix' : 'Dinheiro'}
                  </Botao>
                ))}
              </div>
            </fieldset>
            <label className="flex flex-col gap-1">
              <span className="font-semibold">Data do pagamento</span>
              <input type="date" className="campo" value={data} max={hojeSP()} onChange={(e) => setData(e.target.value)} />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold">Observação</span>
              <input className="campo" value={obs} maxLength={300} onChange={(e) => setObs(e.target.value)} />
            </label>
            <div className="flex gap-2">
              <Botao disabled={ocupado} onClick={() => void salvarBaixa()}>Guardar baixa</Botao>
              <Botao variante="secundario" onClick={() => setBaixa(false)}>Voltar</Botao>
            </div>
          </div>
        )}
      </section>

      <section aria-label="Link da fatura" className="rounded-xl border border-borda bg-white p-3 flex flex-col gap-2">
        <h2 className="font-bold text-lg">Página da fatura</h2>
        <p className="break-all text-sm">{link}</p>
        <div className="flex gap-2">
          <Botao variante="secundario" onClick={() => void copiar()}>{copiado ? 'Copiado' : 'Copiar link'}</Botao>
          <a className="botao-secundario" href={link} target="_blank" rel="noopener noreferrer">Abrir</a>
        </div>
      </section>
    </main>
  )
}
