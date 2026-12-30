import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { carregarSemanaPonto } from '../dados/pontoAdmin'
import { carregarEmailsPrestadores, carregarWhatsApps } from '../dados/semana'
import { linkWhatsApp } from '../lib/cobranca'
import { filaExtratos, textoExtrato } from '../lib/extrato'
import type { ComissaoExtrato, PontoExtrato } from '../lib/extratoImagem'
import type { LinhaSemana } from '../lib/semana'
import { nomeEmpresa } from '../lib/empresa'
import { dataCurta } from '../lib/lembretes'
import { Filtros } from './Abas'
import Botao from './Botao'
import BotaoEmail from './BotaoEmail'
import ExtratoImagem from './ExtratoImagem'

const SEM_PONTO: PontoExtrato[] = []

/**
 * "Enviar extrato da semana a cada um" (T61): um por vez, no WhatsApp da pessoa.
 * Para todos, com imagem ou só texto (Tata 24/12); a escolha continua valendo ao passar para o próximo.
 * `individual`: aberto pelo botão "Extrato" de um prestador (Tata 30/12), sem fila nem "próximo".
 */
export default function EnvioExtratos({ pessoas, comissoes = [], de, ate, individual = false, aoFechar }: {
  pessoas: LinhaSemana[]; comissoes?: ComissaoExtrato[]; de: string; ate: string; individual?: boolean; aoFechar: () => void
}) {
  const [whatsapps, setWhatsapps] = useState<Record<string, string | null> | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [formato, setFormato] = useState<'imagem' | 'texto'>('imagem')
  const [vistos, setVistos] = useState<string[]>([])
  // texto editado por pessoa; sem edição, o texto acompanha a semana (que se atualiza sozinha)
  const [editados, setEditados] = useState<Record<string, string>>({})

  // ponto (entrada e saída) de quem recebe por hora, para a imagem
  const [ponto, setPonto] = useState<Record<string, PontoExtrato[]>>({})
  const temHora = pessoas.some((p) => p.forma_pagamento === 'hora')

  const [emails, setEmails] = useState<Record<string, string | null>>({})
  useEffect(() => {
    carregarWhatsApps().then(setWhatsapps, (e: Error) => setErro(e.message))
    carregarEmailsPrestadores().then(setEmails, () => { /* sem e-mail, fica só o WhatsApp */ })
  }, [])
  useEffect(() => {
    if (!temHora) return
    carregarSemanaPonto(de, ate).then(
      (s) => setPonto(Object.fromEntries(Object.entries(s.dias).map(([id, dias]) =>
        [id, dias.map((x) => ({ data: x.data, entrada: x.entrada, saida: x.saida }))]))),
      (e: Error) => setErro(e.message))
  }, [temHora, de, ate])

  const { fila, pendencias } = useMemo(() => filaExtratos(pessoas, whatsapps ?? {}), [pessoas, whatsapps])
  const restantes = fila.filter((l) => !vistos.includes(l.prestador_id))
  const atual = restantes[0] ?? null
  const posicao = fila.length - restantes.length + 1
  const texto = atual ? (editados[atual.prestador_id] ?? textoExtrato(atual, de, ate)) : ''

  return (
    <section aria-label={individual ? `Extrato de ${pessoas[0]?.nome ?? ''}` : 'Enviar extratos'}
      className={individual ? 'rounded-xl border border-borda bg-fundo p-3 flex flex-col gap-3' : 'rounded-2xl border-2 border-amarelo bg-white p-4 flex flex-col gap-3'}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className={individual ? 'font-bold' : 'text-xl font-bold'}>{individual ? 'Extrato da semana' : 'Enviar extrato da semana'}</h2>
        <Botao variante="secundario" onClick={aoFechar}>Fechar</Botao>
      </div>
      {erro && <p role="alert" className="text-erro font-semibold">{erro}</p>}
      {!whatsapps && !erro && <p className="text-suave">Carregando…</p>}
      {whatsapps && !atual && !individual && (
        <p role="status" className="font-semibold">
          {fila.length === 0 ? 'Ninguém com WhatsApp para receber o extrato.' : 'Pronto: todos os extratos desta lista foram vistos.'}
        </p>
      )}
      {atual && (
        <div className="flex flex-col gap-3">
          {!individual && (<>
            <p className="text-suave">{posicao} de {fila.length}</p>
            <p className="font-bold text-lg">{atual.nome}</p>
          </>)}
          <Filtros rotulo="Como enviar" atual={formato} onTrocar={setFormato}
            opcoes={[['imagem', 'Com imagem'], ['texto', 'Só texto']]} />
          {formato === 'imagem' ? (
            <ExtratoImagem key={atual.prestador_id} linha={atual} comissoes={comissoes} ponto={ponto[atual.prestador_id] ?? SEM_PONTO} de={de} ate={ate} whatsapp={atual.whatsapp} />
          ) : (<>
          <label className="flex flex-col gap-1">
            <span className="text-sm font-semibold">Texto (dá para mudar antes de abrir)</span>
            <textarea className="campo min-h-72 font-texto" value={texto} onChange={(e) => atual && setEditados({ ...editados, [atual.prestador_id]: e.target.value })} />
          </label>
          <a className="botao-principal text-center inline-flex items-center justify-center no-underline"
            href={linkWhatsApp(atual.whatsapp, texto)} target="_blank" rel="noopener noreferrer">
            Abrir no WhatsApp
          </a>
          <BotaoEmail key={atual.prestador_id} para={emails[atual.prestador_id]} texto={texto}
            assunto={`Extrato da semana ${dataCurta(de)} a ${dataCurta(ate)} · ${nomeEmpresa()}`}
            aoEnviar={individual ? undefined : () => setVistos((v) => [...v, atual.prestador_id])} />
          </>)}
          {!individual && (
            <div className="flex gap-2">
              <Botao className="flex-1" onClick={() => setVistos((v) => [...v, atual.prestador_id])}>Enviei · próximo</Botao>
              <Botao variante="secundario" onClick={() => setVistos((v) => [...v, atual.prestador_id])}>Pular</Botao>
            </div>
          )}
        </div>
      )}
      {whatsapps && pendencias.length > 0 && (
        <div aria-label="Pendências do extrato" role="group" className="rounded-xl bg-aviso p-3 flex flex-col gap-1">
          <h3 className="font-bold">Pendências</h3>
          <ul>
            {pendencias.map((p) => (
              <li key={p.prestador_id}>
                <Link className="underline" to={`/admin/prestadores/${p.prestador_id}`}>{p.nome}</Link>: {p.motivo}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}
