import { useState } from 'react'
import { filaDaVan, type Acao } from '../lib/fila'
import { oResponsavel } from '../lib/empresa'

const NOME: Record<string, string> = {
  registrar_evento: 'Toque', finalizar_atendimento: 'Finalizado', confirmar_escala: 'Confirmação da escala',
  abrir_caixa: 'Abertura do caixa', registrar_gasto: 'Gasto', registrar_recebimento: 'Recebimento',
  registrar_vale: 'Vale', registrar_dinheiro_carlos: 'Suprimento', conferir_caixa_van: 'Conferi o caixa', anexar_foto_gasto: 'Foto do cupom',
  registrar_pedido_equipe: 'Pedido da equipe', editar_pedido_equipe: 'Edição de pedido', apagar_pedido_equipe: 'Pedido apagado', reforcar_pedido_equipe: 'Também precisa', registrar_rotina: 'Rotina', bater_ponto: 'Ponto', pedir_zona_azul: 'Zona azul', anotar_pet: 'Anotação do pet', anexar_foto_atendimento: 'Foto da observação', enviar_observacao: 'Observação',
}

/**
 * Ações que o banco não aceitou: ficam no celular até a equipe tentar de novo ou descartar
 * (descartar pede confirmação; é o único jeito de apagar sem o banco confirmar).
 */
export default function NaoAceitas({ acoes, funcoes }: { acoes: Acao[]; funcoes?: string[] }) {
  const [confirmando, setConfirmando] = useState<string | null>(null)
  const lista = acoes.filter((a) => a.situacao === 'erro' && (!funcoes || funcoes.includes(a.funcao)))
  if (lista.length === 0) return null
  const fila = filaDaVan()
  return (
    <section aria-label="Não aceitas" className="rounded-xl border-2 border-erro bg-white p-3 flex flex-col gap-2">
      <p className="font-bold text-erro">{lista.length === 1 ? '1 ação não foi aceita' : `${lista.length} ações não foram aceitas`}</p>
      {lista.map((a) => (
        <div key={a.id} className="flex flex-col gap-1 border-t border-borda pt-2">
          <p className="text-sm"><strong>{NOME[a.funcao] ?? 'Ação'}:</strong> {a.erro}</p>
          <div className="flex gap-2">
            <button type="button" className="min-h-11 px-3 rounded-lg border border-escuro font-bold"
              onClick={() => { setConfirmando(null); void fila?.tentarDeNovo(a.id).then(() => fila.processar()) }}>
              Tentar de novo
            </button>
            {confirmando === a.id ? (
              <button type="button" className="min-h-11 px-3 rounded-lg bg-erro text-white font-bold"
                onClick={() => { setConfirmando(null); void fila?.descartar(a.id) }}>
                Confirmar descarte
              </button>
            ) : (
              <button type="button" className="min-h-11 px-3 rounded-lg border border-erro text-erro font-bold"
                onClick={() => setConfirmando(a.id)}>
                Descartar
              </button>
            )}
          </div>
        </div>
      ))}
      <p className="text-xs text-suave">Fale com {oResponsavel()} antes de descartar.</p>
    </section>
  )
}
