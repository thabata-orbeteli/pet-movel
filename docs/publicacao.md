# Publicação — passo a passo da Thábata

Duas partes: o **banco** (Supabase, plano grátis) e o **site** (Cloudflare Pages). Depois da configuração, cada push na `main` com os testes passando aplica sozinho as migrations novas no Supabase e publica a função de acessos (workflow "Publicar banco"). O site se publica sozinho pelo Cloudflare.

> Depois da primeira publicação, nenhuma migration já aplicada pode ser editada: toda mudança no banco vira uma migration nova.

## 1. Supabase

1. Em [supabase.com](https://supabase.com), crie o projeto **pet-movel** no plano Free, região **South America (São Paulo)**. Guarde a **senha do banco** que você escolher.
2. Anote o **Project ref**: é o código de 20 letras no endereço do painel (`supabase.com/dashboard/project/<ref>`).
3. **Authentication → Sign In / Providers → Email**:
   - desligue **Allow new users to sign up** (só a tela de Acessos cria logins);
   - desligue **Confirm email** (os e-mails dos logins são internos e não recebem mensagem).
4. Crie um token de acesso em **Account → Access Tokens** (nome: `github-pet-movel`).

## 2. Segredos no GitHub

No repositório, **Settings → Secrets and variables → Actions → New repository secret**, crie os três:

| Nome | Valor |
| --- | --- |
| `SUPABASE_ACCESS_TOKEN` | o token do passo 1.4 |
| `SUPABASE_DB_PASSWORD` | a senha do banco do passo 1.1 |
| `SUPABASE_PROJECT_REF` | o ref do passo 1.2 |

Depois, em **Actions → Publicar banco → Run workflow**, rode uma vez. Ele cria todas as tabelas e publica a função `acessos`. (Sem os segredos, o workflow só avisa e não faz nada.)

## 3. Dados iniciais (uma vez só)

No painel do Supabase, **SQL Editor → New query**: cole o conteúdo de `supabase/seed.sql` e clique **Run**. Isso cria a empresa, as 3 vans, serviços, comissões, raças, prestadores e categorias. Não rode de novo (daria erro de duplicado).

## 4. Primeiro login de administrador (uma vez só)

Os outros logins se criam na tela **Acessos**; o primeiro tem de ser feito à mão:

1. **Authentication → Users → Add user → Create new user**
   - e-mail: `admin@acesso.studiopetmovel.com.br` (para o Carlos) e, de novo, `dev@acesso.studiopetmovel.com.br` (para você);
   - senha: a que cada um vai usar;
   - marque **Auto Confirm User**.
2. **SQL Editor**, rode:

```sql
insert into public.usuario (id, empresa_id, login, nome, perfil)
select id, '00000000-0000-0000-0000-000000000001', split_part(email, '@', 1),
       case split_part(email, '@', 1) when 'admin' then 'Carlos' else 'Thábata' end, 'admin'
from auth.users
where email in ('admin@acesso.studiopetmovel.com.br', 'dev@acesso.studiopetmovel.com.br')
on conflict (id) do nothing;
```

3. Pronto: na tela de login, o Carlos digita `admin` e a senha. Os logins `VAN 01`, `VAN 02` e `VAN 03` ele cria em **Acessos**.

## 4b. Migrar a AGENDA.xlsx (uma vez só)

> **Ainda não rode:** a revisão encontrou que a versão atual duplicaria parte da agenda (tarefas R21 e R22 na fila). Este aviso sai quando elas estiverem feitas.

No seu computador, com Python 3 instalado, na pasta do repositório:

1. Copie a planilha para `dados/AGENDA.xlsx` (a pasta `dados/` nunca vai para o GitHub).
2. `pip install -r scripts/requirements.txt`
3. `python3 scripts/migrar_agenda.py dados/AGENDA.xlsx --inicio AAAA-MM-DD` (a segunda-feira em que a agenda nova começa a valer).
4. Abra `dados/saida/conferencia_agenda.csv` e confira os casos listados (mensais e avulsos entram à mão).
5. No Supabase, **SQL Editor**: cole `dados/saida/migracao_agenda.sql` e clique **Run**. Os clientes entram marcados "completar endereço" e os pets como "Pet 1", "Pet 2"… para acertar na ficha.

## 4c. Importar os WhatsApps da agenda do celular (depois do 4b)

1. Exporte os contatos do celular (.vcf) ou do Google Contatos (.csv) para `dados/contatos.vcf` (ou `.csv`).
2. No Supabase, **SQL Editor**: rode a consulta que está no topo de `scripts/importar_contatos.py` e baixe o resultado como CSV em `dados/clientes.csv`.
3. `python3 scripts/importar_contatos.py dados/contatos.vcf dados/clientes.csv`
4. Confira `dados/saida/conferencia_contatos.csv` (casos sem certeza ficam de fora para cadastrar à mão).
5. **SQL Editor**: cole `dados/saida/importacao_contatos.sql` e clique **Run** (rodar de novo não duplica).

## 5. Site no Cloudflare Pages

1. Em [dash.cloudflare.com](https://dash.cloudflare.com) → **Workers & Pages → Create → Pages → Connect to Git**, escolha `thabata-orbeteli/pet-movel`.
2. Configuração do build:

| Campo | Valor |
| --- | --- |
| Production branch | `main` |
| Root directory | `web` |
| Build command | `npm run build` |
| Build output directory | `dist` |

3. **Environment variables** (Production e Preview):

| Nome | Onde pegar |
| --- | --- |
| `VITE_SUPABASE_URL` | Supabase → Project Settings → API → Project URL |
| `VITE_SUPABASE_ANON_KEY` | Supabase → Project Settings → API → chave `anon` / publishable (a pública; **nunca** a `service_role`) |
| `NODE_VERSION` | `22` |

4. **Save and Deploy**. Depois, em **Custom domains**, ligue um subdomínio (sugestão: `app.studiopetmovel.com.br`); o Cloudflare mostra o registro CNAME a criar no DNS.
5. De volta ao Supabase, **Authentication → URL Configuration → Site URL**: coloque o endereço do site (ex.: `https://app.studiopetmovel.com.br`).

## 6. Instalar no celular da van

Abra o endereço do site no Chrome do celular, entre com `VAN 01` e a senha, e toque em **Instalar app** (ou menu ⋮ → Adicionar à tela inicial). O celular fica logado.

## Se algo falhar

- **Workflow "Publicar banco" vermelho:** abra o log; erro de senha ou de ref = confira os segredos. Erro de SQL = uma migration nova falhou; nada é aplicado pela metade (cada migration roda numa transação).
- **Tela de login diz "O sistema ainda não está ligado ao banco":** faltam as variáveis `VITE_SUPABASE_*` no Cloudflare (passo 5.3); depois de acertar, refaça o deploy.
