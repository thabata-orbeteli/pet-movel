import { useEffect, useMemo, useState } from 'react'
import { linkWhatsApp, primeiroNome } from '../lib/cobranca'
import {
  gerarPngExtrato, montarModeloExtrato, nomeArquivoExtrato, type ComissaoExtrato, type PontoExtrato,
} from '../lib/extratoImagem'
import type { LinhaSemana } from '../lib/semana'
import Botao from './Botao'

const ddmm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`

/**
 * Extrato da semana como imagem (R69), para quem recebe por hora: mostra a imagem, compartilha pelo celular
 * (o Carlos escolhe a conversa no WhatsApp) ou baixa no computador, e abre a conversa da pessoa com uma saudação.
 */
export default function ExtratoImagem({ linha, comissoes, ponto, de, ate, whatsapp }: {
  linha: LinhaSemana; comissoes: ComissaoExtrato[]; ponto: PontoExtrato[]; de: string; ate: string; whatsapp: string
}) {
  const modelo = useMemo(() => montarModeloExtrato(linha, comissoes, ponto, de, ate), [linha, comissoes, ponto, de, ate])
  const [png, setPng] = useState<{ blob: Blob; url: string } | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const arquivo = nomeArquivoExtrato(linha.nome, ate)

  useEffect(() => {
    let vivo = true
    let url: string | null = null
    setPng(null)
    setErro(null)
    gerarPngExtrato(modelo).then((blob) => {
      if (!vivo) return
      url = URL.createObjectURL(blob)
      setPng({ blob, url })
    }, (e: Error) => { if (vivo) setErro(e.message) })
    return () => { vivo = false; if (url) URL.revokeObjectURL(url) }
  }, [modelo])

  const file = png ? new File([png.blob], arquivo, { type: 'image/png' }) : null
  const podeCompartilhar = !!file && typeof navigator !== 'undefined' && !!navigator.canShare && navigator.canShare({ files: [file] })

  async function compartilhar() {
    if (!file) return
    try {
      await navigator.share({ files: [file], title: `Extrato de ${linha.nome}` })
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setErro('Não deu para compartilhar. Use "Baixar imagem".')
    }
  }

  const saudacao = `Olá, ${primeiroNome(linha.nome)}! Segue o extrato da semana de ${ddmm(de)} a ${ddmm(ate)}.`

  return (
    <div className="flex flex-col gap-3">
      {erro && <p role="alert" className="text-erro font-semibold">{erro}</p>}
      {!png && !erro && <p className="text-suave">Gerando a imagem…</p>}
      {png && (
        <img src={png.url} alt={`Extrato de ${linha.nome}`} className="w-full max-w-sm self-center rounded-xl border border-borda" />
      )}
      {png && (
        <div className="flex flex-col gap-2">
          {podeCompartilhar && <Botao onClick={() => void compartilhar()}>Compartilhar imagem</Botao>}
          <a className={`${podeCompartilhar ? 'botao-secundario' : 'botao-principal'} text-center inline-flex items-center justify-center no-underline`}
            href={png.url} download={arquivo}>
            Baixar imagem
          </a>
          <a className="botao-secundario text-center inline-flex items-center justify-center no-underline"
            href={linkWhatsApp(whatsapp, saudacao)} target="_blank" rel="noopener noreferrer">
            Abrir conversa no WhatsApp
          </a>
          <p className="text-sm text-suave">No computador: baixe a imagem, abra a conversa e anexe a imagem.</p>
        </div>
      )}
    </div>
  )
}
