-- 0004 · Decisões de 02/12: endereço do condomínio e do cliente, "quem é" e
--        principal de leva e busca no contato, comissões padrão do pet em tabela
--        própria e mês financeiro.

-- ---------------------------------------------------------------- condomínio: endereço completo
-- "endereco" era texto livre; vira "rua" (sem perda de dado) e ganha CEP, número e bairro.
alter table public.condominio rename column endereco to rua;
alter table public.condominio
  add column cep                text check (cep ~ '^[0-9]{8}$'),   -- só dígitos: 09750000
  add column numero             text,
  add column bairro             text,
  add column completar_endereco boolean not null default false;   -- migrado sem CEP
alter table public.condominio
  add constraint condominio_cep_obrigatorio check (cep is not null or completar_endereco);

-- ---------------------------------------------------------------- cliente: rua, número e CEP
-- Endereço próprio só vale para cliente de casa; em condomínio o endereço vem do condomínio.
-- CEP obrigatório para cliente novo. Migrado sem CEP fica com completar_endereco = true.
-- PROVISÓRIA (D-003): cliente de condomínio dispensa CEP próprio (usa o do condomínio).
alter table public.cliente rename column endereco to rua;
alter table public.cliente
  add column numero             text,
  add column completar_endereco boolean not null default false;
alter table public.cliente
  add constraint cliente_cep_formato check (cep ~ '^[0-9]{8}$'),
  add constraint cliente_cep_obrigatorio
    check (cep is not null or condominio_id is not null or completar_endereco);

-- Marca "completar endereço": só scripts de migração (sem usuário logado) podem ligar;
-- pela API ninguém liga nem religa. Ao receber CEP (ou condomínio), a marca sai sozinha.
create function priv.marca_completar_endereco() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_tem_endereco boolean;
begin
  v_tem_endereco := (to_jsonb(new) ->> 'cep') is not null
                 or (to_jsonb(new) ->> 'condominio_id') is not null;
  if new.completar_endereco and v_tem_endereco then
    new.completar_endereco := false;
  elsif new.completar_endereco and auth.uid() is not null
        and (tg_op = 'INSERT' or not old.completar_endereco) then
    raise exception 'CEP obrigatório' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger trg_cliente_endereco before insert or update on public.cliente
  for each row execute function priv.marca_completar_endereco();
create trigger trg_condominio_endereco before insert or update on public.condominio
  for each row execute function priv.marca_completar_endereco();

-- ---------------------------------------------------------------- contato: "quem é" e principal de leva e busca
create type public.quem_e as enum ('dono', 'familiar', 'funcionaria', 'portaria', 'outro');

alter table public.contato
  add column quem_e               public.quem_e,      -- nulo = não informado (contatos importados)
  add column principal_leva_busca boolean not null default false;
alter table public.contato
  add constraint contato_principal_leva_busca_check check (not principal_leva_busca or leva_busca);
create unique index contato_principal_leva_busca_uq on public.contato (cliente_id) where principal_leva_busca;

-- ---------------------------------------------------------------- pet: comissões marcadas por padrão
-- Substitui pet.comissoes_padrao (uuid[]) por tabela com chave estrangeira.
-- Só o admin lê; a função de finalizar (etapa 3) usa por dentro.
create table public.pet_comissao_padrao (
  id                uuid primary key default gen_random_uuid(),
  empresa_id        uuid not null default priv.empresa_id() references public.empresa(id),
  pet_id            uuid not null references public.pet(id) on delete cascade,
  tipo_comissao_id  uuid not null references public.tipo_comissao(id),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (pet_id, tipo_comissao_id)
);
create index pet_comissao_padrao_tipo_idx on public.pet_comissao_padrao (tipo_comissao_id);

insert into public.pet_comissao_padrao (empresa_id, pet_id, tipo_comissao_id)
select distinct p.empresa_id, p.id, t.id
from public.pet p
cross join lateral unnest(p.comissoes_padrao) as u(tipo_id)
join public.tipo_comissao t on t.id = u.tipo_id and t.empresa_id = p.empresa_id
on conflict do nothing;

alter table public.pet drop column comissoes_padrao;

select priv.preparar_tabela('public.pet_comissao_padrao');
select priv.politica_admin('public.pet_comissao_padrao');

-- ---------------------------------------------------------------- mês financeiro
-- Mês do calendário (sempre o dia 1). Fechado = não aceita mais lançamentos (regras na etapa 4).
create type public.situacao_mes as enum ('aberto', 'fechado');

create table public.mes_financeiro (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null default priv.empresa_id() references public.empresa(id),
  mes         date not null check (extract(day from mes) = 1),
  situacao    public.situacao_mes not null default 'aberto',
  fechado_em  timestamptz,
  fechado_por uuid,                          -- auth.uid() de quem fechou
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (empresa_id, mes),
  check ((situacao = 'fechado') = (fechado_em is not null))
);

-- Faturamento de referência por van, digitado pelo Carlos no primeiro mês para ratear o DAS.
-- Fica no mês CUJO DAS É RATEADO (substitui o faturamento do mês anterior, que ainda não existe no sistema).
create table public.mes_financeiro_van (
  id                      uuid primary key default gen_random_uuid(),
  empresa_id              uuid not null default priv.empresa_id() references public.empresa(id),
  mes_financeiro_id       uuid not null references public.mes_financeiro(id) on delete cascade,
  van_id                  uuid not null references public.van(id),
  faturamento_referencia  numeric(12,2) not null check (faturamento_referencia >= 0),
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),
  unique (mes_financeiro_id, van_id)
);

select priv.preparar_tabela('public.mes_financeiro');
select priv.politica_admin('public.mes_financeiro');
select priv.preparar_tabela('public.mes_financeiro_van');
select priv.politica_admin('public.mes_financeiro_van');

revoke all on public.pet_comissao_padrao, public.mes_financeiro, public.mes_financeiro_van from anon;
