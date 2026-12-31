import { BrowserRouter, Navigate, Route, Routes } from 'react-router'
import { ProvedorSessao } from './auth/sessao'
import { Inicio, LayoutAdmin, LayoutVan, Protegida } from './layout/Layouts'
import AEncaixar from './paginas/AEncaixar'
import ClienteEditar from './paginas/ClienteEditar'
import Acessos from './paginas/Acessos'
import Email from './paginas/Email'
import { CategoriasGasto, Empresa, VansRegiao } from './paginas/Cadastros'
import FaseTestes from './paginas/FaseTestes'
import PontoAdmin from './paginas/PontoAdmin'
import Despesas from './paginas/Despesas'
import Contabilidade from './paginas/Contabilidade'
import Contador from './paginas/Contador'
import RetiradaSocios from './paginas/RetiradaSocios'
import RedirecionaTela from './componentes/RedirecionaTela'
import Relatorios, { MetasAntiga } from './paginas/Relatorios'
import Painel from './paginas/Painel'
import CaixasDoDia from './paginas/CaixasDoDia'
import CobrarClientes from './paginas/CobrarClientes'
import FaturaCliente from './paginas/FaturaCliente'
import FaturaPublica from './paginas/FaturaPublica'
import Clientes from './paginas/Clientes'
import Lembretes from './paginas/Lembretes'
import Planejamento from './paginas/Planejamento'
import PlanejamentoSemana from './paginas/PlanejamentoSemana'
import Precos from './paginas/Precos'
import Racas from './paginas/Racas'
import Comissoes from './paginas/Comissoes'
import PrestadorEditar from './paginas/PrestadorEditar'
import PagamentoSemanal from './paginas/PagamentoSemanal'
import Prestadores from './paginas/Prestadores'
import Reservas from './paginas/Reservas'
import EscalaPrestadores from './paginas/EscalaPrestadores'
import NotaPrestadores from './paginas/NotaPrestadores'
import VanCaixa from './paginas/VanCaixa'
import VanDia from './paginas/VanDia'
import VanPonto from './paginas/VanPonto'
import VanPedidos from './paginas/VanPedidos'
import VanDocumento from './paginas/VanDocumento'
import VanRotina from './paginas/VanRotina'
import PedidosEquipe from './paginas/PedidosEquipe'
import OutrasReceitas from './paginas/OutrasReceitas'
import Parceiros from './paginas/Parceiros'
import Entrar from './paginas/Entrar'
import AbrirBackup from './paginas/AbrirBackup'
import SoCobranca from './paginas/SoCobranca'
import { ehEnderecoCobranca } from './lib/fatura'

export function Rotas() {
  return (
    <Routes>
      <Route path="/" element={<Inicio />} />
      <Route path="/entrar" element={<Entrar />} />
      <Route path="/f/:token" element={<FaturaPublica />} />
      <Route path="/abrir-backup" element={<AbrirBackup />} />
      <Route element={<Protegida perfil="admin" />}>
        <Route element={<LayoutAdmin />}>
          <Route path="/admin" element={<Planejamento />} />
          <Route path="/admin/painel" element={<Painel />} />
          <Route path="/admin/semana" element={<PlanejamentoSemana />} />
          <Route path="/admin/encaixar" element={<AEncaixar />} />
          <Route path="/admin/caixas" element={<CaixasDoDia />} />
          <Route path="/admin/pedidos" element={<PedidosEquipe />} />
          <Route path="/admin/cobrar" element={<CobrarClientes />} />
          <Route path="/admin/fechamento" element={<RedirecionaTela para="/admin/cobrar" />} />
          <Route path="/admin/faturas/:id" element={<FaturaCliente />} />
          <Route path="/admin/cobrancas" element={<RedirecionaTela para="/admin/cobrar" mais={{ enviar: '1' }} />} />
          <Route path="/admin/ponto" element={<PontoAdmin />} />
          <Route path="/admin/prestadores/ponto" element={<PontoAdmin />} />
          <Route path="/admin/despesas" element={<Despesas />} />
          <Route path="/admin/receitas" element={<OutrasReceitas />} />
          <Route path="/admin/contas-a-pagar" element={<Navigate to="/admin/despesas?aba=a-pagar" replace />} />
          <Route path="/admin/contabilidade" element={<Contabilidade />} />
          <Route path="/admin/contador" element={<Contador />} />
          <Route path="/admin/retirada" element={<RetiradaSocios />} />
          <Route path="/admin/metas" element={<MetasAntiga />} />
          <Route path="/admin/giro" element={<RedirecionaTela para="/admin/relatorios" mais={{ aba: 'dinheiro', ver: 'giro' }} />} />
          <Route path="/admin/fatura-cartao" element={<Navigate to="/admin/contabilidade?aba=cartao" replace />} />
          <Route path="/admin/extrato-banco" element={<Navigate to="/admin/contabilidade?aba=extrato" replace />} />
          <Route path="/admin/relatorios" element={<Relatorios />} />
          <Route path="/admin/lembretes" element={<Lembretes />} />
          <Route path="/admin/clientes" element={<Clientes />} />
          <Route path="/admin/clientes/novo" element={<ClienteEditar />} />
          <Route path="/admin/clientes/:id" element={<ClienteEditar />} />
          <Route path="/admin/condominios" element={<RedirecionaTela para="/admin/vans-regiao" mais={{ aba: 'condominios' }} />} />
          <Route path="/admin/precos" element={<Precos />} />
          <Route path="/admin/racas" element={<Racas />} />
          <Route path="/admin/comissoes" element={<Comissoes />} />
          <Route path="/admin/empresa" element={<Empresa />} />
          <Route path="/admin/vans-regiao" element={<VansRegiao />} />
          <Route path="/admin/categorias" element={<CategoriasGasto />} />
          <Route path="/admin/cadastros" element={<RedirecionaTela para="/admin/empresa" />} />
          <Route path="/admin/fase-de-testes" element={<FaseTestes />} />
          <Route path="/admin/acessos" element={<Acessos />} />
          <Route path="/admin/email" element={<Email />} />
          <Route path="/admin/prestadores" element={<Prestadores />} />
          <Route path="/admin/prestadores/novo" element={<PrestadorEditar />} />
          <Route path="/admin/prestadores/pagamento" element={<PagamentoSemanal />} />
          <Route path="/admin/prestadores/escala" element={<EscalaPrestadores />} />
          <Route path="/admin/prestadores/nota" element={<NotaPrestadores />} />
          <Route path="/admin/prestadores/reservas" element={<Reservas />} />
          <Route path="/admin/parceiros" element={<Parceiros />} />
          <Route path="/admin/prestadores/:id" element={<PrestadorEditar />} />
        </Route>
      </Route>
      <Route element={<Protegida perfil="van" />}>
        <Route element={<LayoutVan />}>
          <Route path="/van" element={<VanDia />} />
          <Route path="/van/caixa" element={<VanCaixa />} />
          <Route path="/van/ponto" element={<VanPonto />} />
          <Route path="/van/pedidos" element={<VanPedidos />} />
          <Route path="/van/rotina" element={<VanRotina />} />
          <Route path="/van/documento" element={<VanDocumento />} />
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}

/** Tata 22/12: no endereço de cobrança só abre a fatura do link; o resto mostra uma página neutra (sem login). */
export function RotasCobranca() {
  return (
    <Routes>
      <Route path="/f/:token" element={<FaturaPublica />} />
      <Route path="*" element={<SoCobranca />} />
    </Routes>
  )
}

export default function App() {
  if (ehEnderecoCobranca(window.location.host)) {
    return (
      <BrowserRouter>
        <RotasCobranca />
      </BrowserRouter>
    )
  }
  return (
    <ProvedorSessao>
      <BrowserRouter>
        <Rotas />
      </BrowserRouter>
    </ProvedorSessao>
  )
}
