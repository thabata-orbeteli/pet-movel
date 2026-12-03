import { useId, useState } from 'react'
import { formatarCep, limparCep } from '../lib/formatos'
import { buscarCep, type EnderecoCep } from '../lib/viacep'

type Props = {
  valor: string // 8 dígitos ou parcial
  onChange: (cep: string) => void
  /** Chamado quando o ViaCEP acha o endereço. */
  onEndereco: (endereco: EnderecoCep) => void
  rotulo?: string
  buscar?: typeof fetch
}

/** CEP com preenchimento automático pelo ViaCEP. Se a API falhar, avisa e deixa preencher à mão. */
export default function CampoCep({ valor, onChange, onEndereco, rotulo = 'CEP', buscar }: Props) {
  const id = useId()
  const [situacao, setSituacao] = useState<'parado' | 'buscando' | 'falhou'>('parado')

  async function mudar(texto: string) {
    const cep = limparCep(texto)
    onChange(cep)
    if (cep.length !== 8 || cep === valor) {
      setSituacao('parado')
      return
    }
    setSituacao('buscando')
    const endereco = await buscarCep(cep, buscar)
    if (endereco) {
      onEndereco(endereco)
      setSituacao('parado')
    } else {
      setSituacao('falhou')
    }
  }

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="font-semibold">
        {rotulo}
      </label>
      <input
        id={id}
        className="campo"
        inputMode="numeric"
        autoComplete="postal-code"
        placeholder="00000-000"
        value={formatarCep(valor)}
        onChange={(e) => mudar(e.target.value)}
        aria-describedby={`${id}-ajuda`}
      />
      <p id={`${id}-ajuda`} role="status" className="text-sm text-suave min-h-5">
        {situacao === 'buscando' && 'Buscando endereço…'}
        {situacao === 'falhou' && 'Não encontramos este CEP. Confira o número ou preencha o endereço à mão.'}
      </p>
    </div>
  )
}
