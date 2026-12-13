import CampoCidade from './CampoCidade'
import { useState, type FormEvent } from 'react'
import { salvarCondominio, type Condominio } from '../dados/clientes'
import Botao from './Botao'
import CampoCep from './CampoCep'
import ListaBusca from './ListaBusca'
import { TIPOS_CONDOMINIO, type TipoCondominio } from '../lib/condominio'

type Props = {
  inicial?: Partial<Condominio>
  onSalvo: (id: string) => void
  onCancelar: () => void
  /** Complexos já usados na empresa, para a lista suspensa. */
  complexos?: string[]
}

/** Cadastro de condomínio: o Carlos digita o CEP e o número; o resto vem do ViaCEP. */
export default function CondominioForm({ inicial, onSalvo, onCancelar, complexos = [] }: Props) {
  const [c, setC] = useState({
    nome: inicial?.nome ?? '',
    cep: inicial?.cep ?? '',
    rua: inicial?.rua ?? '',
    numero: inicial?.numero ?? '',
    bairro: inicial?.bairro ?? '',
    cidade: inicial?.cidade ?? '',
    complexo: inicial?.complexo ?? '',
    tipo: (inicial?.tipo ?? 'predios') as TipoCondominio,
  })
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  const muda = (campo: keyof typeof c) => (e: { target: { value: string } }) => setC({ ...c, [campo]: e.target.value })

  async function enviar(e: FormEvent) {
    e.preventDefault()
    if (!c.nome.trim()) return setErro('Informe o nome do condomínio.')
    // Condomínio migrado sem CEP pode ser salvo assim; se digitar CEP, tem que ser completo
    const migrado = !!inicial?.id && !!inicial.completar_endereco
    if (c.cep.length !== 8 && !(migrado && c.cep.length === 0)) {
      return setErro(c.cep.length > 0 && migrado ? 'CEP incompleto (8 números).' : 'Informe o CEP (8 números).')
    }
    setSalvando(true)
    try {
      const vazio = (t: string) => t.trim() || null
      const id = await salvarCondominio({
        id: inicial?.id, nome: c.nome.trim(), cep: c.cep || null, rua: vazio(c.rua), numero: vazio(c.numero),
        bairro: vazio(c.bairro), cidade: vazio(c.cidade), complexo: vazio(c.complexo), tipo: c.tipo,
      })
      onSalvo(id)
    } catch (x) {
      setErro((x as Error).message)
    } finally {
      setSalvando(false)
    }
  }

  return (
    <form onSubmit={enviar} className="flex flex-col gap-3" aria-label="Condomínio">
      <label className="flex flex-col gap-1 font-semibold">
        Nome do condomínio
        <input className="campo" value={c.nome} onChange={muda('nome')} required />
      </label>
      <label className="flex flex-col gap-1 font-semibold">
        Tipo
        <select className="campo" value={c.tipo} onChange={(e) => setC((a) => ({ ...a, tipo: e.target.value as TipoCondominio }))}>
          {TIPOS_CONDOMINIO.map((t) => <option key={t.valor} value={t.valor}>{t.rotulo}</option>)}
        </select>
        <span className="text-sm font-normal text-suave">
          {c.tipo === 'casas' ? 'Quadra e Casa; cada cliente é uma parada da van.' : 'Torre e Apto; clientes seguidos são uma parada só.'}
        </span>
      </label>
      {!!inicial?.id && !!inicial.completar_endereco && c.cep.length !== 8 && (
        <p role="status" className="rounded-xl bg-aviso border border-amarelo p-3 font-semibold">
          Falta completar: CEP do condomínio. Dá para salvar assim e completar depois.
        </p>
      )}
      <CampoCep
        valor={c.cep}
        onChange={(cep) => setC((a) => ({ ...a, cep }))}
        onEndereco={(e) => setC((a) => ({ ...a, rua: e.rua, bairro: e.bairro, cidade: e.cidade }))}
      />
      <div className="grid grid-cols-[1fr_7rem] gap-3">
        <label className="flex flex-col gap-1 font-semibold">
          Rua
          <input className="campo" value={c.rua} onChange={muda('rua')} />
        </label>
        <label className="flex flex-col gap-1 font-semibold">
          Número
          <input className="campo" value={c.numero} onChange={muda('numero')} inputMode="numeric" />
        </label>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <label className="flex flex-col gap-1 font-semibold">
          Bairro
          <input className="campo" value={c.bairro} onChange={muda('bairro')} />
        </label>
        <CampoCidade valor={c.cidade || null} onChange={(x) => setC((a) => ({ ...a, cidade: x ?? '' }))} />
      </div>
      <ListaBusca
        rotulo="Complexo (opcional)"
        placeholder="Ex.: Domo — só agrupa os relatórios"
        opcoes={[...new Set([...complexos, c.complexo].filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'))
          .map((x) => ({ valor: x, rotulo: x }))}
        valor={c.complexo || null}
        onChange={(x) => setC((a) => ({ ...a, complexo: x ?? '' }))}
        onCriar={(x) => setC((a) => ({ ...a, complexo: x }))}
      />
      {erro && <p role="alert" className="text-erro font-semibold">{erro}</p>}
      <div className="flex gap-2 justify-end">
        <Botao variante="secundario" onClick={onCancelar}>Cancelar</Botao>
        <Botao type="submit" disabled={salvando}>{salvando ? 'Salvando…' : 'Salvar condomínio'}</Botao>
      </div>
    </form>
  )
}
