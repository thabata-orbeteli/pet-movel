-- U94 (Tata 22/12) · Nome do pet pela raça
-- Pet com raça e nome genérico ("Pet 2", "Srd", "Cachorro", "Poodle", nome de raça do app ou do Pet Control)
-- passa a se chamar pelo nome curto da raça (sem o parêntese). Nome de verdade nunca muda.
-- Regra igual à da tela (web/src/lib/pets.ts: nomeGenerico / nomeCurtoRaca). Só regras, nenhum nome real aqui.

create or replace function priv.nome_curto_raca(p text) returns text
language sql immutable set search_path = '' as $$
  select btrim(regexp_replace(coalesce(p, ''), '\s*\(.*\)\s*$', ''))
$$;
revoke all on function priv.nome_curto_raca(text) from public;

create or replace function priv.nome_pet_generico(p_nome text, p_empresa uuid) returns boolean
language sql stable set search_path = '' as $$
  with n as (select priv.sem_acento_minusculo(p_nome) as v)
  select n.v = ''
      or n.v ~ '^pet ?[0-9]*$'
      or n.v = any (array['srd', 'sem raca definida', 'cao', 'cachorro', 'gato',
                          'spitz', 'spitz alemao', 'poodle', 'schnauzer', 'schinauzer', 'akita', 'ponsky', 'pomsky'])
      or exists (
        select 1 from public.raca r
         where r.empresa_id = p_empresa
           and (n.v = priv.sem_acento_minusculo(r.nome)
             or n.v = priv.sem_acento_minusculo(priv.nome_curto_raca(r.nome))
             or n.v = any (select priv.sem_acento_minusculo(x)
                             from unnest(string_to_array(substring(r.nome from '\((.*)\)'), ',')) x)))
    from n
$$;
revoke all on function priv.nome_pet_generico(text, uuid) from public;

do $$
declare v_qtd int;
begin
  update public.pet p
     set nome = priv.nome_curto_raca(r.nome)
    from public.raca r
   where r.id = p.raca_id
     and r.empresa_id = p.empresa_id
     and priv.nome_pet_generico(p.nome, p.empresa_id)
     and p.nome is distinct from priv.nome_curto_raca(r.nome)
     and priv.sem_acento_minusculo(priv.nome_curto_raca(r.nome)) not in ('', 'srd');  -- SRD não vira nome
  get diagnostics v_qtd = row_count;
  raise notice 'U94: % pet(s) renomeado(s) pelo nome da raça', v_qtd;
end $$;
