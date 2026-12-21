-- Tata 21/12: o limite de pets por van por dia passa de 10 para 15 (continua editável em Cadastros › Empresa).
alter table public.empresa alter column limite_pets_van set default 15;
update public.empresa set limite_pets_van = 15 where limite_pets_van = 10;
