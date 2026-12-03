-- 0064 · Cidade do Pix (R59; resposta da Thábata na D-068): São Bernardo do Campo.
-- O campo 60 do BR Code aceita até 15 caracteres, sem acento: 'SAO BERNARDO DO'.
-- Só troca o valor provisório ('SAO PAULO' da 0045/seed) ou vazio; cidade já ajustada à mão fica.
update public.empresa set pix_cidade = 'SAO BERNARDO DO'
where pix_cidade is null or pix_cidade = 'SAO PAULO';
