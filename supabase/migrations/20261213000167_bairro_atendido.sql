-- 0167 · U53 · Bairros atendidos: além dos clientes ativos, os condomínios cadastrados e os bairros cadastrados à mão.
-- A lista continua montada na tela (web/src/lib/areas.ts); aqui só a tabela dos cadastrados à mão (só o admin).

-- Bairro/cidade sem acento, maiúsculas nem espaços extras (mesma regra de chaveArea no front).
-- replace() letra a letra: o banco local dos testes não é UTF-8 e translate() com acento quebra lá.
create or replace function priv.sem_acento_minusculo(p text) returns text
language sql immutable set search_path = '' as $$
  select btrim(regexp_replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(lower(coalesce(p, '')), 'á', 'a'), 'à', 'a'), 'â', 'a'), 'ã', 'a'), 'ä', 'a'), 'é', 'e'), 'è', 'e'), 'ê', 'e'), 'ë', 'e'), 'í', 'i'), 'ì', 'i'), 'î', 'i'), 'ï', 'i'), 'ó', 'o'), 'ò', 'o'), 'ô', 'o'), 'õ', 'o'), 'ö', 'o'), 'ú', 'u'), 'ù', 'u'), 'û', 'u'), 'ü', 'u'), 'ç', 'c'), 'ñ', 'n'), '\s+', ' ', 'g'))
$$;
revoke all on function priv.sem_acento_minusculo(text) from public;

create table public.bairro_atendido (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null default priv.empresa_id() references public.empresa(id),
  bairro      text not null check (length(btrim(bairro)) between 1 and 80),
  cidade      text not null default '' check (length(cidade) <= 80),
  cep         text check (cep ~ '^[0-9]{8}$'),
  chave       text not null,                -- preenchida pelo gatilho (bairro|cidade normalizados)
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (empresa_id, chave)
);
comment on table public.bairro_atendido is
  'Bairro atendido cadastrado à mão (U53). A lista da tela junta clientes ativos, condomínios e estes.';

create or replace function priv.bairro_atendido_chave() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.bairro := btrim(regexp_replace(new.bairro, '\s+', ' ', 'g'));
  new.cidade := btrim(regexp_replace(coalesce(new.cidade, ''), '\s+', ' ', 'g'));
  new.chave := priv.sem_acento_minusculo(new.bairro) || '|' || priv.sem_acento_minusculo(new.cidade);
  return new;
end $$;
revoke all on function priv.bairro_atendido_chave() from public;
create trigger bairro_atendido_chave before insert or update on public.bairro_atendido
  for each row execute function priv.bairro_atendido_chave();

select priv.preparar_tabela('public.bairro_atendido'::regclass);
select priv.politica_admin('public.bairro_atendido'::regclass);

-- fase de testes: cadastro (não é lançamento)
insert into priv.modo_teste_tipo (tabela, rotulo, ordem, lancamento, no_menu, descricao) values
('bairro_atendido', 'Bairro atendido (cadastrado à mão)', 19, false, true,
  $d$t.bairro || case when t.cidade <> '' then ' · ' || t.cidade else '' end$d$);
