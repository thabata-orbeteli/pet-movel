-- T03 · Permissões: admin, van, visitante sem login (anon), outra empresa, usuário inativo.
-- A equipe da van nunca lê preço, comissão, fatura de outro cliente ou dado de prestador.
-- Tabela nova obriga a classificar nas listas "van lê" / "van não lê" abaixo.
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(41);
-- datas relativas a hoje podem cair em domingo: aqui todo dia é de trabalho (dias sem trabalho no teste 179)
update empresa set dias_trabalho = '{1,2,3,4,5,6,7}';

-- ================================================================ auxiliares (somem no rollback)
create schema teste;
grant usage on schema teste to anon, authenticated;

create table teste.lista (grupo text, tabela text);
insert into teste.lista values
  ('van_le', 'empresa'), ('van_le', 'usuario'), ('van_le', 'van'), ('van_le', 'condominio'),
  ('van_le', 'cliente'), ('van_nao_le', 'contato'), ('van_le', 'especie'), ('van_le', 'raca'),
  ('van_le', 'servico'), ('van_le', 'pet'), ('van_le', 'feriado'), ('van_le', 'categoria_gasto'),
  ('van_nao_le', 'tipo_comissao'), ('van_nao_le', 'prestador'), ('van_nao_le', 'prestador_valor'),
  ('van_nao_le', 'prestador_comissao'), ('van_nao_le', 'disponibilidade'), ('van_nao_le', 'tabela_preco'),
  ('van_nao_le', 'preco_servico'), ('van_nao_le', 'preco_raca'), ('van_nao_le', 'preco_cliente'),
  ('van_nao_le', 'mes_financeiro'), ('van_nao_le', 'meta_mes'), ('van_nao_le', 'fatura_ajuste'), ('van_nao_le', 'multa_van'),
  ('van_nao_le', 'fornecedor'), ('van_nao_le', 'conta_fixa'), ('van_nao_le', 'fatura_cartao'), ('van_nao_le', 'socio'), ('van_nao_le', 'recebido_antes'), ('van_nao_le', 'retirada_socio_mes'), ('van_nao_le', 'retirada_lancamento'), ('van_nao_le', 'retirada_parte'), ('van_nao_le', 'retirada_extra'), ('van_nao_le', 'recibo_distribuicao'), ('van_nao_le', 'retirada_mes'), ('van_nao_le', 'saldo_conta'), ('van_nao_le', 'cartao'), ('van_nao_le', 'parcela_historico'), ('van_nao_le', 'extrato_linha'), ('van_nao_le', 'extrato_regra'), ('van_nao_le', 'extrato_vinculo'), ('van_nao_le', 'extrato_saque_destino'), ('van_nao_le', 'extrato_cliente'), ('van_nao_le', 'conta_bancaria'), ('van_nao_le', 'fatura_cartao_rascunho'), ('van_nao_le', 'contador_antes'),
  ('van_nao_le', 'mes_financeiro_van'), ('van_nao_le', 'log_alteracao'), ('van_nao_le', 'bairro_atendido'), ('van_nao_le', 'preco_cliente_vigencia'), ('van_nao_le', 'cliente_nf'), ('van_nao_le', 'viagem_cliente'), ('van_nao_le', 'cliente_mensal'), ('van_nao_le', 'cliente_mensal_pet'), ('van_nao_le', 'contato_email'), ('van_nao_le', 'resposta_pronta'), ('van_nao_le', 'predio_ignorado'), ('van_nao_le', 'parceiro'), ('van_nao_le', 'cliente_parceiro'),
  ('van_le', 'atendimento'), ('van_le', 'atendimento_item'), ('van_le', 'escala'), ('van_le', 'endereco_cliente'),
  ('van_nao_le', 'recorrencia'), ('van_nao_le', 'recorrencia_item'), ('van_nao_le', 'pedido_encaixe'),
  ('van_nao_le', 'atendimento_evento'), ('van_nao_le', 'aviso'), ('van_nao_le', 'observacao_equipe'),
  ('van_nao_le', 'atendimento_item_valor'), ('van_nao_le', 'comissao'), ('van_nao_le', 'atendimento_correcao'),
  ('van_le', 'caixa_van'), ('van_le', 'movimento_caixa'), ('van_le', 'pedido_equipe'), ('van_le', 'pedido_equipe_reforco'), ('van_le', 'pedido_reposicao_item'),
  ('van_le', 'rotina_tarefa'), ('van_le', 'rotina_registro'), ('van_le', 'atendimento_foto'), ('van_le', 'documento_van'),
  ('van_nao_le', 'ponto'), ('van_nao_le', 'ponto_marcacao'),
  ('van_nao_le', 'fatura'), ('van_nao_le', 'pagamento'), ('van_nao_le', 'mes_reabertura'), ('van_nao_le', 'semana_pagamento'), ('van_nao_le', 'semana_extra'), ('van_nao_le', 'vale'),
  ('van_nao_le', 'lancamento_financeiro'), ('van_nao_le', 'lancamento_rateio'),
  ('van_nao_le', 'reserva'), ('van_nao_le', 'reserva_van'), ('van_nao_le', 'reserva_movimento');
grant select on teste.lista to anon, authenticated;

-- Conta linhas visíveis para o papel atual (security invoker: respeita RLS)
create function teste.contar(t text, filtro text default 'true') returns bigint
language plpgsql as $$
declare n bigint;
begin
  execute format('select count(*) from public.%I where %s', t, filtro) into n;
  return n;
end $$;

-- Tenta um comando e devolve o SQLSTATE ('ok' se passou), sem abortar a transação
create function teste.tentar(cmd text) returns text
language plpgsql as $$
begin
  execute cmd;
  return 'ok';
exception when others then
  return sqlstate;
end $$;

-- Tenta UPDATE/DELETE e devolve quantas linhas mudaram (0 se recusado por permissão; -1 em outro erro)
create function teste.afetadas(cmd text) returns bigint
language plpgsql as $$
declare n bigint;
begin
  execute cmd;
  get diagnostics n = row_count;
  return n;
exception
  when insufficient_privilege then return 0;
  when others then return -1;
end $$;
grant execute on all functions in schema teste to anon, authenticated;

-- ================================================================ fixtures (superusuário)
-- Empresa A = a do seed. Empresa B = outra.
insert into empresa (id, nome) values ('00000000-0000-0000-0000-00000000000b', 'Empresa B');

insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-000000000001', 'admin@teste.local'),
  ('a0000000-0000-0000-0000-000000000002', 'van01@teste.local'),
  ('a0000000-0000-0000-0000-000000000003', 'adminb@teste.local'),
  ('a0000000-0000-0000-0000-000000000004', 'inativo@teste.local');
insert into auth.sessions (id, user_id)
select ('e' || substr(id::text, 2))::uuid, id from auth.users where email like '%@teste.local';

insert into usuario (id, empresa_id, login, nome, perfil, van_id, ativo)
select 'a0000000-0000-0000-0000-000000000001'::uuid, '00000000-0000-0000-0000-000000000001'::uuid, 'admin', 'Carlos', 'admin'::perfil, null::uuid, true
union all
select 'a0000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', 'VAN 01', 'Van 1', 'van',
       (select id from van where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Van 1'), true
union all
select 'a0000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-00000000000b', 'admin', 'Admin B', 'admin', null, true
union all
select 'a0000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-000000000001', 'antigo', 'Antigo', 'admin', null, false;

-- Pelo menos uma linha da empresa A em cada tabela
insert into condominio (id, empresa_id, nome, cep, rua, numero, bairro, cidade)
values ('c0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001',
        'Cond. A', '09750000', 'Rua A', '1', 'Centro', 'São Bernardo do Campo');
insert into cliente (id, empresa_id, nome, condominio_id, torre, apto)
values ('c1000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001',
        'Cliente A', 'c0000000-0000-0000-0000-000000000001', '1', '11');
insert into contato (empresa_id, cliente_id, nome, whatsapp, paga, leva_busca, quem_e)
values ('00000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001',
        'Dona A', '+5511999990001', true, true, 'dono');
insert into pet (id, empresa_id, cliente_id, nome, especie_id, porte)
select 'b0000000-0000-0000-0000-000000000001', e.empresa_id, 'c1000000-0000-0000-0000-000000000001', 'Pet A', e.id, 'M'
from especie e where e.empresa_id = '00000000-0000-0000-0000-000000000001' and e.nome = 'Cão';
insert into disponibilidade (empresa_id, prestador_id, data, vem)
select empresa_id, id, '2026-12-10', false from prestador
where empresa_id = '00000000-0000-0000-0000-000000000001' order by nome limit 1;
insert into prestador (empresa_id, nome, funcao, forma_pagamento, chave_pix, ativo)
values ('00000000-0000-0000-0000-000000000001', 'Ex-prestador', 'banhista', 'diaria', 'pix-secreto', false);
insert into tabela_preco (id, empresa_id, nome, vigencia_inicio)
values ('d0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'Tabela 2026', '2026-01-01');
insert into preco_servico (empresa_id, tabela_preco_id, servico_id, especie_id, porte, valor)
select s.empresa_id, 'd0000000-0000-0000-0000-000000000001', s.id, e.id, 'M', 80
from servico s join especie e on e.empresa_id = s.empresa_id and e.nome = 'Cão'
where s.empresa_id = '00000000-0000-0000-0000-000000000001' and s.nome = 'Banho';
-- 130002: preço de raça saiu (a tabela fica vazia); todo preço próprio é de um pet
insert into preco_cliente (empresa_id, cliente_id, pet_id, servico_id, valor)
select empresa_id, 'c1000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000001', id, 120 from servico
where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Tosa da raça';
insert into mes_financeiro (id, empresa_id, mes)
values ('e0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', '2026-12-01');
insert into mes_financeiro_van (empresa_id, mes_financeiro_id, van_id, faturamento_referencia)
select empresa_id, 'e0000000-0000-0000-0000-000000000001', id, 1000 from van
where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Van 1';
insert into mes_reabertura (empresa_id, mes_financeiro_id, motivo)
values ('00000000-0000-0000-0000-000000000001', 'e0000000-0000-0000-0000-000000000001', 'teste');

-- Agenda: a van tem um atendimento hoje com o Pet A; recorrência e pedido só o admin vê
insert into atendimento (id, empresa_id, data, van_id, cliente_id)
select 'a2000000-0000-0000-0000-000000000001', empresa_id, priv.hoje(), id, 'c1000000-0000-0000-0000-000000000001'
from van where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Van 1';
-- U64: o atendimento da van é em outro endereço do cliente (a van lê esse endereço)
insert into endereco_cliente (id, empresa_id, cliente_id, nome, rua)
values ('e6400000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001', 'Creche', 'Rua da Creche');
update atendimento set endereco_id = 'e6400000-0000-0000-0000-000000000001' where id = 'a2000000-0000-0000-0000-000000000001';
insert into atendimento_item (empresa_id, atendimento_id, pet_id, servico_id)
select empresa_id, 'a2000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000001', id
from servico where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Banho';
insert into escala (empresa_id, data, van_id, prestador_id, funcao)
select v.empresa_id, priv.hoje(), v.id, p.id, p.funcao
from van v join prestador p on p.empresa_id = v.empresa_id and p.ativo
where v.empresa_id = '00000000-0000-0000-0000-000000000001' and v.nome = 'Van 1' order by p.nome limit 1;
insert into recorrencia (empresa_id, cliente_id, frequencia, dia_semana, van_id, vigencia_inicio)
select empresa_id, 'c1000000-0000-0000-0000-000000000001', 'semanal', 2, id, '2026-01-01'
from van where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Van 1';
insert into recorrencia_item (empresa_id, recorrencia_id, pet_id, servico_id)
select r.empresa_id, r.id, 'b0000000-0000-0000-0000-000000000001', s.id
from recorrencia r join servico s on s.empresa_id = r.empresa_id and s.nome = 'Banho'
where r.cliente_id = 'c1000000-0000-0000-0000-000000000001';
insert into pedido_encaixe (empresa_id, cliente_id, pedido)
values ('00000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001', 'Encaixar na sexta');
-- Eventos da van e avisos: só o admin vê (a van grava pelas funções)
insert into atendimento_evento (id, empresa_id, atendimento_id, tipo, hora_celular, resultado, van_id)
select gen_random_uuid(), empresa_id, 'a2000000-0000-0000-0000-000000000001', 'no_local', now(), 'aplicado', van_id
from atendimento where id = 'a2000000-0000-0000-0000-000000000001';
insert into aviso (empresa_id, tipo, atendimento_id, texto)
values ('00000000-0000-0000-0000-000000000001', 'conflito', 'a2000000-0000-0000-0000-000000000001', 'Conferir');
-- Ponto: só o admin lê (a van usa as funções)
insert into ponto (id, empresa_id, prestador_id, data, entrada)
select 'b7000000-0000-0000-0000-000000000001', empresa_id, id, priv.hoje(), now() from prestador
where empresa_id = '00000000-0000-0000-0000-000000000001' order by nome limit 1;
insert into ponto_marcacao (id, empresa_id, ponto_id, tipo, hora_celular, aplicada)
values (gen_random_uuid(), '00000000-0000-0000-0000-000000000001', 'b7000000-0000-0000-0000-000000000001', 'entrada', now(), true);
-- Caixa da van de hoje com um gasto
insert into caixa_van (id, empresa_id, van_id, data, saldo_inicial)
select 'ca000000-0000-0000-0000-000000000001', empresa_id, id, priv.hoje(), 100 from van
where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Van 1';
insert into categoria_gasto (empresa_id, nome) values ('00000000-0000-0000-0000-000000000001', 'Gasolina teste');
insert into movimento_caixa (id, empresa_id, caixa_van_id, tipo, valor, categoria_gasto_id, hora_celular)
select gen_random_uuid(), '00000000-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-000000000001', 'gasto', 50, id, now()
from categoria_gasto where nome = 'Gasolina teste';
-- Pedido da equipe da Van 1 com um "Também precisa" (U47)
insert into pedido_equipe (id, empresa_id, van_id, aba, texto, quem_pediu, hora_celular)
select 'de000000-0000-0000-0000-000000000001', v.empresa_id, v.id, 'reposicao', 'Shampoo', p.id, now()
from van v, (select id from prestador where empresa_id = '00000000-0000-0000-0000-000000000001' order by nome limit 1) p
where v.empresa_id = '00000000-0000-0000-0000-000000000001' and v.nome = 'Van 1';
insert into pedido_equipe_reforco (id, empresa_id, pedido_id, prestador_id, hora_celular)
select gen_random_uuid(), '00000000-0000-0000-0000-000000000001', 'de000000-0000-0000-0000-000000000001', id, now()
from prestador where empresa_id = '00000000-0000-0000-0000-000000000001' order by nome offset 1 limit 1;
-- Rotina da Van 1 com uma resposta (U14)
insert into rotina_tarefa (id, empresa_id, nome, van_id, dias_semana)
select 'de100000-0000-0000-0000-000000000001', v.empresa_id, 'Tirar o lixo', v.id, array[0, 1, 2, 3, 4, 5, 6]
from van v where v.empresa_id = '00000000-0000-0000-0000-000000000001' and v.nome = 'Van 1';
insert into rotina_registro (id, empresa_id, tarefa_id, van_id, data, feito, quem, hora_celular)
select gen_random_uuid(), v.empresa_id, 'de100000-0000-0000-0000-000000000001', v.id, priv.hoje(), true, p.id, now()
from van v, (select id from prestador where empresa_id = '00000000-0000-0000-0000-000000000001' order by nome limit 1) p
where v.empresa_id = '00000000-0000-0000-0000-000000000001' and v.nome = 'Van 1';

-- Foto do recado da equipe e documento da Van 1 (19/12)
insert into atendimento_foto (id, empresa_id, atendimento_id, van_id, foto, hora_celular)
select gen_random_uuid(), empresa_id, id, van_id, empresa_id || '/' || van_id || '/foto.jpg', now()
from atendimento where id = 'a2000000-0000-0000-0000-000000000001';
-- Observação da equipe (histórico, 19/12): só o admin lê
insert into observacao_equipe (empresa_id, atendimento_id, cliente_id, data, origem, texto)
select empresa_id, id, cliente_id, data, 'recado', 'Ligar antes' from atendimento where id = 'a2000000-0000-0000-0000-000000000001';
insert into documento_van (empresa_id, van_id, nome, arquivo, tipo)
select empresa_id, id, 'CRLV', empresa_id || '/' || id || '/crlv.pdf', 'application/pdf' from van
where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Van 1';

-- Valores e comissões do atendimento: só o admin vê
insert into atendimento_item_valor (empresa_id, atendimento_item_id, valor, valor_original)
select empresa_id, id, 50, 50 from atendimento_item where atendimento_id = 'a2000000-0000-0000-0000-000000000001';
insert into comissao (empresa_id, atendimento_id, pet_id, tipo_comissao_id, valor, pendente)
select t.empresa_id, 'a2000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000001', t.id, 10, true
from tipo_comissao t where t.empresa_id = '00000000-0000-0000-0000-000000000001' and t.nome = 'G';
insert into atendimento_correcao (empresa_id, atendimento_id, motivo, itens_feitos, pets_g)
values ('00000000-0000-0000-0000-000000000001', 'a2000000-0000-0000-0000-000000000001', 'teste', '{}', '{}');
-- Fatura e pagamento: só o admin vê (a página pública lê por função, T52)
insert into fatura (id, empresa_id, cliente_id, mes, total)
select 'fa000000-0000-0000-0000-000000000001', empresa_id, cliente_id, '2026-12-01', 50
from atendimento where id = 'a2000000-0000-0000-0000-000000000001';
insert into pagamento (empresa_id, fatura_id, valor, data, origem)
values ('00000000-0000-0000-0000-000000000001', 'fa000000-0000-0000-0000-000000000001', 20, '2026-12-02', 'carlos');
insert into fatura_ajuste (empresa_id, fatura_id, valor, motivo)
values ('00000000-0000-0000-0000-000000000001', 'fa000000-0000-0000-0000-000000000001', 10, 'saldo de novembro');
-- Multa de van: só o admin vê
insert into multa_van (empresa_id, van_id, data_hora, valor, vencimento)
select empresa_id, id, '2026-11-30 10:00-03', 130.16, '2026-12-30' from van
where empresa_id = '00000000-0000-0000-0000-000000000001' order by nome limit 1;
-- Meta do mês: só o admin vê
insert into meta_mes (empresa_id, mes, meta_digitada) values ('00000000-0000-0000-0000-000000000001', '2026-12-01', 3600);
-- Fornecedor e conta fixa (U23): só o admin vê
insert into fornecedor (empresa_id, nome) values ('00000000-0000-0000-0000-000000000001', 'Fornecedor teste');
insert into conta_fixa (empresa_id, descricao, categoria_id, valor, dia_vencimento)
select empresa_id, 'Conta teste', id, 10, 5 from categoria_gasto
where empresa_id = '00000000-0000-0000-0000-000000000001' and uso <> 'van' and codigo is null limit 1;
-- Fatura do cartão (U24): só o admin vê
insert into fatura_cartao (empresa_id, mes, vencimento, total) values ('00000000-0000-0000-0000-000000000001', '2026-12-01', '2026-12-10', 50);
-- Retirada do sócio (U27): só o admin vê
insert into socio (id, empresa_id, nome, retirada_padrao, pro_labore) values ('50c10000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'Sócio', 5000, 1500);
insert into retirada_socio_mes (empresa_id, mes, socio_id, valor, pro_labore) values ('00000000-0000-0000-0000-000000000001', '2026-11-01', '50c10000-0000-0000-0000-000000000001', 5000, 1500);
insert into retirada_mes (empresa_id, mes, valor, pro_labore) values ('00000000-0000-0000-0000-000000000001', '2026-11-01', 5000, 1500);
insert into retirada_lancamento (empresa_id, socio_id, data, tipo, valor) values ('00000000-0000-0000-0000-000000000001', '50c10000-0000-0000-0000-000000000001', '2026-11-05', 'pro_labore', 1500);
insert into retirada_parte (empresa_id, socio_id, retirada_id, tipo, data, descricao, valor)
select empresa_id, socio_id, id, 'conta', data, 'Conta teste', 10 from retirada_lancamento;
insert into retirada_extra (empresa_id, socio_id, mes, valor) values ('00000000-0000-0000-0000-000000000001', '50c10000-0000-0000-0000-000000000001', '2026-11-01', 10);
insert into recibo_distribuicao (empresa_id, socio_id, mes, numero, valor) values ('00000000-0000-0000-0000-000000000001', '50c10000-0000-0000-0000-000000000001', '2026-11-01', 1, 3500);
-- Saldo da conta (U30): só o admin vê
insert into saldo_conta (empresa_id, mes, saldo) values ('00000000-0000-0000-0000-000000000001', '2026-11-01', 1234.56);
insert into recebido_antes (empresa_id, mes, valor) values ('00000000-0000-0000-0000-000000000001', '2026-11-01', 1234.56);
insert into bairro_atendido (empresa_id, bairro, cidade) values ('00000000-0000-0000-0000-000000000001', 'Centro', 'Santo André');
insert into predio_ignorado (empresa_id, chave) values ('00000000-0000-0000-0000-000000000001', 'rua:rua das flores|100');
insert into pedido_reposicao_item (empresa_id, nome) values ('00000000-0000-0000-0000-000000000001', 'Repor shampoo teste');
insert into resposta_pronta (empresa_id, titulo, texto) values ('00000000-0000-0000-0000-000000000001', 'Fatura', 'Segue a fatura.');
insert into contato_email (empresa_id, nome, email, grupo) values ('00000000-0000-0000-0000-000000000001', 'Contador', 'contador@exemplo.com', 'Contabilidade');
insert into viagem_cliente (empresa_id, cliente_id, ida, volta)
values ('00000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001', '2027-03-01', '2027-03-05');
insert into cliente_mensal (empresa_id, cliente_id, inicio)
values ('00000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001', '2027-01-01');
insert into cliente_mensal_pet (empresa_id, cliente_mensal_id, pet_id)
select '00000000-0000-0000-0000-000000000001', m.id, (select id from pet where cliente_id = 'c1000000-0000-0000-0000-000000000001' limit 1)
from cliente_mensal m where m.cliente_id = 'c1000000-0000-0000-0000-000000000001';
-- Parcerias: só o admin vê
insert into parceiro (id, empresa_id, nome) values ('9a000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'Parceiro teste');
insert into cliente_parceiro (empresa_id, cliente_id, parceiro_id)
values ('00000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001', '9a000000-0000-0000-0000-000000000001');
-- NF do cliente (U60): a van lê o cliente do atendimento dela, mas não o CPF/CNPJ
insert into cliente_nf (empresa_id, cliente_id, emite_nf, nf_documento, nf_nome)
values ('00000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001', true, '12345678909', 'Tomador A');
insert into preco_cliente_vigencia (empresa_id, preco_cliente_id, valor, vigencia_inicio)
select empresa_id, id, 130, '2027-01-01' from preco_cliente where empresa_id = '00000000-0000-0000-0000-000000000001' limit 1;
insert into parcela_historico (empresa_id, data, descricao, nf) values ('00000000-0000-0000-0000-000000000001', '2026-11-01', 'LOJA 01 DE 02', '1');
-- Semana de pagamento: só o admin vê
insert into semana_pagamento (empresa_id, prestador_id, semana)
select empresa_id, id, '2026-11-30' from prestador where empresa_id = '00000000-0000-0000-0000-000000000001' limit 1;
insert into semana_extra (empresa_id, semana_pagamento_id, valor, motivo)
select empresa_id, id, 10, 'Extra' from semana_pagamento where empresa_id = '00000000-0000-0000-0000-000000000001' limit 1;
insert into vale (empresa_id, prestador_id, data, valor, origem)
select empresa_id, id, '2026-11-30', 10, 'carlos' from prestador where empresa_id = '00000000-0000-0000-0000-000000000001' limit 1;
-- Despesas do mês: só o admin vê
insert into lancamento_financeiro (id, empresa_id, data, mes, categoria_id, valor, divisao)
select 'df000000-0000-0000-0000-000000000001', empresa_id, '2026-12-02', '2026-12-01', id, 90, 'uma'
from categoria_gasto where empresa_id = '00000000-0000-0000-0000-000000000001' limit 1;
insert into lancamento_rateio (empresa_id, lancamento_id, van_id, valor)
select empresa_id, 'df000000-0000-0000-0000-000000000001', id, 90 from van
where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Van 1';
-- Extrato do banco (U28): só o admin vê
insert into extrato_linha (id, empresa_id, conta_id, mes, data_lancamento, data_movimento, historico, valor, chave, tipo)
select 'e7000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', c.id, '2026-12-01', '2026-12-02', '2026-12-02', 'DEB PIX CHAVE', -90, 'x', 'fornecedor'
from conta_bancaria c where c.empresa_id = '00000000-0000-0000-0000-000000000001' limit 1;
insert into extrato_vinculo (empresa_id, linha_id, lancamento_id, valor)
values ('00000000-0000-0000-0000-000000000001', 'e7000000-0000-0000-0000-000000000001', 'df000000-0000-0000-0000-000000000001', 90);
insert into extrato_regra (empresa_id, pessoa, tipo) values ('00000000-0000-0000-0000-000000000001', '|X', 'cliente');
insert into extrato_saque_destino (empresa_id, linha_id, tipo, texto, valor) values ('00000000-0000-0000-0000-000000000001', 'e7000000-0000-0000-0000-000000000001', 'outro', 'Teste', 10);
insert into extrato_cliente (empresa_id, linha_id, cliente_id, pagamento_id, valor) select p.empresa_id, 'e7000000-0000-0000-0000-000000000001', f.cliente_id, p.id, 20 from pagamento p join fatura f on f.id = p.fatura_id where p.fatura_id = 'fa000000-0000-0000-0000-000000000001' limit 1;
-- Fatura do cartão pela metade: só o admin vê
insert into fatura_cartao_rascunho (empresa_id, cartao_id, mes, estado)
select empresa_id, id, '2026-11-01', '{}' from cartao where empresa_id = '00000000-0000-0000-0000-000000000001' limit 1;
-- Planilhas do contador de antes do app: só o admin vê
insert into contador_antes (empresa_id, tipo, abas) values ('00000000-0000-0000-0000-000000000001', 'cartao', '[]');
-- Reservas de férias: só o admin vê
insert into reserva (id, empresa_id, prestador_id, valor_mensal, mes_inicio)
select 'de000000-0000-0000-0000-000000000001', empresa_id, id, 100, '2026-12-01' from prestador
where empresa_id = '00000000-0000-0000-0000-000000000001' limit 1;
insert into reserva_van (empresa_id, reserva_id, van_id, percentual)
select empresa_id, 'de000000-0000-0000-0000-000000000001', id, 100 from van
where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Van 1';
insert into reserva_movimento (empresa_id, reserva_id, tipo, valor, mes, data, vans)
values ('00000000-0000-0000-0000-000000000001', 'de000000-0000-0000-0000-000000000001', 'guardado', 100, '2026-12-01', '2026-12-01', '{}');

-- Empresa B: alguns registros para conferir que ficam invisíveis
insert into cliente (empresa_id, nome, cep) values ('00000000-0000-0000-0000-00000000000b', 'Cliente B', '01001000');
insert into prestador (empresa_id, nome, funcao, forma_pagamento)
values ('00000000-0000-0000-0000-00000000000b', 'Prestador B', 'tosador', 'diaria');
insert into tabela_preco (empresa_id, nome, vigencia_inicio)
values ('00000000-0000-0000-0000-00000000000b', 'Tabela B', '2026-01-01');

-- ================================================================ catálogo
select is(
  (select array_agg(c.relname::text order by 1) from pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
      and c.relname not in (select tabela from teste.lista)),
  null,
  'toda tabela de public está classificada em "van lê" ou "van não lê" neste teste'
);

select is(
  (select array_agg(c.relname::text order by 1) from pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
      and c.relname not in ('empresa', 'usuario', 'log_alteracao')
      and not exists (select 1 from pg_policy p where p.polrelid = c.oid and p.polname = 'admin_tudo')),
  null,
  'toda tabela de negócio tem a política admin_tudo'
);

select is(
  (select array_agg(c.relname || '.' || p.polname order by 1) from pg_policy p
     join pg_class c on c.oid = p.polrelid
    where c.relnamespace = 'public'::regnamespace and p.polcmd <> 'r'
      and coalesce(pg_get_expr(p.polqual, p.polrelid), '') || coalesce(pg_get_expr(p.polwithcheck, p.polrelid), '')
          not like '%is_admin()%'),
  null,
  'nenhuma política de escrita sem is_admin()'
);

select is(
  (select array_agg(c.relname::text order by 1) from pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relkind in ('v', 'm')
      and (has_table_privilege('authenticated', c.oid, 'insert')
        or has_table_privilege('authenticated', c.oid, 'update')
        or has_table_privilege('authenticated', c.oid, 'delete'))),
  null,
  'nenhuma view de public aceita escrita pela API'
);

select is(
  (select array_agg(p.oid::regprocedure::text order by 1) from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and has_function_privilege('anon', p.oid, 'execute')
      and not exists (select 1 from pg_depend d where d.classid = 'pg_proc'::regclass
                       and d.objid = p.oid and d.deptype = 'e')),
  array['fatura_publica(text)'],
  'visitante sem login só executa a função da página da fatura (T52)'
);

select is(
  (select array_agg(c.relname::text order by 1) from pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v', 'm', 'S')
      and (has_table_privilege('anon', c.oid, 'select') or has_table_privilege('anon', c.oid, 'insert')
        or has_table_privilege('anon', c.oid, 'update') or has_table_privilege('anon', c.oid, 'delete')
        or has_table_privilege('anon', c.oid, 'truncate')
        or (c.relkind = 'S' and has_sequence_privilege('anon', c.oid, 'usage')))),
  null,
  'visitante sem login não tem privilégio em tabela, view nem sequence'
);

select is(
  (select array_agg(c.relname::text order by 1) from pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
      and has_table_privilege('authenticated', c.oid, 'truncate')),
  null,
  'usuário logado não pode TRUNCATE (não passa pela RLS)'
);

select ok(
  not (select prosecdef from pg_proc where oid = 'public.preco_vigente(uuid,uuid,date)'::regprocedure),
  'preco_vigente respeita a RLS (não é security definer)'
);

select columns_are('public', 'v_prestador_equipe', array['id', 'nome', 'funcao'],
  'v_prestador_equipe só tem id, nome e função (nenhum valor)');
select columns_are('public', 'v_tipo_comissao_equipe', array['id', 'nome', 'servico_id', 'marcada_pela_equipe'],
  'v_tipo_comissao_equipe não tem valor');

-- ================================================================ admin da empresa A
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

select is(
  -- preco_raca: saiu em 130002 (sempre vazia)
  (select array_agg(tabela order by 1) from teste.lista where tabela <> 'preco_raca' and teste.contar(tabela) = 0),
  null,
  'admin vê linhas em todas as tabelas'
);

select is(
  (select array_agg(tabela order by 1) from teste.lista
    where tabela <> 'empresa'
      and teste.contar(tabela, 'empresa_id is distinct from ''00000000-0000-0000-0000-000000000001''') > 0),
  null,
  'admin não vê nenhuma linha de outra empresa'
);

select is(teste.contar('empresa'), 1::bigint, 'admin vê só a própria empresa');

select is(
  teste.tentar($$insert into cliente (nome, cep) values ('Novo Pelo Admin', '09750002')$$),
  'ok', 'admin cadastra cliente sem informar empresa_id'
);
select is(
  (select empresa_id from cliente where nome = 'Novo Pelo Admin'),
  '00000000-0000-0000-0000-000000000001'::uuid,
  'empresa_id é preenchido com a empresa do admin'
);
select is(
  teste.tentar($$insert into tabela_preco (nome, vigencia_inicio) values ('Reajuste', '2027-01-01')$$),
  'ok', 'admin cadastra tabela de preço'
);
select is(
  teste.afetadas($$update prestador set observacoes = 'ok' where nome = 'Ex-prestador'$$),
  1::bigint, 'admin altera prestador'
);
select is(
  teste.afetadas($$delete from cliente where nome = 'Novo Pelo Admin'$$),
  1::bigint, 'admin apaga cliente'
);
select is(
  preco_vigente('b0000000-0000-0000-0000-000000000001',
                (select id from servico where nome = 'Banho'), '2026-12-02'),
  80.00::numeric, 'admin calcula o preço vigente'
);
select is(
  teste.tentar($$insert into cliente (empresa_id, nome, cep)
                 values ('00000000-0000-0000-0000-00000000000b', 'Intruso', '09750003')$$),
  '42501', 'admin não grava na outra empresa'
);
select is(
  teste.tentar($$insert into log_alteracao (tabela, operacao) values ('x', 'INSERT')$$),
  '42501', 'ninguém grava no log pela API'
);

-- ================================================================ van da empresa A
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';

select is(
  (select array_agg(tabela order by 1) from teste.lista
    where grupo = 'van_nao_le' and teste.contar(tabela) > 0),
  null,
  'van não lê preços, comissões, prestadores, mês financeiro nem log'
);

select is(
  (select array_agg(tabela order by 1) from teste.lista
    where grupo = 'van_le' and teste.contar(tabela) = 0),
  null,
  'van lê os cadastros liberados'
);

select is(teste.contar('usuario'), 1::bigint, 'van vê só o próprio usuário');

select is(
  (select array_agg(tabela order by 1) from teste.lista
    where grupo = 'van_le' and tabela <> 'empresa'
      and teste.contar(tabela, 'empresa_id is distinct from ''00000000-0000-0000-0000-000000000001''') > 0),
  null,
  'van não vê nada de outra empresa'
);

select is(
  (select array_agg(tabela order by 1) from teste.lista
    where teste.tentar(format('insert into public.%I default values', tabela)) <> '42501'),
  null,
  'van não insere em nenhuma tabela'
);

select is(
  (select array_agg(tabela order by 1) from teste.lista
    where teste.afetadas(format('update public.%I set %I = %I', tabela,
                                case tabela when 'empresa' then 'id' else 'empresa_id' end,
                                case tabela when 'empresa' then 'id' else 'empresa_id' end)) <> 0
       or teste.afetadas(format('delete from public.%I', tabela)) <> 0),
  null,
  'van não altera nem apaga em nenhuma tabela'
);

select is(
  (select count(*)::int from v_prestador_equipe where nome in ('Ex-prestador', 'Prestador B')),
  0, 'van vê só prestadores ativos da própria empresa na view'
);
select ok((select count(*) from v_prestador_equipe) > 0, 'van vê os prestadores ativos (só id e nome)');
select ok((select count(*) from v_tipo_comissao_equipe) > 0, 'van vê os tipos de comissão sem valor');

select is(
  teste.tentar($$update v_tipo_comissao_equipe set nome = 'hack'$$),
  '42501', 'van não altera tipo de comissão pela view'
);
select isnt(
  teste.tentar($$delete from v_prestador_equipe$$),
  'ok', 'van não apaga prestador pela view'
);

select is(
  preco_vigente('b0000000-0000-0000-0000-000000000001',
                (select id from servico where nome = 'Banho'), '2026-12-02'),
  null::numeric, 'para a van, preco_vigente devolve vazio'
);

-- ================================================================ visitante sem login
reset role;
set local role anon;
set local request.jwt.claims = '';

select is(teste.tentar('select 1 from public.cliente'), '42501', 'anon não lê cliente');
select is(teste.tentar('select 1 from public.v_prestador_equipe'), '42501', 'anon não lê a view de prestadores');
select is(
  teste.tentar($$select public.preco_vigente(gen_random_uuid(), gen_random_uuid(), current_date)$$),
  '42501', 'anon não executa preco_vigente'
);

-- ================================================================ admin da empresa B
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000003","session_id":"e0000000-0000-0000-0000-000000000003"}';

select is(
  (select array_agg(tabela order by 1) from teste.lista
    where tabela <> 'empresa'
      and teste.contar(tabela, 'empresa_id = ''00000000-0000-0000-0000-000000000001''') > 0),
  null,
  'admin da outra empresa não vê nada da empresa A'
);
select is(
  teste.afetadas($$update cliente set nome = 'x' where empresa_id = '00000000-0000-0000-0000-000000000001'$$)
  + teste.afetadas($$delete from prestador where empresa_id = '00000000-0000-0000-0000-000000000001'$$),
  0::bigint, 'admin da outra empresa não altera nem apaga dados da empresa A'
);
select is(
  teste.tentar($$update cliente set empresa_id = '00000000-0000-0000-0000-000000000001'$$),
  '42501', 'admin não move registro para outra empresa'
);

-- ================================================================ usuário inativo
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000004","session_id":"e0000000-0000-0000-0000-000000000004"}';

select is(
  (select array_agg(tabela order by 1) from teste.lista
    where tabela <> 'usuario' and teste.contar(tabela) > 0),
  null,
  'usuário desativado não vê nada (só o próprio registro de usuário)'
);
select is(
  teste.tentar($$insert into cliente (nome, cep) values ('Pelo inativo', '09750004')$$),
  '42501', 'usuário desativado não grava'
);

reset role;
select * from finish();
rollback;
