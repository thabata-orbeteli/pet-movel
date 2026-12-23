import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { buscaConfere } from '../lib/agendaTela'
import { normalizar } from '../lib/formatos'

export type Opcao = { valor: string; rotulo: string; detalhe?: string }

type Props = {
  rotulo: string
  opcoes: Opcao[]
  valor: string | null
  onChange: (valor: string | null) => void
  placeholder?: string
  /** Se informado, oferece "Cadastrar “texto”" quando nada bate. */
  onCriar?: (texto: string) => void
  obrigatorio?: boolean
  /** texto que aparece no rótulo, quando difere do nome acessível (ex.: "Pet 1" na linha 2 do mesmo pet) */
  rotuloVisivel?: string
  /** Versão menor, com o rótulo ao lado do campo (barras de ações, ex.: "Mover para" no E-mail). */
  compacta?: boolean
  /** Rótulo só para leitor de tela (linhas de tabela, onde o cabeçalho da coluna já diz o que é). */
  semRotulo?: boolean
}

/**
 * Lista suspensa com busca (padrão combobox da WAI-ARIA).
 * Busca sem acento e sem maiúsculas no rótulo e no detalhe (ex.: nome e bairro do condomínio).
 */
export default function ListaBusca({ rotulo, opcoes, valor, onChange, placeholder, onCriar, obrigatorio, rotuloVisivel, compacta, semRotulo }: Props) {
  const id = useId()
  const idLista = `${id}-lista`
  const selecionada = opcoes.find((o) => o.valor === valor) ?? null
  const [texto, setTexto] = useState<string | null>(null) // null = mostrando a opção escolhida
  const [aberta, setAberta] = useState(false)
  const [ativa, setAtiva] = useState(0)
  const campo = useRef<HTMLInputElement>(null)
  // o fechamento depois do blur não pode rodar com a tela já desmontada
  const fechar = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => clearTimeout(fechar.current), [])

  const filtradas = useMemo(() => {
    // cada palavra em qualquer lugar: "swiss 622" ou "renata swiss" acham pelo endereço (Tata 23/12)
    return opcoes.filter((o) => buscaConfere(texto ?? '', [o.rotulo, o.detalhe]))
  }, [opcoes, texto])

  const podeCriar = !!onCriar && !!texto?.trim() && !opcoes.some((o) => normalizar(o.rotulo) === normalizar(texto))
  const total = filtradas.length + (podeCriar ? 1 : 0)

  function escolher(indice: number) {
    if (indice < filtradas.length) {
      onChange(filtradas[indice].valor)
    } else if (podeCriar && texto) {
      onCriar!(texto.trim())
    }
    setTexto(null)
    setAberta(false)
  }

  function tecla(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      if (!aberta) setAberta(true)
      else setAtiva((a) => Math.min(a + 1, total - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setAtiva((a) => Math.max(a - 1, 0))
    } else if (e.key === 'Enter' && aberta && total > 0) {
      e.preventDefault()
      escolher(ativa)
    } else if (e.key === 'Escape') {
      setTexto(null)
      setAberta(false)
    }
  }

  return (
    <div className={`relative flex ${compacta ? 'flex-row items-center gap-2' : 'flex-col gap-1'}`}>
      <label htmlFor={id} className={semRotulo ? 'sr-only' : compacta ? 'text-sm font-semibold whitespace-nowrap' : 'font-semibold'}>
        {rotuloVisivel && rotuloVisivel !== rotulo ? (
          <><span aria-hidden="true">{rotuloVisivel}</span><span className="sr-only">{rotulo}</span></>
        ) : rotulo}
      </label>
      <div className="flex gap-2 flex-1 min-w-0">
        <input
          ref={campo}
          id={id}
          className={`campo flex-1 min-w-0 ${compacta ? 'text-sm md:min-h-9' : ''}`}
          role="combobox"
          aria-expanded={aberta}
          aria-controls={idLista}
          aria-autocomplete="list"
          aria-activedescendant={aberta && total > 0 ? `${id}-op-${ativa}` : undefined}
          aria-required={obrigatorio}
          autoComplete="off"
          placeholder={placeholder ?? 'Digite para buscar'}
          value={texto ?? selecionada?.rotulo ?? ''}
          onChange={(e) => {
            setTexto(e.target.value)
            setAtiva(0)
            setAberta(true)
          }}
          onFocus={() => setAberta(true)}
          onClick={() => setAberta(true)}
          onBlur={() => {
            // deixa o clique na opção acontecer antes de fechar
            clearTimeout(fechar.current)
            fechar.current = setTimeout(() => {
              setAberta(false)
              setTexto(null)
            }, 150)
          }}
          onKeyDown={tecla}
        />
        {selecionada && !obrigatorio && (
          <button
            type="button"
            className="botao-secundario min-w-11 px-0"
            aria-label={`Limpar ${rotulo}`}
            onClick={() => {
              onChange(null)
              campo.current?.focus()
            }}
          >
            ×
          </button>
        )}
      </div>
      {aberta && (
        <ul
          id={idLista}
          role="listbox"
          aria-label={rotulo}
          className="absolute top-full z-20 mt-1 max-h-72 w-full overflow-auto rounded-xl border border-borda bg-white shadow-lg"
        >
          {filtradas.map((o, i) => (
            <li
              key={o.valor}
              id={`${id}-op-${i}`}
              role="option"
              aria-selected={o.valor === valor}
              className={`min-h-11 px-3 py-2 cursor-pointer flex flex-col justify-center ${i === ativa ? 'bg-aviso' : ''}`}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => escolher(i)}
            >
              <span>{o.rotulo}</span>
              {o.detalhe && <span className="text-sm text-suave">{o.detalhe}</span>}
            </li>
          ))}
          {podeCriar && (
            <li
              id={`${id}-op-${filtradas.length}`}
              role="option"
              aria-selected={false}
              className={`min-h-11 px-3 py-2 cursor-pointer flex items-center font-semibold text-amarelo-escuro ${ativa === filtradas.length ? 'bg-aviso' : ''}`}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => escolher(filtradas.length)}
            >
              Cadastrar “{texto?.trim()}”
            </li>
          )}
          {total === 0 && <li className="min-h-11 px-3 py-2 text-suave">Nada encontrado</li>}
        </ul>
      )}
    </div>
  )
}
