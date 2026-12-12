-- 0142 · Serviços novos: Desembolo e Corte de unhas (Thábata 11/12)
-- Só acrescenta, sem preço (o Carlos preenche na tela de Preços) e sem comissão ligada.
-- Nome que já existe fica como está.
insert into public.servico (empresa_id, nome, ordem)
select e.id, s.nome, s.ordem
from public.empresa e, (values ('Desembolo', 6), ('Corte de unhas', 7)) s(nome, ordem)
on conflict (empresa_id, nome) do nothing;
