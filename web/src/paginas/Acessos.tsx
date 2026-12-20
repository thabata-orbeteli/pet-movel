import { useState, type FormEvent } from 'react'
import { useSessao } from '../auth/sessao'
import Botao from '../componentes/Botao'
import { useCarregar } from '../componentes/Carregavel'
import ListaBusca from '../componentes/ListaBusca'
import * as dados from '../dados/cadastros'
import type { UsuarioAcesso } from '../dados/cadastros'
import { validarSenha } from '../lib/feriados'
import { loginParaEmail } from '../lib/login'
import { oResponsavel, nomeResponsavel } from '../lib/empresa'

const caixa = 'bg-white rounded-2xl border border-borda p-4 flex flex-col gap-3'

const AVISO_SENHA = 'O celular dessa van sai do sistema e precisa entrar de novo com a senha nova.'
const AVISO_SENHA_ADMIN = 'Os aparelhos com esse acesso saem do sistema e precisam entrar de novo com a senha nova.'
const avisoSenha = (u: { perfil: string }) => (u.perfil === 'van' ? AVISO_SENHA : AVISO_SENHA_ADMIN)

const PERFIS = [
  { perfil: 'Administrador', faz: `Tudo. Logins admin (${nomeResponsavel() ?? 'administrador'}) e dev (Thábata), com senha.` },
  {
    perfil: 'Operação (van)',
    faz: `Atendimentos do dia da própria van, confirmação da escala, observações, nome de quem leva e busca, "Avisar ${oResponsavel()}", caixa da van e ponto. Sem tabela de preços nem comissões; vê só o valor a receber do cliente que está pagando.`,
  },
]

/** Como o nome de acesso é entendido na hora de entrar ("VAN 01" = van1 = van01). */
function entendidoComo(login: string): string | null {
  return loginParaEmail(login)?.split('@')[0] ?? null
}

type Novo = { perfil: 'admin' | 'van'; login: string; nome: string; van_id: string | null; senha: string; repetir: string }

function FormNovo({ perfil, vans, onFeito, onCancelar }: {
  perfil: 'admin' | 'van'; vans: { id: string; nome: string }[]; onFeito: () => void; onCancelar: () => void
}) {
  const [n, setN] = useState<Novo>({ perfil, login: '', nome: '', van_id: null, senha: '', repetir: '' })
  const [erro, setErro] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)
  const entendido = entendidoComo(n.login)

  async function enviar(e: FormEvent) {
    e.preventDefault()
    if (!entendido) return setErro('Informe o nome de acesso.')
    if (!n.nome.trim()) return setErro('Informe o nome.')
    if (perfil === 'van' && !n.van_id) return setErro('Escolha a van.')
    const s = validarSenha(n.senha, n.repetir)
    if (s) return setErro(s)
    setEnviando(true)
    setErro(null)
    try {
      await dados.criarAcesso({ login: n.login.trim(), nome: n.nome.trim(), perfil, van_id: perfil === 'van' ? n.van_id : null, senha: n.senha })
      onFeito()
    } catch (x) {
      setErro((x as Error).message)
    } finally {
      setEnviando(false)
    }
  }
  const muda = (k: keyof Novo) => (e: { target: { value: string } }) => setN({ ...n, [k]: e.target.value })

  return (
    <form onSubmit={enviar} aria-label={perfil === 'admin' ? 'Novo administrador' : 'Novo login de van'}
      className="flex flex-col gap-3 bg-fundo rounded-xl p-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1 font-semibold">
          Nome
          <input className="campo" value={n.nome} onChange={muda('nome')} />
        </label>
        <label className="flex flex-col gap-1 font-semibold">
          Nome de acesso
          <input className="campo" value={n.login} onChange={muda('login')} placeholder={perfil === 'van' ? 'VAN 01' : 'admin'} autoCapitalize="none" />
          {entendido && <span className="text-sm font-normal text-suave">Entra digitando: {entendido}</span>}
        </label>
      </div>
      {perfil === 'van' && (
        <ListaBusca rotulo="Van" obrigatorio valor={n.van_id} onChange={(v) => setN({ ...n, van_id: v })}
          opcoes={vans.map((v) => ({ valor: v.id, rotulo: v.nome }))} />
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1 font-semibold">
          Senha
          <input type="password" className="campo" value={n.senha} onChange={muda('senha')} autoComplete="new-password" />
        </label>
        <label className="flex flex-col gap-1 font-semibold">
          Repetir senha
          <input type="password" className="campo" value={n.repetir} onChange={muda('repetir')} autoComplete="new-password" />
        </label>
      </div>
      {erro && <p role="alert" className="text-erro">{erro}</p>}
      <div className="flex gap-2">
        <Botao type="submit" disabled={enviando}>Criar acesso</Botao>
        <Botao variante="secundario" onClick={onCancelar}>Cancelar</Botao>
      </div>
    </form>
  )
}

function TrocarSenha({ u, onFeito, onCancelar }: { u: UsuarioAcesso; onFeito: () => void; onCancelar: () => void }) {
  const [senha, setSenha] = useState('')
  const [repetir, setRepetir] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)

  async function enviar(e: FormEvent) {
    e.preventDefault()
    const s = validarSenha(senha, repetir)
    if (s) return setErro(s)
    setEnviando(true)
    setErro(null)
    try {
      await dados.trocarSenha(u.id, senha)
      onFeito()
    } catch (x) {
      setErro((x as Error).message)
    } finally {
      setEnviando(false)
    }
  }
  return (
    <form onSubmit={enviar} aria-label={`Trocar senha de ${u.nome}`} className="flex flex-col gap-3 bg-fundo rounded-xl p-3 mt-2">
      <p className="text-sm bg-aviso rounded-lg px-3 py-2">{avisoSenha(u)}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1 font-semibold">
          Senha nova
          <input type="password" className="campo" value={senha} onChange={(e) => setSenha(e.target.value)} autoComplete="new-password" />
        </label>
        <label className="flex flex-col gap-1 font-semibold">
          Repetir senha nova
          <input type="password" className="campo" value={repetir} onChange={(e) => setRepetir(e.target.value)} autoComplete="new-password" />
        </label>
      </div>
      {erro && <p role="alert" className="text-erro">{erro}</p>}
      <div className="flex gap-2">
        <Botao type="submit" disabled={enviando}>Salvar senha</Botao>
        <Botao variante="secundario" onClick={onCancelar}>Cancelar</Botao>
      </div>
    </form>
  )
}

// Thábata 19/12: a opção "Pode trabalhar na van como" (papéis e funções do administrador, 16/12) saiu da tela.
// O banco continua igual (definir_trabalho_admin); o que já estava marcado continua valendo na escala.

export default function Acessos() {
  const { usuario: eu } = useSessao()
  const usuarios = useCarregar(dados.listarUsuarios)
  const vans = useCarregar(dados.listarVans)
  const [criando, setCriando] = useState<'admin' | 'van' | null>(null)
  const [trocando, setTrocando] = useState<string | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)
  const [erro, setErro] = useState<string | null>(null)

  const lista = usuarios.dados ?? []
  const admins = lista.filter((u) => u.perfil === 'admin')
  const doVan = lista.filter((u) => u.perfil === 'van')
  const nomeVan = (id: string | null) => vans.dados?.find((v) => v.id === id)?.nome ?? 'van não encontrada'

  async function alternar(u: UsuarioAcesso) {
    setErro(null)
    setAviso(null)
    try {
      await dados.mudarAtivo(u.id, !u.ativo)
      usuarios.recarregar()
    } catch (e) {
      setErro((e as Error).message)
    }
  }

  function linha(u: UsuarioAcesso, detalhe?: string) {
    return (
      <li key={u.id} className="py-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className={u.ativo ? '' : 'text-suave'}>
            <span className="font-semibold">{u.nome}</span>
            <span className="block text-sm text-suave">
              acesso: {u.login}{detalhe ? ` · ${detalhe}` : ''}{!u.ativo && ' · desativado'}
            </span>
          </span>
          <span className="flex gap-2">
            <Botao variante="secundario" aria-label={`Trocar senha de ${u.nome}`}
              onClick={() => { setAviso(null); setTrocando(trocando === u.id ? null : u.id) }}>
              Trocar senha
            </Botao>
            {u.id !== eu?.id && (
              <Botao variante="secundario" aria-label={`${u.ativo ? 'Desativar' : 'Reativar'} ${u.nome}`} onClick={() => alternar(u)}>
                {u.ativo ? 'Desativar' : 'Reativar'}
              </Botao>
            )}
          </span>
        </div>
        {trocando === u.id && (
          <TrocarSenha u={u}
            onFeito={() => { setTrocando(null); setAviso(`Senha de ${u.nome} trocada. ${avisoSenha(u)}`) }}
            onCancelar={() => setTrocando(null)} />
        )}
      </li>
    )
  }

  const feito = () => { setCriando(null); usuarios.recarregar() }

  return (
    <main className="p-4 sm:p-6 flex flex-col gap-4 max-w-3xl w-full mx-auto">
      <div className="flex items-center justify-between gap-3">
        <h1 className="font-titulo font-bold text-3xl uppercase">Acessos</h1>
        <span className="text-sm bg-aviso rounded-full px-3 py-1">Só administrador vê</span>
      </div>
      {aviso && <p role="status" className="bg-aviso rounded-xl px-3 py-2">{aviso}</p>}
      {(erro || usuarios.erro) && <p role="alert" className="text-erro">{erro ?? usuarios.erro}</p>}

      <section className={caixa} aria-labelledby="sec-admins">
        {/* Tata 20/12 (padrão): o "+" do quadro fica à direita do título dele, com contorno */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="sec-admins" className="text-2xl font-bold">Administradores</h2>
          {criando !== 'admin' && <Botao variante="secundario" onClick={() => setCriando('admin')}>+ Administrador</Botao>}
        </div>
        <ul className="divide-y divide-borda rolagem">
          {admins.map((u) => linha(u))}
          {usuarios.dados && admins.length === 0 && <li className="py-2 text-suave">Nenhum administrador.</li>}
        </ul>
        {criando === 'admin' && <FormNovo perfil="admin" vans={[]} onFeito={feito} onCancelar={() => setCriando(null)} />}
      </section>

      <section className={caixa} aria-labelledby="sec-vans-acesso">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="sec-vans-acesso" className="text-2xl font-bold">Vans · celular da empresa</h2>
          {criando !== 'van' && <Botao variante="secundario" onClick={() => setCriando('van')}>+ Login de van</Botao>}
        </div>
        <p className="text-sm text-suave">A equipe nunca digita senha: {oResponsavel()} digita a senha uma vez em cada celular, que fica logado.</p>
        <ul className="divide-y divide-borda rolagem">
          {doVan.map((u) => linha(u, nomeVan(u.van_id)))}
          {usuarios.dados && doVan.length === 0 && <li className="py-2 text-suave">Nenhum login de van.</li>}
        </ul>
        {criando === 'van' && <FormNovo perfil="van" vans={(vans.dados ?? []).filter((v) => v.ativa)} onFeito={feito} onCancelar={() => setCriando(null)} />}
      </section>

      <section className={caixa} aria-labelledby="sec-perfis">
        <h2 id="sec-perfis" className="text-2xl font-bold">O que cada perfil faz</h2>
        {PERFIS.map((p) => (
          <div key={p.perfil}>
            <p className="font-bold">{p.perfil}</p>
            <p className="text-sm text-suave">{p.faz}</p>
          </div>
        ))}
        <p className="text-sm text-suave">
          O cliente não tem login: vê só a fatura pelo link. Toda alteração fica registrada com quem fez.
        </p>
      </section>
    </main>
  )
}
