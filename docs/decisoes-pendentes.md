# Decisões para a Thábata revisar

Cada decisão tomada sem você vem para cá. Nível **A** (estrutural ou bloqueante) fica no topo; **B** (reversível) embaixo.

Para responder, escreva na linha "Situação": `aprovada` ou `trocar por: …`. A próxima sessão aplica.

Decisão respondida sai deste arquivo (fica no histórico do git; a regra vai para `docs/requisitos.md`). Último número usado: D-197.

## Nível A

## Nível B

## D-197 · B · 2026-12-15 · Notas fiscais do mês (U35)
Dúvida: detalhes de tela que o pedido não definiu.
Escolhi: (1) notas em ordem alfabética pelo nome da nota, numeradas, com a nota sem tomador por último; (2) "Copiar lista" copia um texto só, uma nota por linha ("1. Ana (529.982.247-25): R$ 120,00") e o total no fim; (3) o bloco fica logo abaixo de "Pagamentos para o contador"; (4) a nota sem tomador aparece mesmo com R$ 0,00; (5) cliente marcado sem CPF/CNPJ fica em amarelo com "sem CPF" e um aviso para preencher no cadastro.
Alternativa: um botão de copiar por nota (como na NF dos prestadores); esconder a nota sem tomador quando zerada.
Se estiver errado: pequeno (web/src/lib/relatorios.ts e o bloco NotasFiscais em Relatorios.tsx).
Arquivos: supabase/migrations/20261215000187_notas_fiscais_mes.sql, web/src/paginas/Relatorios.tsx, web/src/paginas/ExtratoBanco.tsx, web/src/lib/relatorios.ts
Situação: aguardando Thábata

## D-196 · B · 2026-12-15 · Raças oficiais e pet idoso (U66)
Dúvida: detalhes que a Thábata não definiu.
Escolhi: (1) idoso a partir de 8 anos pela data de nascimento, igual para cão e gato e para todo porte (a caixa "Pet idoso" marca à mão quem for antes); (2) os pets do Pet Control com "Collie" viraram "Collie Pelo Longo" (o mais comum); (3) nos pets do Pet Control que ganharam raça agora (Bull Terrier, Collie, Pomsky, Dogo Argentino, Buldogue Campeiro, gato Exótico), o porte passou para o porte-padrão da raça (Collie, Dogo e Campeiro foram de M para G); Poodle e Schnauzer continuam sem raça até alguém escolher o tamanho; (4) os nomes antigos da lista viraram o nome oficial com o popular entre parênteses (os ids não mudam, preços de raça continuam ligados).
Alternativa: idade por porte (P 10, M 8, G 7 anos); deixar o porte dos pets como estava.
Se estiver errado: pequeno (IDADE_IDOSO em web/src/lib/pets.ts; porte de 4 pets à mão).
Arquivos: supabase/migrations/20261215000184_racas_oficiais_e_idoso.sql, supabase/seed.sql, docs/racas.md, web/src/lib/pets.ts, web/src/componentes/PetForm.tsx, web/src/paginas/VanDia.tsx
Situação: aguardando Thábata

## D-193 · B · 2026-12-14 · E-mail da empresa no app (envio)
Dúvida: quem tem e-mail e não tem WhatsApp entra na fila de cobrança/extrato?
Escolhi: não. O e-mail é um botão a mais ao lado do WhatsApp; a fila e as pendências continuam como estão (WhatsApp obrigatório no contato pagador e no prestador). O extrato em imagem (quem recebe por hora) continua só pelo WhatsApp.
Alternativa: aceitar só e-mail na fila e mandar a imagem como anexo.
Se estiver errado: pequeno (filaDeEnvio/filaExtratos e o anexo na função).
Arquivos: web/src/componentes/BotaoEmail.tsx, web/src/paginas/EnviarCobrancas.tsx, web/src/componentes/EnvioExtratos.tsx
Situação: aguardando Thábata

## D-194 · B · 2026-12-14 · Mensal sem dia fixo: quando entra e quando fica atrasado
Dúvida: com a regra do mês do calendário (Thábata 14/12: "tira a limitação de um mês exato, mas deixa o mês seguinte"), o que conta como último banho e quando é atrasado?
Escolhi: o último atendimento não cancelado (um encaixe já marcado no futuro também conta, e tira da lista). Aparece no dia 1º do mês seguinte; "Atrasado" quando esse mês acaba sem banho. "Pular este mês" = volta no dia 1º do mês seguinte ao da vez (ou ao de hoje, se já atrasado). Na importação dos roxos, a data da agenda é o último banho e todos entram em janeiro/2027.
Alternativa: contar só atendimento finalizado.
Se estiver errado: pequeno (mensal_vence/mensais_a_encaixar, migration 0180).
Arquivos: supabase/migrations/20261214000180_cliente_mensal_mes_calendario.sql, web/src/paginas/AEncaixar.tsx, web/src/componentes/AgendaFixa.tsx
Situação: aguardando Thábata

## D-195 · B · 2026-12-14 · Outros endereços do cliente (U64)
Dúvida: detalhes do endereço do dia que a Thábata não definiu.
Escolhi: (1) a agenda fixa não tem endereço próprio: o Carlos escolhe o endereço em cada dia ("Editar este dia"); (2) no outro endereço, a van vê o recado daquele endereço no lugar do recado do cadastro (portaria e interfone são do lugar); no endereço só deste dia, nenhum recado; (3) "Remover" desativa (o histórico guarda onde foi); (4) o encaixe fixo em Pendências não pergunta o endereço (usa o do cadastro).
Alternativa: endereço padrão na posição da agenda fixa (mexe na projeção, "Mudar o dia" e encaixe fixo); juntar os dois recados.
Se estiver errado: (1) médio (coluna na recorrência + projeção); (2) e (3) pequenos (web/src/lib/enderecoCliente.ts).
Arquivos: supabase/migrations/20261214000181_endereco_extra.sql, web/src/lib/enderecoCliente.ts, web/src/componentes/EnderecosCliente.tsx, web/src/componentes/EscolherEndereco.tsx
Situação: aguardando Thábata
