-- R59 · Cidade do Pix = São Bernardo do Campo (D-068), no limite de 15 caracteres do BR Code
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(2);
select is((select pix_cidade from empresa where id = '00000000-0000-0000-0000-000000000001'), 'SAO BERNARDO DO',
          'cidade do Pix da Studio Pet Móvel');
select throws_ok($$update empresa set pix_cidade = 'SAO BERNARDO DO CAMPO' where id = '00000000-0000-0000-0000-000000000001'$$,
                 '23514', null, 'mais de 15 caracteres é recusado');

select * from finish();
rollback;
