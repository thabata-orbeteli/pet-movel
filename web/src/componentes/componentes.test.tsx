import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import Botao from './Botao'
import CampoCep from './CampoCep'
import CampoDinheiro from './CampoDinheiro'
import CampoWhatsApp from './CampoWhatsApp'
import ListaBusca, { type Opcao } from './ListaBusca'

const condominios: Opcao[] = [
  { valor: '1', rotulo: 'Res. Atlântico', detalhe: 'Jardim do Mar' },
  { valor: '2', rotulo: 'Cond. Bosque', detalhe: 'Centro' },
  { valor: '3', rotulo: 'Ed. São Paulo', detalhe: 'Santa Paula' },
]

function ListaControlada(props: { onCriar?: (t: string) => void; inicial?: string | null }) {
  const [valor, setValor] = useState<string | null>(props.inicial ?? null)
  return (
    <>
      <ListaBusca rotulo="Condomínio" opcoes={condominios} valor={valor} onChange={setValor} onCriar={props.onCriar} />
      <output data-testid="valor">{valor ?? ''}</output>
    </>
  )
}

describe('ListaBusca', () => {
  it('filtra sem acento pelo nome e pelo bairro, e escolhe com o mouse', async () => {
    const u = userEvent.setup()
    render(<ListaControlada />)
    await u.type(screen.getByRole('combobox', { name: 'Condomínio' }), 'atlantico')
    expect(screen.getAllByRole('option')).toHaveLength(1)
    await u.clear(screen.getByRole('combobox'))
    await u.type(screen.getByRole('combobox'), 'santa paula')
    await u.click(screen.getByRole('option', { name: /Ed\. São Paulo/ }))
    expect(screen.getByTestId('valor')).toHaveTextContent('3')
    expect(screen.getByRole('combobox')).toHaveValue('Ed. São Paulo')
  })

  it('funciona pelo teclado', async () => {
    const u = userEvent.setup()
    render(<ListaControlada />)
    const campo = screen.getByRole('combobox')
    await u.click(campo)
    expect(campo).toHaveAttribute('aria-expanded', 'true')
    await u.keyboard('{ArrowDown}{Enter}')
    expect(screen.getByTestId('valor')).toHaveTextContent('2')
    expect(campo).toHaveAttribute('aria-expanded', 'false')
  })

  it('oferece cadastrar nome novo quando nada bate', async () => {
    const u = userEvent.setup()
    const onCriar = vi.fn()
    render(<ListaControlada onCriar={onCriar} />)
    await u.type(screen.getByRole('combobox'), 'Vila Nova')
    await u.click(screen.getByRole('option', { name: 'Cadastrar “Vila Nova”' }))
    expect(onCriar).toHaveBeenCalledWith('Vila Nova')
  })

  it('limpa a escolha', async () => {
    const u = userEvent.setup()
    render(<ListaControlada inicial="1" />)
    await u.click(screen.getByRole('button', { name: 'Limpar Condomínio' }))
    expect(screen.getByTestId('valor')).toHaveTextContent('')
  })
})

describe('CampoCep', () => {
  function Cep({ buscar }: { buscar: typeof fetch }) {
    const [cep, setCep] = useState('')
    const [rua, setRua] = useState('')
    return (
      <>
        <CampoCep valor={cep} onChange={setCep} onEndereco={(e) => setRua(`${e.rua}, ${e.cidade}`)} buscar={buscar} />
        <output data-testid="cep">{cep}</output>
        <output data-testid="rua">{rua}</output>
      </>
    )
  }

  it('formata e preenche o endereço', async () => {
    const u = userEvent.setup()
    const buscar = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ logradouro: 'Rua X', bairro: 'Centro', localidade: 'Santo André', uf: 'SP' }),
    }) as unknown as typeof fetch
    render(<Cep buscar={buscar} />)
    await u.type(screen.getByLabelText('CEP'), '09010000')
    expect(screen.getByLabelText('CEP')).toHaveValue('09010-000')
    expect(screen.getByTestId('cep')).toHaveTextContent('09010000')
    await waitFor(() => expect(screen.getByTestId('rua')).toHaveTextContent('Rua X, Santo André'))
  })

  it('avisa quando o ViaCEP falha', async () => {
    const u = userEvent.setup()
    const buscar = vi.fn().mockRejectedValue(new Error('fora do ar')) as unknown as typeof fetch
    render(<Cep buscar={buscar} />)
    await u.type(screen.getByLabelText('CEP'), '09010000')
    expect(await screen.findByText(/preencha o endereço à mão/)).toBeInTheDocument()
  })
})

describe('CampoWhatsApp', () => {
  it('mascara e entrega no formato do banco', async () => {
    const u = userEvent.setup()
    const onChange = vi.fn()
    render(<CampoWhatsApp valor={null} onChange={onChange} />)
    await u.type(screen.getByLabelText('WhatsApp'), '11999998888')
    expect(screen.getByLabelText('WhatsApp')).toHaveValue('(11) 99999-8888')
    expect(onChange).toHaveBeenLastCalledWith('+5511999998888')
  })

  it('mostra o valor salvo formatado', () => {
    render(<CampoWhatsApp valor="+5511965112022" onChange={() => {}} />)
    expect(screen.getByLabelText('WhatsApp')).toHaveValue('(11) 96511-2022')
  })
})

describe('CampoDinheiro', () => {
  it('lê o valor digitado e formata ao sair', async () => {
    const u = userEvent.setup()
    const onChange = vi.fn()
    render(<CampoDinheiro rotulo="Valor" valor={null} onChange={onChange} />)
    await u.type(screen.getByLabelText('Valor'), '1234,5')
    expect(onChange).toHaveBeenLastCalledWith(1234.5)
    await u.tab()
    expect(screen.getByLabelText('Valor')).toHaveValue('R$ 1.234,50')
  })

  it('esvazia e reformata quando o valor muda de fora, sem atrapalhar a digitação', async () => {
    const u = userEvent.setup()
    function Pai() {
      const [v, setV] = useState<number | null>(null)
      return (
        <>
          <CampoDinheiro rotulo="Valor" valor={v} onChange={setV} />
          <button type="button" onClick={() => setV(null)}>zerar</button>
          <button type="button" onClick={() => setV(50)}>cinquenta</button>
        </>
      )
    }
    render(<Pai />)
    const campo = screen.getByLabelText('Valor')
    await u.type(campo, '1234,5')
    expect(campo).toHaveValue('1234,5') // digitando: o eco do pai não mexe no texto
    await u.click(screen.getByRole('button', { name: 'zerar' }))
    expect(campo).toHaveValue('')
    await u.click(screen.getByRole('button', { name: 'cinquenta' }))
    expect(campo).toHaveValue('R$ 50,00')
  })

  it('avisa valor inválido', async () => {
    const u = userEvent.setup()
    render(<CampoDinheiro rotulo="Valor" valor={null} onChange={() => {}} />)
    await u.type(screen.getByLabelText('Valor'), 'abc')
    expect(screen.getByText(/Valor inválido/)).toBeInTheDocument()
  })
})

describe('Botao', () => {
  it('tem altura mínima de 44 px e versão grande', () => {
    render(
      <>
        <Botao>Salvar</Botao>
        <Botao grande variante="secundario">
          Finalizado
        </Botao>
      </>,
    )
    expect(screen.getByRole('button', { name: 'Salvar' })).toHaveClass('botao-principal')
    expect(screen.getByRole('button', { name: 'Finalizado' })).toHaveClass('botao-secundario', 'min-h-14')
  })
})
