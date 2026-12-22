# Subir o sistema para outro pet móvel (instalação separada)

Cada pet móvel novo ganha **a sua própria instalação**: um projeto Supabase só dele, um site só dele no Cloudflare Pages e o mesmo código deste repositório. Nada é compartilhado com a Studio Pet Móvel (nem banco, nem logins, nem backup). O passo a passo detalhado de cada painel está em `docs/publicacao.md`; aqui fica só o que muda para outra empresa.

## Antes de começar

- **Supabase, plano grátis:** cada conta tem **2 projetos grátis ativos**. A Studio Pet Móvel já usa um; a segunda empresa cabe na mesma conta, a terceira precisa de outra conta do Supabase (ou do plano pago). Projeto grátis sem uso por uma semana é pausado; o backup diário (passo 8) conta como uso.
- **Cloudflare Pages, plano grátis:** um projeto do Pages por empresa, apontando para este mesmo repositório (cada um com as suas variáveis).
- **GitHub:** os workflows "Publicar banco" e "Backup" leem os segredos de **um** projeto Supabase. Para a segunda empresa, use um fork ou cópia do repositório com os segredos dela (assim um push publica nas duas instalações só se as duas tiverem o código novo).
- Tenha em mãos: nome, razão social, CNPJ, chave Pix, e-mail, site, WhatsApp, nome do responsável, quantas vans, serviços e preços, cores e logo.

## 1. Projeto Supabase

Siga `docs/publicacao.md` passos 1 e 2 com outro nome de projeto (ex.: `pet-movel-<empresa>`), região São Paulo, cadastro aberto desligado e "Confirm email" desligado. Crie os segredos `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD` e `SUPABASE_PROJECT_REF` no repositório dessa empresa e rode **Actions → Publicar banco**. Isso aplica todas as migrations de `supabase/migrations/` e publica a função `acessos`.

Em Supabase → Edge Functions → Secrets (vale para a função `acessos`), crie `DOMINIO_LOGIN` com o domínio dos e-mails internos de login dessa empresa (ex.: `acesso.<dominio-da-empresa>`). Sem ele vale `acesso.studiopetmovel.com.br`.

## 2. Dados iniciais sem dados reais da Studio

**Não rode o `supabase/seed.sql` como está:** ele traz a empresa, os prestadores, os valores, os fornecedores e os feriados municipais da Studio Pet Móvel. Faça uma cópia fora do repositório (ex.: `dados/seed-<empresa>.sql`; a pasta `dados/` não sobe para o git) e nela:

| Bloco do seed | O que fazer |
| --- | --- |
| `insert into public.empresa` | trocar todos os campos pelos da nova empresa (nome, razão social, CNPJ, chave Pix, e-mail, site, WhatsApp, `pix_nome` e `pix_cidade` no limite do BR Code, `nome_responsavel`). Pode manter o id `00000000-…-0001`: cada instalação tem o seu banco |
| `van` | deixar uma linha por van que a empresa tem |
| `servico`, `tipo_comissao` | conferir nomes e valores com a empresa |
| `categoria_gasto` (todos os blocos) | manter (são a lista padrão de categorias) |
| `prestador`, `prestador_valor`, `prestador_comissao` | **apagar** (são as pessoas da Studio; a empresa cadastra as dela em Prestadores) |
| `feriado` nacionais e estaduais (SP) | manter se a empresa for de SP; senão, trocar os estaduais |
| `feriado` municipais | **apagar** e cadastrar os da cidade da empresa em Vans e região › Feriados |
| `raca` | manter |
| `fornecedor` | **apagar** |
| `cartao`, `conta_bancaria` | manter (são genéricos; a empresa completa nos cadastros) |

Rode a cópia no **SQL Editor** do projeto novo, uma vez só.

## 3. Primeiro administrador

Siga `docs/publicacao.md` passo 4, trocando `acesso.studiopetmovel.com.br` pelo `DOMINIO_LOGIN` do passo 1 e `'Carlos'` pelo nome do responsável. Os outros logins (vans) ele cria na tela Acessos.

## 4. Nome, responsável e domínio de login no site (U40, U41)

São variáveis do build (lista em `web/.env.example`), usadas antes do login; depois do login, nome e responsável vêm da tabela `empresa` (Configurações › Empresa):

| Variável | Valor |
| --- | --- |
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` | do projeto novo (Project Settings → API; só a chave pública, nunca a `service_role`) |
| `VITE_NOME_EMPRESA` | nome que aparece na tela Entrar, no título da página e no app instalado |
| `VITE_NOME_CURTO` | nome curto do app instalado no celular (opcional; vazio = `VITE_NOME_EMPRESA`) |
| `VITE_DOMINIO_LOGIN` | o mesmo valor do `DOMINIO_LOGIN` da função `acessos` |
| `VITE_NOME_RESPONSAVEL` | nome do responsável nos textos antes do login (ex.: fatura pública) |

## 5. Cores e logo (U42)

Tudo está descrito em `docs/tema.md`: cores e fontes no bloco `@theme static` de `web/src/index.css` e os ícones em `web/public/marca/` (`favicon.svg`, `pwa-192.png`, `pwa-512.png`, mesmos nomes). Como são arquivos do repositório, a troca fica no fork/cópia da empresa.

## 6. Site no Cloudflare Pages

Siga `docs/publicacao.md` passo 5 com um projeto do Pages novo (raiz `web`, build `npm run build`, saída `dist`, `NODE_VERSION` = `22`) e as variáveis do passo 4 acima em Production e Preview. Ligue o domínio da empresa em **Custom domains** e coloque esse endereço em Supabase → Authentication → URL Configuration → Site URL.

## 7. Conferir

- Entrar com o login do administrador: o nome da empresa e as cores certas aparecem.
- Configurações › Empresa mostra os dados novos; Prestadores e Fornecedores começam vazios.
- Criar um login de van em Acessos e entrar com ele no celular.

## 8. Backup diário

Siga `docs/publicacao.md` passo 9 no repositório dessa empresa, com chaves **próprias** (outro par `chave_privada.pem`/`chave_publica.pem`) e o `SUPABASE_DB_URL` do projeto novo. Teste abrir o primeiro backup no mesmo dia. Restauração: passo 10.

## A trava do `empresa_id`

Toda tabela do schema `public` tem `empresa_id not null` e RLS ligada. O teste `supabase/tests/database/132_empresa_id_rls.test.sql` reprova tabela nova fora dessa regra; as exceções estão escritas no próprio teste, com o motivo (`empresa`; `log_alteracao` só no `empresa_id`, que pode ser nulo). Isso mantém aberta a opção de, um dia, várias empresas dividirem o mesmo banco.
