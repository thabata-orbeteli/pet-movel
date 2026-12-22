-- U91 · Pelagem padrão por raça (Thábata 22/12)
-- A pelagem do pet vira lista de 6 opções: Curta, Longa, Dupla, Encaracolada, Dura e Sem pelo. Cada raça sugere a sua.
-- pet.pelagem continua texto: o que não casa com a lista fica como está, para o Carlos conferir no dia a dia.
-- O texto antigo de cada pet fica no histórico de alterações (log_alteracao).

alter table public.raca add column pelagem_padrao text
  constraint raca_pelagem_padrao_ck check (pelagem_padrao in ('Curta', 'Longa', 'Dupla', 'Encaracolada', 'Dura', 'Sem pelo'));
comment on column public.raca.pelagem_padrao is 'Pelagem sugerida ao escolher a raça no cadastro do pet; nula = definir no pet (SRD).';

-- 1) pelagem de cada raça da lista (docs/racas.md), em todas as empresas
with p(especie, nome, pelagem) as (values
  ('Cão', 'Boston Terrier', 'Curta'),
  ('Cão', 'Buldogue Francês (Bulldog Francês)', 'Curta'),
  ('Cão', 'Bull Terrier Miniatura', 'Curta'),
  ('Cão', 'Chihuahua', 'Curta'),
  ('Cão', 'Dachshund (Teckel, Salsicha)', 'Curta'),
  ('Cão', 'Dachshund Miniatura', 'Curta'),
  ('Cão', 'Jack Russell Terrier', 'Curta'),
  ('Cão', 'Pequeno Lebrel Italiano (Galgo Italiano)', 'Curta'),
  ('Cão', 'Pinscher Miniatura (Pinscher)', 'Curta'),
  ('Cão', 'Pug', 'Curta'),
  ('Cão', 'Terrier Brasileiro (Fox Paulistinha)', 'Curta'),
  ('Cão', 'American Bully', 'Curta'),
  ('Cão', 'American Staffordshire Terrier', 'Curta'),
  ('Cão', 'Basset Hound', 'Curta'),
  ('Cão', 'Beagle', 'Curta'),
  ('Cão', 'Buldogue Inglês (Bulldog Inglês)', 'Curta'),
  ('Cão', 'Bull Terrier', 'Curta'),
  ('Cão', 'Shar Pei', 'Curta'),
  ('Cão', 'Staffordshire Bull Terrier', 'Curta'),
  ('Cão', 'Whippet', 'Curta'),
  ('Cão', 'Boxer', 'Curta'),
  ('Cão', 'Buldogue Campeiro (Bulldog Campeiro)', 'Curta'),
  ('Cão', 'Bullmastiff', 'Curta'),
  ('Cão', 'Cane Corso', 'Curta'),
  ('Cão', 'Collie Pelo Curto', 'Curta'),
  ('Cão', 'Dobermann', 'Curta'),
  ('Cão', 'Dogo Argentino', 'Curta'),
  ('Cão', 'Dogue Alemão (Dog Alemão)', 'Curta'),
  ('Cão', 'Dogue de Bordeaux', 'Curta'),
  ('Cão', 'Dálmata', 'Curta'),
  ('Cão', 'Fila Brasileiro', 'Curta'),
  ('Cão', 'Mastim Inglês (Mastiff)', 'Curta'),
  ('Cão', 'Mastim Napolitano', 'Curta'),
  ('Cão', 'Pit Bull (American Pit Bull Terrier)', 'Curta'),
  ('Cão', 'Rhodesian Ridgeback', 'Curta'),
  ('Cão', 'Rottweiler', 'Curta'),
  ('Cão', 'Weimaraner', 'Curta'),
  ('Cão', 'Bichon Havanês', 'Longa'),
  ('Cão', 'Cavalier King Charles Spaniel', 'Longa'),
  ('Cão', 'Coton de Tulear', 'Longa'),
  ('Cão', 'Lhasa Apso', 'Longa'),
  ('Cão', 'Maltês', 'Longa'),
  ('Cão', 'Papillon', 'Longa'),
  ('Cão', 'Pequinês', 'Longa'),
  ('Cão', 'Shih Tzu', 'Longa'),
  ('Cão', 'Yorkshire Terrier', 'Longa'),
  ('Cão', 'Cocker Spaniel Americano', 'Longa'),
  ('Cão', 'Cocker Spaniel Inglês', 'Longa'),
  ('Cão', 'Springer Spaniel Inglês', 'Longa'),
  ('Cão', 'Collie Pelo Longo', 'Longa'),
  ('Cão', 'Pomsky (mestiço Husky × Spitz)', 'Dupla'),
  ('Cão', 'Spitz Alemão Anão (Lulu da Pomerânia)', 'Dupla'),
  ('Cão', 'Spitz Alemão Pequeno', 'Dupla'),
  ('Cão', 'Spitz Alemão Médio', 'Dupla'),
  ('Cão', 'Spitz Alemão Grande', 'Dupla'),
  ('Cão', 'Spitz Alemão Lobo (Keeshond)', 'Dupla'),
  ('Cão', 'Spitz Japonês', 'Dupla'),
  ('Cão', 'Border Collie', 'Dupla'),
  ('Cão', 'Chow Chow', 'Dupla'),
  ('Cão', 'Husky Siberiano', 'Dupla'),
  ('Cão', 'Pastor Australiano', 'Dupla'),
  ('Cão', 'Pastor de Shetland (Sheltie)', 'Dupla'),
  ('Cão', 'Samoieda (Samoyed)', 'Dupla'),
  ('Cão', 'Shiba Inu', 'Dupla'),
  ('Cão', 'Welsh Corgi Cardigan', 'Dupla'),
  ('Cão', 'Welsh Corgi Pembroke (Corgi)', 'Dupla'),
  ('Cão', 'Akita Americano', 'Dupla'),
  ('Cão', 'Akita Inu', 'Dupla'),
  ('Cão', 'Boiadeiro Bernês (Bernese)', 'Dupla'),
  ('Cão', 'Golden Retriever', 'Dupla'),
  ('Cão', 'Labrador Retriever', 'Dupla'),
  ('Cão', 'Leonberger', 'Dupla'),
  ('Cão', 'Malamute do Alasca', 'Dupla'),
  ('Cão', 'Pastor Alemão', 'Dupla'),
  ('Cão', 'Pastor Belga', 'Dupla'),
  ('Cão', 'Pastor Branco Suíço', 'Dupla'),
  ('Cão', 'São Bernardo', 'Dupla'),
  ('Cão', 'Terra Nova', 'Dupla'),
  ('Cão', 'Bichon Frisé', 'Encaracolada'),
  ('Cão', 'Poodle Toy (Micro)', 'Encaracolada'),
  ('Cão', 'Poodle Anão (Mini)', 'Encaracolada'),
  ('Cão', 'Poodle Médio', 'Encaracolada'),
  ('Cão', 'Poodle Gigante (Standard)', 'Encaracolada'),
  ('Cão', 'Cão d''Água Português', 'Encaracolada'),
  ('Cão', 'Border Terrier', 'Dura'),
  ('Cão', 'Cairn Terrier', 'Dura'),
  ('Cão', 'Fox Terrier', 'Dura'),
  ('Cão', 'Griffon de Bruxelas', 'Dura'),
  ('Cão', 'Schnauzer Miniatura', 'Dura'),
  ('Cão', 'Schnauzer Standard (Médio)', 'Dura'),
  ('Cão', 'Schnauzer Gigante', 'Dura'),
  ('Cão', 'Scottish Terrier', 'Dura'),
  ('Cão', 'West Highland White Terrier', 'Dura'),
  ('Cão', 'Airedale Terrier', 'Dura'),
  ('Cão', 'Cão de Crista Chinês', 'Sem pelo'),
  ('Gato', 'Abissínio', 'Curta'),
  ('Gato', 'Azul Russo', 'Curta'),
  ('Gato', 'Bengal', 'Curta'),
  ('Gato', 'British Shorthair (Britânico de Pelo Curto)', 'Curta'),
  ('Gato', 'Exótico de Pelo Curto (Exótico)', 'Curta'),
  ('Gato', 'Savannah', 'Curta'),
  ('Gato', 'Scottish Fold', 'Curta'),
  ('Gato', 'Siamês', 'Curta'),
  ('Gato', 'Angorá Turco (Angorá)', 'Longa'),
  ('Gato', 'Himalaia', 'Longa'),
  ('Gato', 'Maine Coon', 'Longa'),
  ('Gato', 'Norueguês da Floresta', 'Longa'),
  ('Gato', 'Persa', 'Longa'),
  ('Gato', 'Ragdoll', 'Longa'),
  ('Gato', 'Sagrado da Birmânia', 'Longa'),
  ('Gato', 'Sphynx (sem pelo)', 'Sem pelo')
)
update public.raca r set pelagem_padrao = p.pelagem
from p, public.especie es
where es.id = r.especie_id and es.nome = p.especie and r.nome = p.nome;

-- 2) texto livre antigo → opção da lista; nulo quando não casa
create function priv.pelagem_da_lista(p_texto text) returns text
language sql immutable set search_path = '' as $$
  select case
    when t ~ '^curt(o|a|os|as|inho|inha)$' then 'Curta'
    when t ~ '^(long(o|a|os|as)|comprid(o|a|os|as))$' then 'Longa'
    when t ~ '^dupl(o|a)$' then 'Dupla'
    when t ~ '^encaracolad(o|a|os|as)$' then 'Encaracolada'
    when t ~ '^dur(o|a|os|as)$' then 'Dura'
    when t = 'sem pelo' then 'Sem pelo'
  end
  from (select case when b = 'sem pelo' then b else regexp_replace(b, '^(pelagem|pelos?) +', '') end as t
        from (select btrim(lower(p_texto), ' .') as b) x) y
$$;
revoke execute on function priv.pelagem_da_lista(text) from public, anon, authenticated;

-- 3) pets com raça que tem pelagem padrão: recebem a da raça, no lugar do texto antigo (Thábata 22/12)
update public.pet p set pelagem = r.pelagem_padrao
from public.raca r
where r.id = p.raca_id and r.pelagem_padrao is not null and p.pelagem is distinct from r.pelagem_padrao;

-- 4) os outros (sem raça, SRD): só o texto que casa com a lista
update public.pet p set pelagem = priv.pelagem_da_lista(p.pelagem)
where priv.pelagem_da_lista(p.pelagem) is not null and p.pelagem is distinct from priv.pelagem_da_lista(p.pelagem)
  and not exists (select 1 from public.raca r where r.id = p.raca_id and r.pelagem_padrao is not null);
