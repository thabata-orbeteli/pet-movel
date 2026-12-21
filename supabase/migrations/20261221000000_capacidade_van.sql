-- U82 (Tata 21/12): limite de pets por van por dia e peso de cada serviço na capacidade.
-- Cada pet conta 1 (o banho) + o peso dos serviços: tosa da raça, trimming e stripping +1; desembolo +0,6; os demais 0.
-- O app só sugere (encaixe em Pendências/avulso e aviso "Van 2: 11 de 10" na Agenda); nada é bloqueado no banco.

alter table public.empresa add column limite_pets_van smallint not null default 10
  check (limite_pets_van between 1 and 50);

alter table public.servico add column peso_capacidade numeric(3,1) not null default 0
  check (peso_capacidade between 0 and 5);

update public.servico set peso_capacidade = 1
 where lower(nome) in ('tosa da raça', 'tosa da raca', 'trimming', 'stripping');
update public.servico set peso_capacidade = 0.6
 where lower(nome) = 'desembolo';
