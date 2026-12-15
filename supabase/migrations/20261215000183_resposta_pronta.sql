-- 0183 · Respostas prontas do e-mail (Tata 15/12, funções do Outlook): textos salvos para respostas que se repetem
-- ("segue a fatura", "horários disponíveis"). No menu E-mail, "Inserir resposta pronta" põe o texto na mensagem. Só o admin.
create table public.resposta_pronta (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null default priv.empresa_id() references public.empresa(id),
  titulo      text not null check (length(btrim(titulo)) between 1 and 80),
  texto       text not null check (length(btrim(texto)) between 1 and 10000),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (empresa_id, titulo)
);
comment on table public.resposta_pronta is 'Texto salvo para inserir em e-mails (respostas que se repetem).';

select priv.preparar_tabela('public.resposta_pronta'::regclass);
select priv.politica_admin('public.resposta_pronta'::regclass);

insert into priv.modo_teste_tipo (tabela, rotulo, ordem, lancamento, no_menu, descricao) values
('resposta_pronta', 'Resposta pronta de e-mail', 19, false, true, $d$t.titulo$d$);
