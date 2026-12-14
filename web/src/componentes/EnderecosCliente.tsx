// U64: outros endereços do cliente (creche, casa de parente). O do cadastro continua sendo o principal;
// na Agenda ("Editar este dia", avulso, Pendências) o Carlos escolhe qual vale naquele dia.
import { useState, type FormEvent } from 'react'
import Botao from './Botao'
import CampoCep from './CampoCep'
import CampoCidade from './CampoCidade'
import { useCarregar } from './Carregavel'
import ListaBusca from './ListaBusca'
import { listarCondominios } from '../dados/clientes'
import { listarEnderecosExtras, removerEnderecoExtra, salvarEnderecoExtra } from '../dados/enderecos'
import { rotulosUnidade } from '../lib/condominio'
import {
  resumoEnderecoExtra, validarEnderecoExtra, type EnderecoExtra, type EnderecoExtraNovo,
} from '../lib/enderecoCliente'

type Tipo = 'condominio' | 'rua'

const vazio = (clienteId: string): EnderecoExtraNovo => ({
  cliente_id: clienteId, nome: '', condominio_id: null, torre: null, apto: null,
  cep: null, rua: null, numero: null, bairro: null, cidade: null, recado_equipe: null,
})

function Texto({ rotulo, valor, onChange, ...resto }: {
  rotulo: string; valor: string | null; onChange: (v: string | null) => void; placeholder?: string; inputMode?: 'numeric' | 'text'; maxLength?: number
}) {
  return (
    <label className="flex flex-col gap-1 font-semibold">
      {rotulo}
      <input className="campo" value={valor ?? ''} onChange={(e) => onChange(e.target.value || null)} {...resto} />
    </label>
  )
}

export default function EnderecosCliente({ clienteId }: { clienteId: string }) {
  const lista = useCarregar(() => listarEnderecosExtras(clienteId), clienteId)
  const condominios = useCarregar(listarCondominios)
  const [editando, setEditando] = useState<EnderecoExtraNovo | null>(null)
  const [tipo, setTipo] = useState<Tipo>('condominio')
  const [removendo, setRemovendo] = useState<string | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)

  const condominio = condominios.dados?.find((c) => c.id === editando?.condominio_id)
  const muda = <K extends keyof EnderecoExtraNovo>(campo: K) => (v: EnderecoExtraNovo[K]) =>
    setEditando((e) => (e ? { ...e, [campo]: v } : e))

  function abrir(e: EnderecoExtra | null) {
    setErro(null)
    setRemovendo(null)
    if (e) {
      const { ativo: _a, condominio: _c, ...campos } = e
      setEditando(campos)
      setTipo(e.condominio_id ? 'condominio' : 'rua')
    } else {
      setEditando(vazio(clienteId))
      setTipo('condominio')
    }
  }

  async function salvar(ev: FormEvent) {
    ev.preventDefault()
    if (!editando) return
    const dados: EnderecoExtraNovo = tipo === 'condominio'
      ? { ...editando, cep: null, rua: null, numero: null, bairro: null, cidade: null }
      : { ...editando, condominio_id: null, torre: null, apto: null }
    const outros = (lista.dados ?? []).filter((x) => x.id !== dados.id).map((x) => x.nome)
    const msg = validarEnderecoExtra(dados, outros)
    if (msg) return setErro(msg)
    setSalvando(true)
    setErro(null)
    try {
      await salvarEnderecoExtra(dados)
      setEditando(null)
      lista.recarregar()
    } catch (x) {
      setErro((x as Error).message)
    } finally {
      setSalvando(false)
    }
  }

  async function remover(id: string) {
    setSalvando(true)
    setErro(null)
    try {
      await removerEnderecoExtra(id)
      setRemovendo(null)
      lista.recarregar()
    } catch (x) {
      setErro((x as Error).message)
    } finally {
      setSalvando(false)
    }
  }

  return (
    <section className="bg-white rounded-2xl border border-borda p-4 flex flex-col gap-3 mt-4" aria-labelledby="titulo-enderecos">
      <h2 id="titulo-enderecos" className="text-xl font-bold">Outros endereços</h2>
      <p className="text-sm text-suave">
        Para quando o pet é atendido em outro lugar (creche, casa de parente). O endereço do cadastro continua sendo o de sempre;
        na Agenda, em “Editar este dia”, você escolhe qual vale naquele dia, e a van vê o endereço escolhido.
      </p>
      {lista.erro && <p role="alert" className="rounded-xl bg-aviso p-3 text-erro">{lista.erro}</p>}
      {erro && !editando && <p role="alert" className="text-erro font-semibold">{erro}</p>}
      {lista.dados && lista.dados.length === 0 && !editando && <p className="text-suave">Nenhum outro endereço.</p>}
      <ul className="flex flex-col gap-2">
        {(lista.dados ?? []).map((e) => (
          <li key={e.id} aria-label={`Endereço ${e.nome}`} className="rounded-xl border border-borda p-3 bg-fundo flex flex-col gap-2">
            <p>
              <span className="font-semibold">{e.nome}</span>
              <span className="block text-sm">{resumoEnderecoExtra(e)}</span>
              {e.recado_equipe && <span className="block text-sm text-suave">Recado: {e.recado_equipe}</span>}
            </p>
            {removendo === e.id ? (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm">Remover este endereço? Os dias que já usaram continuam mostrando onde foi.</span>
                <Botao variante="secundario" onClick={() => setRemovendo(null)}>Voltar</Botao>
                <Botao disabled={salvando} onClick={() => void remover(e.id)}>{salvando ? 'Removendo…' : 'Remover'}</Botao>
              </div>
            ) : (
              <div className="flex gap-2">
                <Botao variante="secundario" onClick={() => abrir(e)}>Alterar</Botao>
                <Botao variante="secundario" onClick={() => { setEditando(null); setRemovendo(e.id) }}>Remover</Botao>
              </div>
            )}
          </li>
        ))}
      </ul>

      {editando ? (
        <form noValidate onSubmit={salvar} aria-label="Outro endereço" className="rounded-xl border-2 border-amarelo p-3 flex flex-col gap-3">
          {erro && <p role="alert" className="text-erro font-semibold">{erro}</p>}
          <div className="grid sm:grid-cols-2 gap-3">
            <Texto rotulo="Nome do endereço" valor={editando.nome || null} onChange={(v) => muda('nome')(v ?? '')}
              placeholder="Creche, Casa da avó…" maxLength={40} />
            <ListaBusca rotulo="Onde fica" obrigatorio
              opcoes={[{ valor: 'condominio', rotulo: 'Condomínio', detalhe: 'prédio, torre e apto' }, { valor: 'rua', rotulo: 'Rua', detalhe: 'casa, creche, empresa' }]}
              valor={tipo} onChange={(v) => v && setTipo(v as Tipo)} />
          </div>
          {tipo === 'condominio' ? (
            <>
              <ListaBusca rotulo="Condomínio" placeholder="Digite o nome ou o bairro"
                opcoes={(condominios.dados ?? []).map((c) => ({ valor: c.id, rotulo: c.nome, detalhe: c.bairro ?? undefined }))}
                valor={editando.condominio_id} onChange={muda('condominio_id')} />
              <p className="text-xs text-suave">Condomínio novo: cadastre antes em Cadastros → Condomínios.</p>
              <div className="grid grid-cols-2 gap-3">
                <Texto rotulo={rotulosUnidade(condominio?.tipo).torre} valor={editando.torre} onChange={muda('torre')} />
                <Texto rotulo={rotulosUnidade(condominio?.tipo).apto} valor={editando.apto} onChange={muda('apto')} />
              </div>
            </>
          ) : (
            <>
              <CampoCep valor={editando.cep ?? ''} onChange={(cep) => muda('cep')(cep || null)}
                onEndereco={(c) => setEditando((e) => (e ? { ...e, rua: c.rua, bairro: c.bairro, cidade: c.cidade } : e))} />
              <div className="grid grid-cols-[1fr_7rem] gap-3">
                <Texto rotulo="Rua" valor={editando.rua} onChange={muda('rua')} />
                <Texto rotulo="Número" valor={editando.numero} onChange={muda('numero')} inputMode="numeric" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Texto rotulo="Bairro" valor={editando.bairro} onChange={muda('bairro')} />
                <CampoCidade valor={editando.cidade} onChange={(c) => muda('cidade')(c)} />
              </div>
            </>
          )}
          <label className="flex flex-col gap-1 font-semibold">
            Recado para a equipe neste endereço (opcional)
            <textarea className="campo py-2" rows={2} maxLength={300} value={editando.recado_equipe ?? ''}
              placeholder="falar com a recepção, portão lateral…"
              onChange={(e) => muda('recado_equipe')(e.target.value || null)} />
          </label>
          <div className="flex gap-2 justify-end">
            <Botao variante="secundario" onClick={() => { setEditando(null); setErro(null) }}>Voltar</Botao>
            <Botao type="submit" disabled={salvando}>{salvando ? 'Salvando…' : 'Salvar endereço'}</Botao>
          </div>
        </form>
      ) : (
        <Botao variante="secundario" className="self-start" onClick={() => abrir(null)}>+ Outro endereço</Botao>
      )}
    </section>
  )
}
