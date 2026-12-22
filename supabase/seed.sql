-- Seed: dados iniciais da Studio Pet Móvel (sem senhas, sem dados de clientes)
-- Roda como superusuário (supabase db reset / psql), então empresa_id vai explícito.

begin;

insert into public.empresa (id, nome, razao_social, cnpj, chave_pix, email, site, whatsapp, pix_nome, pix_cidade, nome_responsavel)
values ('00000000-0000-0000-0000-000000000001', 'Studio Pet Móvel', 'Studio Pet Móvel LTDA',
        '19.780.608/0001-04', '19780608000104', 'falecom@studiopetmovel.com',
        'studiopetmovel.com.br', '+5511965112022',
        'STUDIO PET MOVEL', 'SAO BERNARDO DO', 'Carlos');  -- São Bernardo do Campo no limite de 15 do BR Code (D-068)

-- Atalho para os inserts abaixo
create temporary table _e as select '00000000-0000-0000-0000-000000000001'::uuid as id;

insert into public.van (empresa_id, nome)
select id, v from _e, unnest(array['Van 1','Van 2','Van 3']) v;

insert into public.especie (empresa_id, nome)
select id, v from _e, unnest(array['Cão','Gato']) v;

insert into public.servico (empresa_id, nome, descricao, ordem)
select _e.id, s.nome, s.descr, s.ordem from _e, (values
  ('Banho',        null, 1),
  ('Tosa da raça', null, 2),
  ('Hidratação',   null, 3),
  ('Trimming',     null, 4),
  ('Stripping',    null, 5),
  ('Desembolo',    null, 6),
  ('Corte de unhas', null, 7)
) s(nome, descr, ordem);
-- U97: tempo de cada serviço em minutos (o peso na capacidade da van sai daqui: tempo ÷ tempo do banho)
update public.servico set tempo_min = case nome when 'Banho' then 40 when 'Tosa da raça' then 40 when 'Trimming' then 40
  when 'Stripping' then 40 when 'Desembolo' then 25 when 'Corte de unhas' then 15 when 'Hidratação' then 5 else 0 end;

insert into public.tipo_comissao (empresa_id, nome, valor, servico_id, marcada_pela_equipe)
select _e.id, c.nome, c.valor, s.id, c.marcada from _e
cross join (values
  ('Tosa da raça', 25.00, 'Tosa da raça', false),
  ('Trimming',     30.00, 'Trimming',     false),
  ('Stripping',    30.00, 'Stripping',    false),
  ('Hidratação',    5.00, 'Hidratação',   false),
  ('G',            10.00, null,           true)
) c(nome, valor, servico, marcada)
left join public.servico s on s.nome = c.servico and s.empresa_id = _e.id;

insert into public.categoria_gasto (empresa_id, nome, ordem)
select _e.id, c.nome, c.ordem from _e, (values
  ('Água',1),('Gasolina',2),('Material de construção',3),('Material de limpeza',4),
  ('GLP',5),('Diversos',6),('Almoço Carlos',7)
) c(nome, ordem);

-- Categorias das despesas do mês: DAS (fixa); a lista real vem das migrations 0058 e 0110 só para empresas que já
-- existem, então o seed repete a mesma lista para a empresa criada aqui.
insert into public.categoria_gasto (empresa_id, nome, ordem, uso, codigo)
select _e.id, 'DAS', 0, 'mes', 'das' from _e;
insert into public.categoria_gasto (empresa_id, nome, ordem, uso)
select _e.id, c.nome, c.ordem, 'mes' from _e, (values
  ('Combustível',20),('Estacionamento',21),('Mecânica',22),('Manutenção e equipamentos',23),('Produtos',24),
  ('Toalhas',25),('Laços e bandanas',26),('Alimentação',27),('Água e limpeza',28),('Sistemas e telefone',29),
  ('Impostos',30),('Tarifas e financiamento',31),('Multas e licenciamento',32),('Contador',33),
  ('Transporte',34)
) c(nome, ordem);

-- Prestadores e valores (vigência a partir de 01/01/2026)
insert into public.prestador (empresa_id, nome, funcao, forma_pagamento)
select _e.id, p.nome, p.funcao::public.funcao_prestador, p.forma::public.forma_pagamento from _e, (values
  ('Angélica','banhista','diaria'),('Larissa','banhista','diaria'),
  ('Thaís','banhista','diaria'),('Tamires','banhista','diaria'),
  ('José Bispo','tosador','hora'),
  ('Leonardo','motorista','diaria'),('Edemir','motorista','diaria'),('Júnior','motorista','diaria'),
  ('Bernardo','motorista','diaria'),('Juliano','motorista','diaria'),
  ('Rubens','motorista','diaria'),('José','motorista','diaria')
) p(nome, funcao, forma);

insert into public.prestador_valor (empresa_id, prestador_id, valor, vigencia_inicio)
select p.empresa_id, p.id, v.valor, date '2026-01-01'
from public.prestador p join (values
  ('Angélica',150),('Larissa',140),('Thaís',150),('Tamires',140),('José Bispo',19.38),
  ('Leonardo',140),('Edemir',150),('Júnior',150),('Bernardo',150),('Juliano',150),
  ('Rubens',160),('José',160)
) v(nome, valor) on v.nome = p.nome;

-- Tosador com todas as comissões; banhistas ficam para o Carlos liberar
insert into public.prestador_comissao (empresa_id, prestador_id, tipo_comissao_id)
select p.empresa_id, p.id, t.id
from public.prestador p join public.tipo_comissao t on t.empresa_id = p.empresa_id
where p.funcao = 'tosador';

-- G liberado para as banhistas que recebem G na planilha de pagamentos de novembro (Thábata 04/12, D-115.2);
-- hidratação só para o tosador. O Carlos muda em Prestadores › comissões.
insert into public.prestador_comissao (empresa_id, prestador_id, tipo_comissao_id)
select p.empresa_id, p.id, t.id
from public.prestador p join public.tipo_comissao t on t.empresa_id = p.empresa_id and t.nome = 'G'
where p.nome in ('Angélica', 'Larissa', 'Tamires');

-- Feriados nacionais e estadual (SP) até o fim de 2027.
insert into public.feriado (empresa_id, data, nome, abrangencia)
select _e.id, f.data::date, f.nome, f.abr::public.abrangencia from _e, (values
  ('2026-12-25','Natal','nacional'),
  ('2027-01-01','Confraternização Universal','nacional'),
  ('2027-02-08','Carnaval (ponto facultativo)','nacional'),
  ('2027-02-09','Carnaval (ponto facultativo)','nacional'),
  ('2027-03-26','Sexta-feira Santa','nacional'),
  ('2027-04-21','Tiradentes','nacional'),
  ('2027-05-01','Dia do Trabalho','nacional'),
  ('2027-05-27','Corpus Christi (ponto facultativo)','nacional'),
  ('2027-07-09','Revolução Constitucionalista','estadual'),
  ('2027-09-07','Independência','nacional'),
  ('2027-10-12','Nossa Senhora Aparecida','nacional'),
  ('2027-11-02','Finados','nacional'),
  ('2027-11-15','Proclamação da República','nacional'),
  ('2027-11-20','Consciência Negra','nacional'),
  ('2027-12-25','Natal','nacional')
) f(data, nome, abr);

-- Municipais de 2027 (R83; pesquisados em 04/12/2026 a pedido da Thábata: datas fixas por lei e Corpus Christi,
-- conforme o calendário do TJSP publicado pela OAB SP). Conferir com o Carlos.
insert into public.feriado (empresa_id, data, nome, abrangencia, cidade)
select _e.id, f.data::date, f.nome, 'municipal'::public.abrangencia, f.cidade from _e, (values
  ('2027-04-08','Aniversário de Santo André','Santo André'),
  ('2027-05-27','Corpus Christi (Santo André)','Santo André'),
  ('2027-05-27','Corpus Christi (São Caetano do Sul)','São Caetano do Sul'),
  ('2027-07-28','Aniversário de São Caetano do Sul','São Caetano do Sul'),
  ('2027-05-27','Corpus Christi (São Bernardo do Campo)','São Bernardo do Campo'),
  ('2027-08-20','Aniversário de São Bernardo do Campo','São Bernardo do Campo')
) f(data, nome, cidade);

-- Raças (docs/racas.md; nomes oficiais CBKC/FCI e FIFe/TICA, com o nome popular entre parênteses, U66)
insert into public.raca (empresa_id, especie_id, nome, porte_padrao, pelagem_padrao)
select e.id, es.id, r.nome, r.porte::public.porte, r.pelagem
from _e e
cross join (values
  ('SRD (vira-lata)', 'Cão', null, null),
  ('Shih Tzu', 'Cão', 'P', 'Longa'),
  ('Lhasa Apso', 'Cão', 'P', 'Longa'),
  ('Yorkshire Terrier', 'Cão', 'P', 'Longa'),
  ('Maltês', 'Cão', 'P', 'Longa'),
  ('Spitz Alemão Anão (Lulu da Pomerânia)', 'Cão', 'P', 'Dupla'),
  ('Poodle Toy (Micro)', 'Cão', 'P', 'Encaracolada'),
  ('Poodle Médio', 'Cão', 'M', 'Encaracolada'),
  ('Poodle Gigante (Standard)', 'Cão', 'G', 'Encaracolada'),
  ('Pinscher Miniatura (Pinscher)', 'Cão', 'P', 'Curta'),
  ('Chihuahua', 'Cão', 'P', 'Curta'),
  ('Pug', 'Cão', 'P', 'Curta'),
  ('Buldogue Francês (Bulldog Francês)', 'Cão', 'P', 'Curta'),
  ('Dachshund (Teckel, Salsicha)', 'Cão', 'P', 'Curta'),
  ('Jack Russell Terrier', 'Cão', 'P', 'Curta'),
  ('Terrier Brasileiro (Fox Paulistinha)', 'Cão', 'P', 'Curta'),
  ('West Highland White Terrier', 'Cão', 'P', 'Dura'),
  ('Schnauzer Miniatura', 'Cão', 'P', 'Dura'),
  ('Cavalier King Charles Spaniel', 'Cão', 'P', 'Longa'),
  ('Bichon Frisé', 'Cão', 'P', 'Encaracolada'),
  ('Pequinês', 'Cão', 'P', 'Longa'),
  ('Papillon', 'Cão', 'P', 'Longa'),
  ('Coton de Tulear', 'Cão', 'P', 'Longa'),
  ('Scottish Terrier', 'Cão', 'P', 'Dura'),
  ('Cairn Terrier', 'Cão', 'P', 'Dura'),
  ('Beagle', 'Cão', 'M', 'Curta'),
  ('Cocker Spaniel Inglês', 'Cão', 'M', 'Longa'),
  ('Cocker Spaniel Americano', 'Cão', 'M', 'Longa'),
  ('Buldogue Inglês (Bulldog Inglês)', 'Cão', 'M', 'Curta'),
  ('Border Collie', 'Cão', 'M', 'Dupla'),
  ('Schnauzer Standard (Médio)', 'Cão', 'M', 'Dura'),
  ('Shiba Inu', 'Cão', 'M', 'Dupla'),
  ('Basset Hound', 'Cão', 'M', 'Curta'),
  ('Whippet', 'Cão', 'M', 'Curta'),
  ('Pastor de Shetland (Sheltie)', 'Cão', 'M', 'Dupla'),
  ('Welsh Corgi Pembroke (Corgi)', 'Cão', 'M', 'Dupla'),
  ('Bull Terrier', 'Cão', 'M', 'Curta'),
  ('American Bully', 'Cão', 'M', 'Curta'),
  ('Chow Chow', 'Cão', 'G', 'Dupla'),
  ('Shar Pei', 'Cão', 'M', 'Curta'),
  ('Samoieda (Samoyed)', 'Cão', 'G', 'Dupla'),
  ('Husky Siberiano', 'Cão', 'M', 'Dupla'),
  ('Golden Retriever', 'Cão', 'G', 'Dupla'),
  ('Labrador Retriever', 'Cão', 'G', 'Dupla'),
  ('Pastor Alemão', 'Cão', 'G', 'Dupla'),
  ('Pastor Belga', 'Cão', 'G', 'Dupla'),
  ('Boxer', 'Cão', 'G', 'Curta'),
  ('Rottweiler', 'Cão', 'G', 'Curta'),
  ('Dálmata', 'Cão', 'G', 'Curta'),
  ('Weimaraner', 'Cão', 'G', 'Curta'),
  ('Akita Inu', 'Cão', 'G', 'Dupla'),
  ('Malamute do Alasca', 'Cão', 'G', 'Dupla'),
  ('Dobermann', 'Cão', 'G', 'Curta'),
  ('Pit Bull (American Pit Bull Terrier)', 'Cão', 'G', 'Curta'),
  ('Boiadeiro Bernês (Bernese)', 'Cão', 'GG', 'Dupla'),
  ('Schnauzer Gigante', 'Cão', 'G', 'Dura'),
  ('Dogue Alemão (Dog Alemão)', 'Cão', 'GG', 'Curta'),
  ('Cane Corso', 'Cão', 'GG', 'Curta'),
  ('São Bernardo', 'Cão', 'GG', 'Dupla'),
  ('Terra Nova', 'Cão', 'GG', 'Dupla'),
  ('Fila Brasileiro', 'Cão', 'GG', 'Curta'),
  ('SRD (sem raça definida)', 'Gato', 'P', null),
  ('Persa', 'Gato', 'P', 'Longa'),
  ('Himalaia', 'Gato', 'P', 'Longa'),
  ('Siamês', 'Gato', 'P', 'Curta'),
  ('Angorá Turco (Angorá)', 'Gato', 'P', 'Longa'),
  ('British Shorthair (Britânico de Pelo Curto)', 'Gato', 'P', 'Curta'),
  ('Ragdoll', 'Gato', 'G', 'Longa'),
  ('Sphynx (sem pelo)', 'Gato', 'P', 'Sem pelo'),
  ('Maine Coon', 'Gato', 'G', 'Longa'),
  -- U66 (0184): variações de tamanho e raças que faltavam
  ('Poodle Anão (Mini)', 'Cão', 'P', 'Encaracolada'),
  ('Spitz Alemão Pequeno', 'Cão', 'P', 'Dupla'),
  ('Spitz Alemão Médio', 'Cão', 'M', 'Dupla'),
  ('Spitz Alemão Grande', 'Cão', 'M', 'Dupla'),
  ('Spitz Alemão Lobo (Keeshond)', 'Cão', 'M', 'Dupla'),
  ('Dachshund Miniatura', 'Cão', 'P', 'Curta'),
  ('Bull Terrier Miniatura', 'Cão', 'P', 'Curta'),
  ('Collie Pelo Longo', 'Cão', 'G', 'Longa'),
  ('Collie Pelo Curto', 'Cão', 'G', 'Curta'),
  ('Dogo Argentino', 'Cão', 'G', 'Curta'),
  ('Buldogue Campeiro (Bulldog Campeiro)', 'Cão', 'G', 'Curta'),
  ('Pomsky (mestiço Husky × Spitz)', 'Cão', null, 'Dupla'),
  ('Boston Terrier', 'Cão', 'P', 'Curta'),
  ('Bichon Havanês', 'Cão', 'P', 'Longa'),
  ('Spitz Japonês', 'Cão', 'P', 'Dupla'),
  ('Griffon de Bruxelas', 'Cão', 'P', 'Dura'),
  ('Pequeno Lebrel Italiano (Galgo Italiano)', 'Cão', 'P', 'Curta'),
  ('Cão de Crista Chinês', 'Cão', 'P', 'Sem pelo'),
  ('Fox Terrier', 'Cão', 'P', 'Dura'),
  ('Border Terrier', 'Cão', 'P', 'Dura'),
  ('Welsh Corgi Cardigan', 'Cão', 'M', 'Dupla'),
  ('Springer Spaniel Inglês', 'Cão', 'M', 'Longa'),
  ('Pastor Australiano', 'Cão', 'G', 'Dupla'),
  ('American Staffordshire Terrier', 'Cão', 'M', 'Curta'),
  ('Staffordshire Bull Terrier', 'Cão', 'M', 'Curta'),
  ('Cão d''Água Português', 'Cão', 'M', 'Encaracolada'),
  ('Airedale Terrier', 'Cão', 'M', 'Dura'),
  ('Akita Americano', 'Cão', 'GG', 'Dupla'),
  ('Pastor Branco Suíço', 'Cão', 'G', 'Dupla'),
  ('Mastim Inglês (Mastiff)', 'Cão', 'GG', 'Curta'),
  ('Bullmastiff', 'Cão', 'GG', 'Curta'),
  ('Mastim Napolitano', 'Cão', 'GG', 'Curta'),
  ('Dogue de Bordeaux', 'Cão', 'GG', 'Curta'),
  ('Rhodesian Ridgeback', 'Cão', 'G', 'Curta'),
  ('Leonberger', 'Cão', 'GG', 'Dupla'),
  ('Exótico de Pelo Curto (Exótico)', 'Gato', 'P', 'Curta'),
  ('Bengal', 'Gato', 'P', 'Curta'),
  ('Sagrado da Birmânia', 'Gato', 'P', 'Longa'),
  ('Scottish Fold', 'Gato', 'P', 'Curta'),
  ('Azul Russo', 'Gato', 'P', 'Curta'),
  ('Abissínio', 'Gato', 'P', 'Curta'),
  ('Norueguês da Floresta', 'Gato', 'G', 'Longa'),
  ('Savannah', 'Gato', 'G', 'Curta'),
  ('Old English Sheepdog (Bobtail)', 'Cão', 'G', 'Dupla'),
  ('Basenji', 'Cão', 'P', 'Curta'),
  ('Chin Japonês (Spaniel Japonês)', 'Cão', 'P', 'Longa'),
  ('Setter Irlandês', 'Cão', 'G', 'Longa')
) r(nome, especie, porte, pelagem)
join public.especie es on es.nome = r.especie and es.empresa_id = e.id;

drop table _e;
-- Fornecedores que não emitem NF: mandam recibo (Thábata 10/12)
insert into public.fornecedor (empresa_id, nome, categoria_id, usa_recibo)
select '00000000-0000-0000-0000-000000000001', x.nome,
       (select c.id from public.categoria_gasto c where c.empresa_id = '00000000-0000-0000-0000-000000000001' and c.nome = x.cat limit 1), true
from (values ('Uber', 'Transporte'), ('Zul', 'Estacionamento')) x(nome, cat)
where not exists (select 1 from public.fornecedor f where f.empresa_id = '00000000-0000-0000-0000-000000000001'
                  and lower(btrim(f.nome)) = lower(x.nome));

-- Cartão da empresa (pedido da Thábata 10/12: a fatura vence dia 15; o Carlos muda e cadastra outros)
insert into public.cartao (empresa_id, nome, dia_vencimento, created_at)
select '00000000-0000-0000-0000-000000000001', 'Cartão da empresa', 15, '2026-11-01'
where not exists (select 1 from public.cartao where empresa_id = '00000000-0000-0000-0000-000000000001');

-- Conta bancária da empresa (U32: cada empresa começa com uma; o Carlos completa agência e conta e cadastra outras)
insert into public.conta_bancaria (empresa_id, nome, banco, created_at)
select '00000000-0000-0000-0000-000000000001', 'Conta da empresa', 'Caixa', '2026-11-01'
where not exists (select 1 from public.conta_bancaria where empresa_id = '00000000-0000-0000-0000-000000000001');
update public.cartao set conta_id = (select id from public.conta_bancaria
                                     where empresa_id = '00000000-0000-0000-0000-000000000001' order by created_at limit 1)
where empresa_id = '00000000-0000-0000-0000-000000000001' and conta_id is null;

-- Categorias em grupos (0143, D-162): a lista acima vira a de grupos, como nas empresas que já existiam
select priv.categorias_grupos('00000000-0000-0000-0000-000000000001');
-- compra destas categorias já vem dividida entre todas as vans na fatura do cartão (Thábata 16/12)
update public.categoria_gasto set dividir_todas = true
where empresa_id = '00000000-0000-0000-0000-000000000001'
  and (grupo = 'Financeiro' or (grupo = 'Insumos' and nome = 'Laços, bandanas, gravatas e adesivos'));
update public.fornecedor set sem_nf_texto = 'Relatório' where usa_recibo and sem_nf_texto is null;

-- Categoria do plano de saúde dos sócios (migration 0148 só alcança empresas que já existiam)
insert into public.categoria_gasto (empresa_id, grupo, nome, ordem, uso)
values ('00000000-0000-0000-0000-000000000001', 'Sócios', 'Plano de saúde', 120, 'mes');

-- Combustível do gerador (migration 0150 só alcança empresas que já existiam)
insert into public.categoria_gasto (empresa_id, grupo, nome, ordem, uso)
values ('00000000-0000-0000-0000-000000000001', 'Gerador', 'Combustível', 19, 'ambos');

commit;

-- U111: itens prontos da Reposição (aba Pedidos da van)
insert into public.pedido_reposicao_item (empresa_id, nome, ordem)
values ('00000000-0000-0000-0000-000000000001', 'Repor shampoo', 1), ('00000000-0000-0000-0000-000000000001', 'Repor hidratante', 2),
       ('00000000-0000-0000-0000-000000000001', 'Adesivo', 3);
