import { useEffect, useState, type ReactNode } from 'react'
import { useParams } from 'react-router'
import { carregarFaturaPublica, type FaturaPublica as Dados } from '../dados/faturaPublica'
import { rotuloMes } from '../lib/fechamento'
import { NOME_PADRAO, doResponsavel } from '../lib/empresa'
import { formatarReais } from '../lib/formatos'
import { pixCopiaECola } from '../lib/pix'

const DIAS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado']
const rotuloDia = (d: string) => `${DIAS[new Date(`${d}T12:00:00Z`).getUTCDay()]}, ${Number(d.slice(8, 10))}/${Number(d.slice(5, 7))}`
const nomeMes = (mes: string) => rotuloMes(mes).split(' ')[0]

/** +5511965112022 → (11) 96511-2022 */
export function telefoneBonito(w: string): string {
  const n = w.replace(/\D/g, '').replace(/^55/, '')
  return n.length >= 10 ? `(${n.slice(0, 2)}) ${n.slice(2, -4)}-${n.slice(-4)}` : w
}

/** Página da fatura sem login (`/f/:token`): só o que o cliente precisa para conferir e pagar. */
export default function FaturaPublica() {
  const { token = '' } = useParams()
  const [dados, setDados] = useState<Dados | null | undefined>(undefined)
  const [erro, setErro] = useState<string | null>(null)
  const [copiado, setCopiado] = useState(false)

  // fora dos buscadores (o _headers também manda X-Robots-Tag)
  useEffect(() => {
    const m = document.createElement('meta')
    m.name = 'robots'
    m.content = 'noindex, nofollow'
    document.head.appendChild(m)
    return () => { m.remove() }
  }, [])

  useEffect(() => {
    let vivo = true
    carregarFaturaPublica(token).then((d) => { if (vivo) setDados(d) }, (e: Error) => { if (vivo) setErro(e.message) })
    return () => { vivo = false }
  }, [token])

  const casca = (filhos: ReactNode) => (
    <main className="min-h-screen bg-fundo p-4 flex flex-col items-center">
      <div className="w-full max-w-md flex flex-col gap-4">
        <header className="rounded-2xl bg-escuro text-white p-4">
          <p className="font-titulo font-bold text-2xl uppercase text-amarelo">{dados?.empresa.nome ?? NOME_PADRAO}</p>
          <p className="text-sm">Levando cuidado e carinho até você!</p>
        </header>
        {filhos}
      </div>
    </main>
  )

  if (erro) return casca(<p role="alert" className="font-bold">{erro}</p>)
  if (dados === undefined) return casca(<p>Carregando…</p>)
  if (dados === null) return casca(<section className="rounded-2xl bg-white p-4"><h1 className="font-titulo text-2xl font-bold">Fatura não encontrada</h1><p>Confira o link que você recebeu.</p></section>)

  const e = dados.empresa
  const mes = nomeMes(dados.mes)
  const paga = dados.em_aberto <= 0
  let pix: string | null = null
  if (!paga && !dados.em_conferencia && e.chave_pix && e.pix_nome && e.pix_cidade) {
    try {
      pix = pixCopiaECola({ chave: e.chave_pix, nome: e.pix_nome, cidade: e.pix_cidade, valor: dados.em_aberto,
        identificador: `Fatura${dados.mes.slice(0, 4)}${dados.mes.slice(5, 7)}` })
    } catch { pix = null }
  }
  const zap = e.whatsapp ? e.whatsapp.replace(/\D/g, '') : null
  const textoComprovante = encodeURIComponent(`Olá! Segue o comprovante da fatura de ${mes}.`)

  async function copiar() {
    if (!pix) return
    try { await navigator.clipboard.writeText(pix); setCopiado(true) } catch { setCopiado(false) }
  }

  return casca(
    <>
      <section aria-label="Resumo" className="rounded-2xl bg-white p-4">
        <h1 className="font-titulo font-bold text-xl uppercase">Resumo de {mes}{dados.nome ? ` · ${dados.nome}` : ''}</h1>
        <p className="font-titulo font-bold text-4xl">{paga ? 'Paga' : formatarReais(dados.em_aberto)}</p>
        <p className="text-sm text-suave">{paga ? 'Nada em aberto nesta fatura. Obrigado!' : 'Em aberto'}</p>
        {dados.a_conferir && <p className="text-sm mt-1">Há um pagamento em conferência (já descontado).</p>}
        {dados.substituida && (
          <p role="note" className="mt-2 rounded-lg bg-aviso p-2 text-sm font-semibold">
            Esta fatura já foi incluída na de {nomeMes(dados.substituida)}. Use o link da fatura de {nomeMes(dados.substituida)}.
          </p>
        )}
      </section>

      <section aria-label="Atendimentos" className="rounded-2xl bg-white p-4 flex flex-col gap-3">
        <h2 className="font-bold">Atendimentos</h2>
        {dados.atendimentos.length === 0 && <p className="text-suave">Nenhum atendimento neste mês.</p>}
        {dados.atendimentos.map((a) => (
          <div key={a.data}>
            <p className="font-semibold">{rotuloDia(a.data)}</p>
            <ul>
              {a.servicos.map((s, i) => (
                <li key={i} className="flex justify-between gap-2">
                  <span>{s.pet} · {s.servico.toLowerCase()}</span>
                  <span>{s.valor === null ? 'a confirmar' : formatarReais(Number(s.valor))}</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
        {(dados.ajustes ?? []).length > 0 && (
          <ul aria-label="Ajustes">
            {(dados.ajustes ?? []).map((a, i) => (
              <li key={i} className="flex justify-between gap-2">
                <span>{a.motivo}</span>
                <span>{Number(a.valor) < 0 ? `− ${formatarReais(-Number(a.valor))}` : formatarReais(Number(a.valor))}</span>
              </li>
            ))}
          </ul>
        )}
        <div className="border-t border-borda pt-2 flex flex-col gap-1">
          {Number(dados.saldo_anterior) !== 0 && (
            <p className="flex justify-between"><span>Saldo anterior</span><span>{formatarReais(Number(dados.saldo_anterior))}</span></p>
          )}
          <p className="flex justify-between"><span>Total do mês</span><span>{formatarReais(Number(dados.total))}</span></p>
          {Number(dados.pago) > 0 && <p className="flex justify-between"><span>Pago</span><span>− {formatarReais(Number(dados.pago))}</span></p>}
          <p className="flex justify-between font-bold"><span>Em aberto</span><span>{formatarReais(Math.max(Number(dados.em_aberto), 0))}</span></p>
        </div>
      </section>

      {dados.em_conferencia && !paga && (
        <p role="note" className="rounded-2xl bg-aviso p-4 font-semibold">
          O valor desta fatura ainda está em conferência. Aguarde a mensagem {doResponsavel()} antes de pagar.
        </p>
      )}

      {pix && (
        <section aria-label="Pagar com Pix" className="rounded-2xl bg-white p-4 flex flex-col gap-2">
          <h2 className="font-bold">Pagar com Pix</h2>
          {e.cnpj && <p className="text-sm">Chave CNPJ <span className="font-semibold">{e.cnpj}</span></p>}
          <button type="button" onClick={() => void copiar()} className="min-h-14 rounded-xl bg-amarelo font-bold text-lg">
            {copiado ? 'Copiado!' : 'Copiar Pix copia e cola'}
          </button>
          <p className="text-sm text-suave">O código já vem com o valor de {formatarReais(dados.em_aberto)}.</p>
        </section>
      )}

      {zap && !paga && (
        <section aria-label="Comprovante" className="rounded-2xl bg-white p-4 flex flex-col gap-2">
          <p>Pagou? Mande o comprovante para a gente no WhatsApp.</p>
          <a className="min-h-11 rounded-xl border-2 border-escuro font-bold inline-flex items-center justify-center"
            href={`https://wa.me/${zap}?text=${textoComprovante}`} target="_blank" rel="noopener noreferrer">Enviar comprovante</a>
        </section>
      )}

      <footer className="text-center text-sm text-suave pb-6">
        <p>{e.razao_social ?? e.nome}{e.cnpj ? ` · CNPJ ${e.cnpj}` : ''}</p>
        <p>{e.whatsapp ? `WhatsApp ${telefoneBonito(e.whatsapp)}` : ''}{e.whatsapp && e.email ? ' · ' : ''}{e.email ?? ''}</p>
        {e.site && <p>{e.site}</p>}
      </footer>
    </>,
  )
}
