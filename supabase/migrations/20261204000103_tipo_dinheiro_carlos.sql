-- 0103 · Tipo novo de movimento do caixa: dinheiro que o Carlos deixou na van (U12)
-- Só o "add value": o valor novo não pode ser usado na mesma transação em que é criado; as funções que o usam
-- estão na 0104.

alter type public.tipo_movimento add value if not exists 'dinheiro_carlos';
