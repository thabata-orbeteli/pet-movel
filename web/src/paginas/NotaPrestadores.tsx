import AbasPrestadores from '../componentes/AbasPrestadores'
import NotaDoMesPrestadores from '../componentes/NotaDoMesPrestadores'

/** Nota do mês dos prestadores, em aba própria (Tata 30/12; antes no fim de Prestadores). */
export default function NotaPrestadores() {
  return (
    <main className="p-4 sm:p-6 flex flex-col gap-4 max-w-3xl w-full mx-auto">
      <h1 className="font-titulo font-bold text-3xl uppercase">Nota do mês</h1>
      <AbasPrestadores />
      <NotaDoMesPrestadores />
    </main>
  )
}
