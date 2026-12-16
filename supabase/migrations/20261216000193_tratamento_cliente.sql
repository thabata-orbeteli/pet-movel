-- 0193 · Nome de tratamento do cliente (Thábata 16/12): opcional, ex.: "Dona Lola", "Sr. Rafael".
-- Aparece no app e no "Olá, …" da cobrança. Não vai para a planilha de controle.
alter table public.cliente add column tratamento text check (tratamento is null or length(btrim(tratamento)) between 1 and 40);
comment on column public.cliente.tratamento is 'Como chamar o cliente na cobrança (ex.: Dona Lola). Opcional.';
notify pgrst, 'reload schema';
