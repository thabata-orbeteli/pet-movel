-- Tipo do parceiro (Thábata 20/12): "Petlove é comissão, Adriano é só para gerar o relatório; deixa para preencher o
-- tipo de cada um".
-- - comissao: paga comissão ao Studio. Aparece em "Lançar comissão" (Equipe › Parceiros) e na lista Parceiro da
--   receita avulsa (Despesas).
-- - clientes: só para o relatório de clientes do parceiro (Relatórios › Clientes Adriano). Aparece só lá.
-- Os que já existem: quem tem cliente marcado vira "clientes"; o resto, "comissao".
alter table public.parceiro
  add column tipo text not null default 'comissao' check (tipo in ('comissao', 'clientes'));
comment on column public.parceiro.tipo is 'comissao = paga comissão (receita); clientes = só relatório de clientes do parceiro.';
update public.parceiro p set tipo = 'clientes'
where exists (select 1 from public.cliente_parceiro cp where cp.parceiro_id = p.id)
  and not exists (select 1 from public.lancamento_financeiro l where l.parceiro_id = p.id);
