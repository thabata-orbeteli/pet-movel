# Revisão do app como um todo (U123, 23/12/2026)

Lista para a Thábata aprovar por pacote; aplicar só o que ela aprovar. Prévia visual nos arquivos do projeto: `propostas/olhar-o-app.html`. Conferido com dados fictícios num banco local; 1 a 4 foram reproduzidos, 5, 6, 8 e 9 vêm da leitura do código.

## Pacote 1: o que engana ou custa dinheiro
1. "Não vem" no cadastro não tira da escala, e a diária conta: `gravarDisponibilidade` (dados/prestadores.ts) só grava `disponibilidade`; a escala usa `marcar_nao_vem`. Usar a mesma função; dia passado só pela Agenda.
2. Desativar prestador deixa a escala futura: Agenda mostra "Ninguém" (`carregarDia` só lê ativos), Escala mostra o nome. Tirar dos dias depois de hoje e dizer quais vans ficaram sem ninguém.
3. Cor do link vence `text-white`/`botao-principal` (regra `a` fora de camada em index.css): abas da van e botões amarelos ilegíveis. Pronto na branch `previa/olhar-o-app` (testes do front passam); muda também os nomes em Clientes e Prestadores para preto.
4. Avisos que não fecham sozinhos: `sem_preco` depois de `ajustar_valor_item`; `escala_diferente` depois de `salvar_escala` (segue em `van_avisou_diferenca` no Pagamento semanal).
5. `assinarDiaVan` (dados/van.ts) não ouve a tabela `escala` (conferir a RLS e a publicação do Realtime).

## Pacote 2: números que não batem
6. Pendências: Agenda = pedidos + mensais na vez; Painel Dia = só pedidos; Painel Semana = separados.
7. `vagasDaSemana` (lib/painel.ts) não marca feriado nacional ou estadual: 25/12 sai como o dia mais vazio.
8. `carregarSemana` (dados/planejamento.ts) ignora `endereco_id`/`endereco_avulso`; `carregarDia` usa.
9. Caixa das vans, Pedidos da equipe e Pendências não atualizam sozinhos (não apagar o que está sendo digitado).

## Pacote 3: mesmo padrão
10. Escala (seg a sáb, ‹ ›) × Pagamento e Ponto (dom a sáb, ← →): um seletor, com a semana levada entre as abas. Sem mudar as contas.
11. `AvisosDoAssunto`: agrupar por assunto, com o link que resolve.
12. Cores fora do tema em FaturaCartao, ExtratoBanco, Despesas, ContasPagar, Contabilidade, CadastrosContas, EditarCompraCartao, PagamentosContador e PrestadorEditar; ordem título, abas, avisos.
13. Textos antigos: `confirmar_retirada` e `gerar_recibo_distribuicao` citam "Cadastros"; VisaoDia e Planejamento citam "(Preços)" para o tempo do serviço (é em Empresa).
14. Raças e Comissões repetem o rótulo em cada linha: virar tabela.
15. Van: borda preta de 2 px (VanCaixa, VanPonto, VanPedidos, VanRotina, FotosRecado, FotoCupom) e emojis nos botões.
