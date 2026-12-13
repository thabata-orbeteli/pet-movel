-- U41 · Nome do responsável configurável (fase 2: vender para outros pet móveis).
-- Os textos da tela ("Avisar o Carlos", "Fale com o Carlos", assinatura do lembrete…) usam este nome; vazio = "o administrador".
-- Todos da empresa já leem a linha da empresa (política empresa_le); só o admin altera (empresa_admin_altera).
-- Textos gravados pelo banco (avisos, motivos de alerta) não mudam: servem de comparação.
alter table public.empresa
  add column nome_responsavel text check (nome_responsavel is null or length(btrim(nome_responsavel)) between 1 and 40);

comment on column public.empresa.nome_responsavel is
  'Nome de quem administra, usado nos textos da tela (ex.: "Avisar o Carlos"). Nulo = "o administrador".';

-- A instalação de hoje já usava "Carlos" nos textos; instalação nova não tem linha aqui (o seed decide).
update public.empresa set nome_responsavel = 'Carlos' where nome_responsavel is null;
