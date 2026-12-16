// U64: onde é o atendimento deste dia: o endereço do cadastro (padrão), outro endereço do cliente
// (cadastrado na ficha, em "Outros endereços") ou um endereço digitado só para este dia.
import { useCarregar } from './Carregavel'
import ListaBusca from './ListaBusca'
import { enderecoDoCadastro, listarEnderecosExtras } from '../dados/enderecos'
import { resumoEnderecoExtra, type EscolhaEndereco } from '../lib/enderecoCliente'

const PRINCIPAL = 'principal'
const AVULSO = 'avulso'

/** `avulsoAberto`: a opção "só deste dia" está escolhida (mesmo com o texto ainda vazio). */
export default function EscolherEndereco({ clienteId, valor, avulsoAberto, onChange, paraSempre = false }: {
  clienteId: string
  /** agenda fixa: o endereço digitado vale para todos os dias da posição, não só um */
  paraSempre?: boolean
  valor: EscolhaEndereco
  avulsoAberto: boolean
  onChange: (v: EscolhaEndereco, avulsoAberto: boolean) => void
}) {
  const extras = useCarregar(() => listarEnderecosExtras(clienteId), clienteId)
  // Thábata 16/12: mostra o endereço de verdade, com "do cadastro" pequeno embaixo
  const principal = useCarregar(() => enderecoDoCadastro(clienteId).catch(() => null), clienteId)
  const lista = extras.dados ?? []
  // endereço já escolhido e depois removido da ficha continua aparecendo como opção
  const escolhido = valor.endereco_id && !lista.some((e) => e.id === valor.endereco_id)
    ? [{ valor: valor.endereco_id, rotulo: 'Endereço removido da ficha' }] : []
  const opcoes = [
    principal.dados
      ? { valor: PRINCIPAL, rotulo: principal.dados, detalhe: 'endereço do cadastro' }
      : { valor: PRINCIPAL, rotulo: 'Endereço do cadastro' },
    ...lista.map((e) => ({ valor: e.id, rotulo: e.nome, detalhe: resumoEnderecoExtra(e) })),
    ...escolhido,
    { valor: AVULSO, rotulo: paraSempre ? 'Digitar outro endereço' : 'Outro endereço, só neste dia' },
  ]
  const atual = avulsoAberto || valor.endereco_avulso ? AVULSO : valor.endereco_id ?? PRINCIPAL

  function escolher(v: string | null) {
    if (!v || v === PRINCIPAL) onChange({ endereco_id: null, endereco_avulso: null }, false)
    else if (v === AVULSO) onChange({ endereco_id: null, endereco_avulso: valor.endereco_avulso }, true)
    else onChange({ endereco_id: v, endereco_avulso: null }, false)
  }

  return (
    <div className="flex flex-col gap-2">
      {extras.erro && <p role="alert" className="text-erro text-sm">{extras.erro}</p>}
      <ListaBusca rotulo="Endereço" obrigatorio opcoes={opcoes} valor={atual} onChange={escolher} />
      {atual === AVULSO && (
        <label className="flex flex-col gap-1 font-semibold">
          {paraSempre ? 'Endereço' : 'Endereço deste dia'}
          <input className="campo" maxLength={300} value={valor.endereco_avulso ?? ''}
            placeholder="Rua, número, bairro, cidade"
            onChange={(e) => onChange({ endereco_id: null, endereco_avulso: e.target.value || null }, true)} />
        </label>
      )}
    </div>
  )
}
