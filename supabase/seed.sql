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
-- U82: peso na capacidade da van (banho = 1 por pet; tosa da raça/trimming/stripping +1; desembolo +0,6)
update public.servico set peso_capacidade = case nome when 'Desembolo' then 0.6 else 1 end
 where nome in ('Tosa da raça', 'Trimming', 'Stripping', 'Desembolo');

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
insert into public.raca (empresa_id, especie_id, nome, porte_padrao)
select e.id, es.id, r.nome, r.porte::public.porte
from _e e
cross join (values
  ('SRD (vira-lata)', 'Cão', null),
  ('Shih Tzu', 'Cão', 'P'),
  ('Lhasa Apso', 'Cão', 'P'),
  ('Yorkshire Terrier', 'Cão', 'P'),
  ('Maltês', 'Cão', 'P'),
  ('Spitz Alemão Anão (Lulu da Pomerânia)', 'Cão', 'P'),
  ('Poodle Toy (Micro)', 'Cão', 'P'),
  ('Poodle Médio', 'Cão', 'M'),
  ('Poodle Gigante (Standard)', 'Cão', 'G'),
  ('Pinscher Miniatura (Pinscher)', 'Cão', 'P'),
  ('Chihuahua', 'Cão', 'P'),
  ('Pug', 'Cão', 'P'),
  ('Buldogue Francês (Bulldog Francês)', 'Cão', 'P'),
  ('Dachshund (Teckel, Salsicha)', 'Cão', 'P'),
  ('Jack Russell Terrier', 'Cão', 'P'),
  ('Terrier Brasileiro (Fox Paulistinha)', 'Cão', 'P'),
  ('West Highland White Terrier', 'Cão', 'P'),
  ('Schnauzer Miniatura', 'Cão', 'P'),
  ('Cavalier King Charles Spaniel', 'Cão', 'P'),
  ('Bichon Frisé', 'Cão', 'P'),
  ('Pequinês', 'Cão', 'P'),
  ('Papillon', 'Cão', 'P'),
  ('Coton de Tulear', 'Cão', 'P'),
  ('Scottish Terrier', 'Cão', 'P'),
  ('Cairn Terrier', 'Cão', 'P'),
  ('Beagle', 'Cão', 'M'),
  ('Cocker Spaniel Inglês', 'Cão', 'M'),
  ('Cocker Spaniel Americano', 'Cão', 'M'),
  ('Buldogue Inglês (Bulldog Inglês)', 'Cão', 'M'),
  ('Border Collie', 'Cão', 'M'),
  ('Schnauzer Standard (Médio)', 'Cão', 'M'),
  ('Shiba Inu', 'Cão', 'M'),
  ('Basset Hound', 'Cão', 'M'),
  ('Whippet', 'Cão', 'M'),
  ('Pastor de Shetland (Sheltie)', 'Cão', 'M'),
  ('Welsh Corgi Pembroke (Corgi)', 'Cão', 'M'),
  ('Bull Terrier', 'Cão', 'M'),
  ('American Bully', 'Cão', 'M'),
  ('Chow Chow', 'Cão', 'M'),
  ('Shar Pei', 'Cão', 'M'),
  ('Samoieda (Samoyed)', 'Cão', 'M'),
  ('Husky Siberiano', 'Cão', 'M'),
  ('Golden Retriever', 'Cão', 'G'),
  ('Labrador Retriever', 'Cão', 'G'),
  ('Pastor Alemão', 'Cão', 'G'),
  ('Pastor Belga', 'Cão', 'G'),
  ('Boxer', 'Cão', 'G'),
  ('Rottweiler', 'Cão', 'G'),
  ('Dálmata', 'Cão', 'G'),
  ('Weimaraner', 'Cão', 'G'),
  ('Akita Inu', 'Cão', 'G'),
  ('Malamute do Alasca', 'Cão', 'G'),
  ('Dobermann', 'Cão', 'G'),
  ('Pit Bull (American Pit Bull Terrier)', 'Cão', 'G'),
  ('Boiadeiro Bernês (Bernese)', 'Cão', 'G'),
  ('Schnauzer Gigante', 'Cão', 'G'),
  ('Dogue Alemão (Dog Alemão)', 'Cão', 'G'),
  ('Cane Corso', 'Cão', 'G'),
  ('São Bernardo', 'Cão', 'G'),
  ('Terra Nova', 'Cão', 'G'),
  ('Fila Brasileiro', 'Cão', 'G'),
  ('SRD (sem raça definida)', 'Gato', 'P'),
  ('Persa', 'Gato', 'P'),
  ('Himalaia', 'Gato', 'P'),
  ('Siamês', 'Gato', 'P'),
  ('Angorá Turco (Angorá)', 'Gato', 'P'),
  ('British Shorthair (Britânico de Pelo Curto)', 'Gato', 'P'),
  ('Ragdoll', 'Gato', 'P'),
  ('Sphynx (sem pelo)', 'Gato', 'P'),
  ('Maine Coon', 'Gato', 'P'),
  -- U66 (0184): variações de tamanho e raças que faltavam
  ('Poodle Anão (Mini)', 'Cão', 'P'),
  ('Spitz Alemão Pequeno', 'Cão', 'P'),
  ('Spitz Alemão Médio', 'Cão', 'M'),
  ('Spitz Alemão Grande', 'Cão', 'M'),
  ('Spitz Alemão Lobo (Keeshond)', 'Cão', 'M'),
  ('Dachshund Miniatura', 'Cão', 'P'),
  ('Bull Terrier Miniatura', 'Cão', 'P'),
  ('Collie Pelo Longo', 'Cão', 'G'),
  ('Collie Pelo Curto', 'Cão', 'G'),
  ('Dogo Argentino', 'Cão', 'G'),
  ('Buldogue Campeiro (Bulldog Campeiro)', 'Cão', 'G'),
  ('Pomsky (mestiço Husky × Spitz)', 'Cão', null),
  ('Boston Terrier', 'Cão', 'P'),
  ('Bichon Havanês', 'Cão', 'P'),
  ('Spitz Japonês', 'Cão', 'P'),
  ('Griffon de Bruxelas', 'Cão', 'P'),
  ('Pequeno Lebrel Italiano (Galgo Italiano)', 'Cão', 'P'),
  ('Cão de Crista Chinês', 'Cão', 'P'),
  ('Fox Terrier', 'Cão', 'P'),
  ('Border Terrier', 'Cão', 'P'),
  ('Welsh Corgi Cardigan', 'Cão', 'M'),
  ('Springer Spaniel Inglês', 'Cão', 'M'),
  ('Pastor Australiano', 'Cão', 'M'),
  ('American Staffordshire Terrier', 'Cão', 'M'),
  ('Staffordshire Bull Terrier', 'Cão', 'M'),
  ('Cão d''Água Português', 'Cão', 'M'),
  ('Airedale Terrier', 'Cão', 'M'),
  ('Akita Americano', 'Cão', 'G'),
  ('Pastor Branco Suíço', 'Cão', 'G'),
  ('Mastim Inglês (Mastiff)', 'Cão', 'G'),
  ('Bullmastiff', 'Cão', 'G'),
  ('Mastim Napolitano', 'Cão', 'G'),
  ('Dogue de Bordeaux', 'Cão', 'G'),
  ('Rhodesian Ridgeback', 'Cão', 'G'),
  ('Leonberger', 'Cão', 'G'),
  ('Exótico de Pelo Curto (Exótico)', 'Gato', 'P'),
  ('Bengal', 'Gato', 'P'),
  ('Sagrado da Birmânia', 'Gato', 'P'),
  ('Scottish Fold', 'Gato', 'P'),
  ('Azul Russo', 'Gato', 'P'),
  ('Abissínio', 'Gato', 'P'),
  ('Norueguês da Floresta', 'Gato', 'P'),
  ('Savannah', 'Gato', 'P')
) r(nome, especie, porte)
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
