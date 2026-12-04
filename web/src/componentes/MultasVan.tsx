import { useState, type FormEvent } from 'react'
import Botao from './Botao'
import CampoDinheiro from './CampoDinheiro'
import { useCarregar } from './Carregavel'
import * as dados from '../dados/cadastros'
import type { MultaForm } from '../dados/cadastros'
import { formatarReais } from '../lib/formatos'
import { formatarData } from '../lib/precos'
import { hojeSP } from '../lib/van'
import { reduzirFoto } from '../lib/caixa'

/** "2026-12-04T13:30" (hora de Brasília, do campo) → ISO com o fuso de Brasília. */
export function dataHoraParaBanco(local: string): string {
  return `${local}:00-03:00`
}

/** ISO do banco → "04/12/2026 10:30" em Brasília. */
export function formatarDataHora(iso: string): string {
  return new Date(iso).toLocaleString('pt-BR', {
    timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
  }).replace(',', '')
}

/** Situação da multa para a lista: paga, vence, vence hoje, vencida. */
export function situacaoMulta(m: { vencimento: string; pago_em: string | null }, hoje: string): string {
  if (m.pago_em) return `Paga em ${formatarData(m.pago_em)}`
  if (m.vencimento === hoje) return 'Vence hoje'
  if (m.vencimento < hoje) return `Vencida em ${formatarData(m.vencimento)}`
  return `Vence em ${formatarData(m.vencimento)}`
}

type Rascunho = { dataHora: string; local: string; descricao: string; valor: number | null; vencimento: string; observacao: string }
const VAZIO: Rascunho = { dataHora: '', local: '', descricao: '', valor: null, vencimento: '', observacao: '' }

/** Multas de uma van (Cadastros → Vans). Só o administrador chega aqui; a van não lê multas (RLS). */
export default function MultasVan({ vanId, vanNome }: { vanId: string; vanNome: string }) {
  const { dados: multas, erro: erroCarga, recarregar } = useCarregar(() => dados.listarMultas(vanId), vanId)
  const [erro, setErro] = useState<string | null>(null)
  const [novo, setNovo] = useState<Rascunho | null>(null)
  const [foto, setFoto] = useState<File | null>(null)
  const [gravando, setGravando] = useState(false)
  const hoje = hojeSP()

  async function rodar(fn: () => Promise<unknown>) {
    setErro(null)
    try {
      await fn()
      recarregar()
      return true
    } catch (e) {
      setErro((e as Error).message)
      return false
    }
  }

  async function salvar(e: FormEvent) {
    e.preventDefault()
    if (!novo) return
    if (!novo.dataHora) return setErro('Informe a data e a hora da infração.')
    if (!novo.valor || novo.valor <= 0) return setErro('Informe o valor da multa.')
    if (!novo.vencimento) return setErro('Informe o vencimento.')
    const f: MultaForm = {
      van_id: vanId, data_hora: dataHoraParaBanco(novo.dataHora), local: novo.local.trim() || null,
      descricao: novo.descricao.trim() || null, valor: novo.valor, vencimento: novo.vencimento,
      observacao: novo.observacao.trim() || null,
    }
    setGravando(true)
    const feito = await rodar(async () => {
      const blob = foto ? await reduzirFoto(foto) : null
      await dados.criarMulta(f, blob, blob ? await dados.lerEmpresaId() : null)
    })
    setGravando(false)
    if (feito) {
      setNovo(null)
      setFoto(null)
    }
  }

  async function verFoto(caminho: string) {
    try {
      window.open(await dados.linkFotoMulta(caminho), '_blank', 'noopener')
    } catch (e) {
      setErro((e as Error).message)
    }
  }

  const campo = (k: keyof Rascunho) => ({
    value: (novo?.[k] as string) ?? '',
    onChange: (e: { target: { value: string } }) => setNovo((n) => (n ? { ...n, [k]: e.target.value } : n)),
  })

  return (
    <div className="bg-fundo rounded-xl p-3 flex flex-col gap-2" aria-label={`Multas da ${vanNome}`} role="region">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xl font-bold">Multas da {vanNome}</h3>
        {!novo && <Botao variante="secundario" onClick={() => setNovo({ ...VAZIO })}>+ Multa</Botao>}
      </div>
      {novo && (
        <form onSubmit={salvar} aria-label="Multa" className="grid gap-3 sm:grid-cols-2 items-end">
          <label className="flex flex-col gap-1 font-semibold">
            Data e hora da infração
            <input type="datetime-local" className="campo" {...campo('dataHora')} required />
          </label>
          <label className="flex flex-col gap-1 font-semibold">
            Local
            <input className="campo" maxLength={200} {...campo('local')} />
          </label>
          <label className="flex flex-col gap-1 font-semibold">
            Descrição ou nº do auto
            <input className="campo" maxLength={300} {...campo('descricao')} />
          </label>
          <CampoDinheiro rotulo="Valor" valor={novo.valor} onChange={(v) => setNovo((n) => (n ? { ...n, valor: v } : n))} />
          <label className="flex flex-col gap-1 font-semibold">
            Vencimento
            <input type="date" className="campo" {...campo('vencimento')} required />
          </label>
          <label className="flex flex-col gap-1 font-semibold">
            Observação
            <input className="campo" maxLength={500} {...campo('observacao')} />
          </label>
          <label className="flex flex-col gap-1 font-semibold">
            Foto do auto (opcional)
            <input type="file" accept="image/*" capture="environment" className="min-h-11"
              onChange={(e) => setFoto(e.target.files?.[0] ?? null)} />
          </label>
          <div className="flex gap-2">
            <Botao type="submit" disabled={gravando}>{gravando ? 'Gravando…' : 'Salvar multa'}</Botao>
            <Botao variante="secundario" onClick={() => { setNovo(null); setFoto(null) }}>Cancelar</Botao>
          </div>
        </form>
      )}
      {(erro || erroCarga) && <p role="alert" className="text-erro">{erro ?? erroCarga}</p>}
      <ul className="divide-y divide-borda">
        {(multas ?? []).map((m) => (
          <li key={m.id} className="py-2 flex flex-wrap items-center justify-between gap-2">
            <span>
              <span className="font-semibold">{formatarDataHora(m.data_hora)} · {formatarReais(m.valor)}</span>
              <span className="block text-sm text-suave">
                {[m.local, m.descricao, m.observacao].filter(Boolean).join(' · ') || 'sem local'}
              </span>
              <span className={`block text-sm ${!m.pago_em && m.vencimento <= hoje ? 'text-erro font-semibold' : 'text-suave'}`}>
                {situacaoMulta(m, hoje)}
              </span>
            </span>
            <span className="flex gap-2">
              {m.foto && <Botao variante="secundario" onClick={() => void verFoto(m.foto!)}>Ver foto</Botao>}
              {m.pago_em
                ? <Botao variante="secundario" onClick={() => void rodar(() => dados.desmarcarMultaPaga(m.id))}>Desmarcar paga</Botao>
                : <Botao onClick={() => void rodar(() => dados.marcarMultaPaga(m.id, hoje))}>Marcar como paga</Botao>}
            </span>
          </li>
        ))}
        {multas && multas.length === 0 && <li className="py-2 text-suave">Nenhuma multa cadastrada.</li>}
      </ul>
    </div>
  )
}
