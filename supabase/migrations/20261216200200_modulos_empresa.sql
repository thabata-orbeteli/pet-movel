-- 200200 · Módulos ligáveis por empresa (Thábata 16/12, item 9): o núcleo (agenda, clientes, app da van, caixa,
-- cobrança e pagamento da equipe) fica sempre ligado; os demais ligam e desligam em Cadastros › Empresa.
-- Desligado só some do menu: nada é apagado e o banco continua aceitando tudo. A Studio Pet Móvel fica com tudo.
--   financeiro     = Despesas, Contas a pagar, Previsão, fatura do cartão e extrato do banco
--   email          = E-mail dentro do app
--   ponto          = ponto por hora (aba Ponto da van)
--   pedidos_rotina = Pedidos da equipe e Rotina da van
alter table public.empresa add column modulos text[] not null default '{financeiro,email,ponto,pedidos_rotina}'
  check (modulos <@ '{financeiro,email,ponto,pedidos_rotina}'::text[]);
comment on column public.empresa.modulos is
  'Módulos ligados (financeiro, email, ponto, pedidos_rotina). O núcleo não entra aqui: está sempre ligado.';
