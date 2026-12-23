import { useState } from 'react'
import { useSearchParams } from 'react-router'
import Abas from '../componentes/Abas'
import { moduloLigado, useEmpresa } from '../lib/empresa'
import { tituloDia } from '../lib/planejamento'
import { useHoje } from '../lib/useHoje'
import VisaoDia from './painel/VisaoDia'
import VisaoMes from './painel/VisaoMes'
import VisaoSemana from './painel/VisaoSemana'

type Visao = 'dia' | 'semana' | 'mes'
const rotulo = (nome: string, detalhe: string) => (
  <span className="flex flex-col py-1 leading-tight">{nome}<span className="text-xs font-normal text-suave">{detalhe}</span></span>
)
const VISOES = [
  ['dia', rotulo('Dia', 'como está hoje')],
  ['semana', rotulo('Semana', 'vagas e encaixes')],
  ['mes', rotulo('Mês', 'dinheiro e clientes')],
] as const

/** U117 (Thábata 23/12): três visões fixas, não montáveis. Pelo menu abre sempre em Dia. */
export default function Painel() {
  const financeiro = moduloLigado('financeiro', useEmpresa())
  const hoje = useHoje()
  const [params, setParams] = useSearchParams()
  const visao: Visao = VISOES.find(([v]) => v === params.get('visao'))?.[0] ?? 'dia'
  const [permissao, setPermissao] = useState(typeof Notification === 'undefined' ? 'denied' : Notification.permission)
  return (
    <main className="p-4 flex flex-col gap-4 max-w-7xl">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <h1 className="font-titulo font-bold text-3xl uppercase">Painel</h1>
        <p className="text-sm text-suave">{tituloDia(hoje)} · atualiza sozinho</p>
      </div>
      <Abas<Visao> rotulo="Visões do Painel" abas={VISOES} atual={visao} onTrocar={(v) => setParams(v === 'dia' ? {} : { visao: v })} />
      {permissao === 'default' && (
        <p className="text-sm">
          <button type="button" className="underline min-h-11" onClick={() => void Notification.requestPermission().then(setPermissao)}>
            Avisar também pelo navegador quando a van pedir algo
          </button>
        </p>
      )}
      {visao === 'dia' && <VisaoDia hoje={hoje} financeiro={financeiro} />}
      {visao === 'semana' && <VisaoSemana hoje={hoje} financeiro={financeiro} />}
      {visao === 'mes' && <VisaoMes hoje={hoje} financeiro={financeiro} />}
    </main>
  )
}
