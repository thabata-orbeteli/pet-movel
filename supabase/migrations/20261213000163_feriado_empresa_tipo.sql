-- U51 · Dia da empresa (sem expediente / meio expediente) em Cadastros › Feriados.
-- Só o "add value": o valor novo não pode ser usado na mesma transação em que é criado; a coluna e as funções
-- que o usam estão na migration seguinte (20261213000164_meio_expediente.sql).
alter type public.abrangencia add value if not exists 'empresa';
