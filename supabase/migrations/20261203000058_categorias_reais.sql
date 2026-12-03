-- 0058 · Categorias reais das despesas do mês (T67; resposta da Thábata na D-080.8, 03/12)
-- Grupos com o fornecedor na descrição; DAS continua fixa (0057). Só acrescenta: nada é apagado nem renomeado;
-- nome que já existe (ex.: "Diversos", das duas) fica como está.
insert into public.categoria_gasto (empresa_id, nome, ordem, uso)
select e.id, c.nome, c.ordem, 'mes'
from public.empresa e, (values
  ('Contador',20),('Produtos',21),('Laços, bandanas e toalhas',22),('Sistemas e telefone',23),('Impostos',24),
  ('Combustível',25),('Estacionamento',26),('Alimentação',27),('Manutenção',28),('Rastreador',29),
  ('Transporte',30),('Diversos',31)
) c(nome, ordem)
on conflict (empresa_id, nome) do nothing;
