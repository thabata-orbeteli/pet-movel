-- 0184 · U66 · Raças com nome oficial (CBKC/FCI para cães, FIFe/TICA para gatos) e pet idoso (Thábata 15/12)
-- 1) Renomeia as raças da lista inicial para o nome oficial, com o nome popular entre parênteses (a busca
--    da lista suspensa acha pelos dois). Os ids não mudam: preços de raça e pets continuam ligados.
-- 2) Inclui variações de tamanho (Poodle, Spitz Alemão, Schnauzer, Dachshund, Bull Terrier, Collie) e
--    raças comuns que faltavam, em todas as empresas (só cria o que não existe).
-- 3) Pets importados do Pet Control sem raça porque o nome não batia ganham a raça certa (só os que
--    continuam sem raça, ou seja, que ninguém mexeu depois). Poodle e Schnauzer ficam sem raça: o Pet
--    Control não diz o tamanho, a Thábata/Carlos escolhem pet a pet.
-- 4) pet.idoso: marcação manual; com nascimento, o app considera idoso a partir de 8 anos (lib/pets.ts).

-- 1) nomes oficiais
with troca(especie, antigo, novo) as (values
  ('Cão', 'Shih-tzu', 'Shih Tzu'),
  ('Cão', 'Spitz Alemão (Lulu da Pomerânia)', 'Spitz Alemão Anão (Lulu da Pomerânia)'),
  ('Cão', 'Poodle Toy / Micro', 'Poodle Toy (Micro)'),
  ('Cão', 'Poodle Standard (Gigante)', 'Poodle Gigante (Standard)'),
  ('Cão', 'Pinscher', 'Pinscher Miniatura (Pinscher)'),
  ('Cão', 'Bulldog Francês', 'Buldogue Francês (Bulldog Francês)'),
  ('Cão', 'Bulldog Inglês', 'Buldogue Inglês (Bulldog Inglês)'),
  ('Cão', 'Dachshund (Salsicha)', 'Dachshund (Teckel, Salsicha)'),
  ('Cão', 'Fox Paulistinha (Terrier Brasileiro)', 'Terrier Brasileiro (Fox Paulistinha)'),
  ('Cão', 'Schnauzer Standard', 'Schnauzer Standard (Médio)'),
  ('Cão', 'Cavalier King Charles', 'Cavalier King Charles Spaniel'),
  ('Cão', 'Cocker Americano', 'Cocker Spaniel Americano'),
  ('Cão', 'Pastor de Shetland', 'Pastor de Shetland (Sheltie)'),
  ('Cão', 'Corgi', 'Welsh Corgi Pembroke (Corgi)'),
  ('Cão', 'Staffordshire / American Bully', 'American Bully'),
  ('Cão', 'Shar-pei', 'Shar Pei'),
  ('Cão', 'Samoieda', 'Samoieda (Samoyed)'),
  ('Cão', 'Labrador', 'Labrador Retriever'),
  ('Cão', 'Akita', 'Akita Inu'),
  ('Cão', 'Doberman', 'Dobermann'),
  ('Cão', 'Pitbull', 'Pit Bull (American Pit Bull Terrier)'),
  ('Cão', 'Bernese', 'Boiadeiro Bernês (Bernese)'),
  ('Cão', 'Dogue Alemão', 'Dogue Alemão (Dog Alemão)'),
  ('Gato', 'SRD', 'SRD (sem raça definida)'),
  ('Gato', 'Angorá', 'Angorá Turco (Angorá)'),
  ('Gato', 'British Shorthair', 'British Shorthair (Britânico de Pelo Curto)'),
  ('Gato', 'Sphynx', 'Sphynx (sem pelo)')
)
update public.raca r set nome = t.novo
from troca t, public.especie es
where es.id = r.especie_id and es.nome = t.especie and r.nome = t.antigo
  and not exists (select 1 from public.raca x where x.empresa_id = r.empresa_id and x.especie_id = r.especie_id and x.nome = t.novo);

-- 2) raças e variações que faltavam (porte: P até ~10 kg, M 11–25 kg, G acima de 25 kg; nulo = definir no pet)
insert into public.raca (empresa_id, especie_id, nome, porte_padrao)
select es.empresa_id, es.id, n.nome, n.porte::public.porte
from (values
  ('Cão', 'Poodle Anão (Mini)', 'P'),
  ('Cão', 'Spitz Alemão Pequeno', 'P'),
  ('Cão', 'Spitz Alemão Médio', 'M'),
  ('Cão', 'Spitz Alemão Grande', 'M'),
  ('Cão', 'Spitz Alemão Lobo (Keeshond)', 'M'),
  ('Cão', 'Dachshund Miniatura', 'P'),
  ('Cão', 'Bull Terrier Miniatura', 'P'),
  ('Cão', 'Collie Pelo Longo', 'G'),
  ('Cão', 'Collie Pelo Curto', 'G'),
  ('Cão', 'Dogo Argentino', 'G'),
  ('Cão', 'Buldogue Campeiro (Bulldog Campeiro)', 'G'),
  ('Cão', 'Pomsky (mestiço Husky × Spitz)', null),
  ('Cão', 'Boston Terrier', 'P'),
  ('Cão', 'Bichon Havanês', 'P'),
  ('Cão', 'Spitz Japonês', 'P'),
  ('Cão', 'Griffon de Bruxelas', 'P'),
  ('Cão', 'Pequeno Lebrel Italiano (Galgo Italiano)', 'P'),
  ('Cão', 'Cão de Crista Chinês', 'P'),
  ('Cão', 'Fox Terrier', 'P'),
  ('Cão', 'Border Terrier', 'P'),
  ('Cão', 'Welsh Corgi Cardigan', 'M'),
  ('Cão', 'Springer Spaniel Inglês', 'M'),
  ('Cão', 'Pastor Australiano', 'M'),
  ('Cão', 'American Staffordshire Terrier', 'M'),
  ('Cão', 'Staffordshire Bull Terrier', 'M'),
  ('Cão', 'Cão d''Água Português', 'M'),
  ('Cão', 'Airedale Terrier', 'M'),
  ('Cão', 'Akita Americano', 'G'),
  ('Cão', 'Pastor Branco Suíço', 'G'),
  ('Cão', 'Mastim Inglês (Mastiff)', 'G'),
  ('Cão', 'Bullmastiff', 'G'),
  ('Cão', 'Mastim Napolitano', 'G'),
  ('Cão', 'Dogue de Bordeaux', 'G'),
  ('Cão', 'Rhodesian Ridgeback', 'G'),
  ('Cão', 'Leonberger', 'G'),
  ('Gato', 'Exótico de Pelo Curto (Exótico)', 'P'),
  ('Gato', 'Bengal', 'P'),
  ('Gato', 'Sagrado da Birmânia', 'P'),
  ('Gato', 'Scottish Fold', 'P'),
  ('Gato', 'Azul Russo', 'P'),
  ('Gato', 'Abissínio', 'P'),
  ('Gato', 'Norueguês da Floresta', 'P'),
  ('Gato', 'Savannah', 'P')
) n(especie, nome, porte)
join public.especie es on es.nome = n.especie
where not exists (select 1 from public.raca x where x.empresa_id = es.empresa_id and x.especie_id = es.id and x.nome = n.nome);

-- 3) pets do Pet Control que ficaram sem raça porque o nome não batia
with mapa(origem, raca) as (values
  ('Bull Terrier', 'Bull Terrier'),
  ('Collie', 'Collie Pelo Longo'),
  ('Ponsky', 'Pomsky (mestiço Husky × Spitz)'),
  ('Dogo Argentino', 'Dogo Argentino'),
  ('Bulldog Campeiro', 'Buldogue Campeiro (Bulldog Campeiro)'),
  ('Exótico', 'Exótico de Pelo Curto (Exótico)')
)
update public.pet p set raca_id = r.id, porte = coalesce(r.porte_padrao, p.porte)
from mapa m, public.raca r
where p.raca_id is null
  and p.observacoes like 'Importado do Pet Control (' || m.origem || ').%'
  and r.empresa_id = p.empresa_id and r.especie_id = p.especie_id and r.nome = m.raca;

-- 4) pet idoso
alter table public.pet add column idoso boolean not null default false;
comment on column public.pet.idoso is
  'Marcado à mão no cadastro. Com nascimento, o app também mostra "Idoso" a partir de 8 anos (U66).';
