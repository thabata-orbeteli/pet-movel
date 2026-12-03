# Decisões para a Thábata revisar

Cada decisão tomada sem você vem para cá. Nível **A** (estrutural ou bloqueante) fica no topo; **B** (reversível) embaixo.

Para responder, escreva na linha "Situação": `aprovada` ou `trocar por: …`. A próxima sessão aplica.

## Nível A

## Nível B

## D-002 · B · 2026-12-02 · T01 Estrutura do projeto
Dúvida: a fila pedia `supabase/config.toml`, mas o Supabase CLI atual (3.x) cria `supabase/config.jsonc`. Além disso, nas sessões na nuvem o Supabase local não sobe (as imagens Docker são bloqueadas), então os testes do banco não rodariam aqui.
Escolhi: manter o `config.jsonc` padrão do CLI 3.x. Criei `scripts/banco_local/testar.sh`, que testa migrations, seed e pgTAP num Postgres comum com um imitador mínimo do Supabase (`shim_supabase.sql`). O GitHub Actions continua testando no Supabase de verdade a cada push e é ele que vale.
Alternativa: fixar o CLI 2.x para ter `config.toml`; ou depender só do Actions para testar o banco.
Se estiver errado: trocar o arquivo de configuração é rápido; o imitador pode ser apagado sem afetar nada em produção.
Arquivos: supabase/config.jsonc, scripts/banco_local/, .github/workflows/testes.yml, CLAUDE.md (Comandos)
Situação: aguardando Thábata

## Resolvidas

## D-001 · A · 2026-12-02 · Escala da van
Dúvida: você disse que cada van leva uma pessoa só para banho e tosa (a banhista ou o José Bispo). Mas a tela de planejamento desenhada antes mostra a Van 2 com "Larissa, José Bispo e Rubens" (banhista + tosador + motorista).
Escolhi: os requisitos seguem o que você disse (motorista + 1 pessoa). O banco não vai impedir 2 pessoas; se acontecer, a comissão de hidratação ou de G fica pendente para o Carlos decidir.
Alternativa: tratar banhista + tosador juntos como caso normal, com a regra "hidratação e G vão para a banhista quando o tosador estiver junto".
Se estiver errado: muda só a regra de quem recebe a comissão, sem mudar o banco.
Arquivos: docs/requisitos.md (Escala, Comissões)
Situação: resolvida em 02/12 — sempre 2 pessoas: motorista + banhista, ou motorista + tosador; nunca banhista e tosador juntos.

