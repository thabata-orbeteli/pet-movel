# Studio Pet Móvel — sistema de gestão

Sistema web (PWA) para a Studio Pet Móvel: agenda das 3 vans, app da equipe, cobrança, pagamento de prestadores e financeiro.

## Leia antes de qualquer tarefa

1. `docs/protocolo.md` — como trabalhar sozinho, escolher modelo, registrar decisões.
2. `docs/fila.md` — a fila de tarefas. Pegue a primeira tarefa disponível.
3. `docs/requisitos.md` — fonte da verdade do produto. Leia **só a seção da tarefa**. Guarda só a regra atual: quando uma regra muda, apague a antiga e escreva a nova no lugar (o histórico fica no git).
4. `docs/telas/<Tela>.dc.html` — referência visual da tela da tarefa (HTML estático com dados de exemplo). As telas são anteriores às decisões de 02/12; **onde contradizem `requisitos.md`, vale o requisito**. Conhecidas: banhista e tosador juntos na mesma van (Main, CaixaVan, VanAtendimento); "Quem deu o banho?" ao marcar G, toques Cheguei/Comecei/Devolvi e "Avisar que chegou" pelo WhatsApp (VanAtendimento) — valem o botão único "No local → Iniciado → Finalizado → Entregue", o "Avisar o Carlos" e a van sem telefone de cliente; "Competência de 01/11 a 28/11" (Fechamento, Relatorios) — a fatura e o mês financeiro são do mês do calendário.
5. `docs/padrao-telas.md` — padrão de telas, relatórios e nomes (vale para toda tela nova ou alterada).

## Stack

- Banco: Supabase (Postgres, RLS, Realtime, Storage), plano grátis. Migrations em `supabase/migrations/`, seed em `supabase/seed.sql`.
- Front: React + Vite + TypeScript + Tailwind, PWA, em `web/`.
- Scripts: Python em `scripts/` (migrações de planilha, contatos, backup).
- Hospedagem: Cloudflare Pages (publicação feita pela Thábata).

## Comandos

Na raiz (`npm ci` uma vez):

- Banco local (precisa de Docker): `npx supabase start` / `npx supabase db reset` (aplica migrations e `seed.sql`)
- Testes do banco: `npx supabase test db` (arquivos em `supabase/tests/database/*.test.sql`)
- Testes do banco **sem Docker** (sessões na nuvem, onde as imagens do Supabase não baixam): `scripts/banco_local/testar.sh` — sobe um Postgres temporário com um imitador mínimo do Supabase (`scripts/banco_local/shim_supabase.sql`: papéis anon/authenticated/service_role, `auth.users`, `auth.uid()`), aplica migrations e seed e roda o pgTAP. Precisa de `postgresql-16-pgtap` (`apt-get install -y postgresql-16-pgtap`). Para rodar num horário simulado (ex.: madrugada): `RELOGIO='2026-12-04 00:30:00 -03' scripts/banco_local/testar.sh` (precisa de `faketime`). Para simular um usuário logado: `set local role authenticated; set local request.jwt.claims = '{"sub":"<uuid>"}';`
- Backup e restauração (ida e volta num Postgres temporário): `scripts/banco_local/testar_restauracao.sh`
- Front: `cd web && npm ci` e depois `npm run dev` / `npm run build` / `npm test`
- Scripts Python: `pip install -r scripts/requirements.txt` e `python3 -m unittest discover scripts/testes` (amostras sintéticas em `scripts/amostras/`)
- Cloudflare Pages grátis: 500 publicações por mês. Junte ajustes num push só e, em commit que não mexe em `web/`, comece a mensagem com `[CF-Pages-Skip]`.
- GitHub Actions, cada um só quando a sua parte muda (repositório privado: 2.000 minutos/mês): `testes.yml` ("Testes", pgTAP no Supabase de verdade, quando muda `supabase/`; o "Publicar banco" vem depois dele), `front.yml` (testes e build do front, quando muda `web/`), `scripts.yml` (Python, quando muda `scripts/`) e `limpar-branches.yml` (a cada push na main, apaga as branches cujo trabalho já está nela).

## Regras que não se negociam

- Português do Brasil em tudo que o usuário vê.
- Toda tabela tem `empresa_id`, RLS, auditoria (`priv.preparar_tabela`), política (`priv.politica_admin`) e chaves estrangeiras presas à mesma empresa (`priv.fk_empresa`; o teste `005_fk_empresa` cobra).
- A equipe da van **nunca** lê preço, comissão, fatura de outro cliente ou dado de prestador (exceção aprovada pela Thábata em 05/12: nome e função de quem está ativo, para as listas Motorista/Profissional). Garantir no banco, com teste.
- Nunca editar uma migration já aplicada em produção; criar uma nova. (Até a primeira publicação, as migrations de 2026-12-01 ainda podem ser editadas.)
- Sem segredos no código. Chaves só em variáveis de ambiente.
- Listas suspensas com busca para toda opção vinda de cadastro; digitar só nomes novos, valores e comentários.
- Botões grandes (mínimo 44 px) e poucos toques no app da van.
- Identidade: amarelo #FDB934, cinza-escuro #2B2B2E, cinza-claro #BCBDBF; Barlow Condensed (títulos) e Source Sans 3 (texto).

## Dados reais

Planilhas e exportações com dados de clientes **não entram no repositório** (pasta `dados/` está no `.gitignore`). Scripts de migração são testados com amostras sintéticas em `scripts/amostras/`.
