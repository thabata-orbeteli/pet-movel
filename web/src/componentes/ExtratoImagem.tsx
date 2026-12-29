import { useEffect, useMemo, useState } from 'react'
import { linkWhatsApp, primeiroNome } from '../lib/cobranca'
import { inicioExtrato } from '../lib/extrato'
import {
  gerarPngExtrato, montarModeloExtrato, nomeArquivoExtrato, type ComissaoExtrato, type PontoExtrato,
} from '../lib/extratoImagem'
import type { LinhaSemana } from '../lib/semana'
import Botao from './Botao'

const ddmm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`

/** Celular ou tablet: lá o "Compartilhar" do aparelho entrega a imagem direto ao WhatsApp. */
const noCelular = () => typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches

/**
 * Extrato da semana como imagem (R69), com um botão só (Tata 24/12). O link do WhatsApp não aceita imagem; então, no
 * celular, a imagem vai pelo "Compartilhar" do aparelho e, no computador, ela é copiada e a conversa da pessoa abre
 * para colar (Ctrl+V). Navegador que não copia imagem: ela é baixada, para anexar.
 */
export default function ExtratoImagem({ linha, comissoes, ponto, de, ate, whatsapp }: {
  linha: LinhaSemana; comissoes: ComissaoExtrato[]; ponto: PontoExtrato[]; de: string; ate: string; whatsapp: string
}) {
  const modelo = useMemo(() => montarModeloExtrato(linha, comissoes, ponto, de, ate), [linha, comissoes, ponto, de, ate])
  const [png, setPng] = useState<{ blob: Blob; url: string } | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [feito, setFeito] = useState<'copiada' | 'baixada' | null>(null)
  const arquivo = nomeArquivoExtrato(linha.nome, ate)

  useEffect(() => {
    let vivo = true
    let url: string | null = null
    setPng(null)
    setErro(null)
    setFeito(null)
    gerarPngExtrato(modelo).then((blob) => {
      if (!vivo) return
      url = URL.createObjectURL(blob)
      setPng({ blob, url })
    }, (e: Error) => { if (vivo) setErro(e.message) })
    return () => { vivo = false; if (url) URL.revokeObjectURL(url) }
  }, [modelo])

  const file = png ? new File([png.blob], arquivo, { type: 'image/png' }) : null
  const compartilha = !!file && noCelular() && !!navigator.canShare?.({ files: [file] })

  async function compartilhar() {
    if (!file) return
    setErro(null)
    try {
      await navigator.share({ files: [file], title: `Extrato de ${linha.nome}` })
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setErro('Não deu para compartilhar. Segure o dedo na imagem para salvar e anexe na conversa.')
    }
  }

  function baixar() {
    if (!png) return
    const a = document.createElement('a')
    a.href = png.url
    a.download = arquivo
    a.click()
  }

  async function copiarEAbrir() {
    if (!png) return
    setErro(null)
    try {
      // copiar antes de abrir: o navegador só deixa copiar com esta tela na frente
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': png.blob })])
      setFeito('copiada')
    } catch {
      baixar()
      setFeito('baixada')
    }
    window.open(conversa, '_blank', 'noopener,noreferrer')
  }

  const saudacao = `Olá, ${primeiroNome(linha.nome)}! Segue o extrato da semana de ${ddmm(inicioExtrato(linha, de))} a ${ddmm(ate)}.`
  const conversa = linkWhatsApp(whatsapp, saudacao)

  return (
    <div className="flex flex-col gap-3">
      {erro && <p role="alert" className="text-erro font-semibold">{erro}</p>}
      {!png && !erro && <p className="text-suave">Gerando a imagem…</p>}
      {png && (
        <img src={png.url} alt={`Extrato de ${linha.nome}`} className="w-full max-w-sm self-center rounded-xl border border-borda" />
      )}
      {png && (
        <div className="flex flex-col gap-2">
          <Botao onClick={() => void (compartilha ? compartilhar() : copiarEAbrir())}>Abrir no WhatsApp</Botao>
          {!feito && (
            <p className="text-sm text-suave">
              {compartilha
                ? `Escolha o WhatsApp e a conversa de ${primeiroNome(linha.nome)}. A imagem já vai junto.`
                : 'A imagem é copiada e a conversa abre. Lá, aperte Ctrl+V para colar a imagem e envie.'}
            </p>
          )}
          {feito && (
            <p role="status" className="rounded-xl bg-aviso p-3 font-semibold">
              {feito === 'copiada' ? 'Imagem copiada. Na conversa, aperte Ctrl+V e envie.' : 'Imagem baixada. Na conversa, anexe o arquivo e envie.'}
              {' '}Não abriu? <a className="underline" href={conversa} target="_blank" rel="noopener noreferrer">Abrir a conversa</a>
            </p>
          )}
        </div>
      )}
    </div>
  )
}
