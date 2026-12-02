# Meta Lead Ads → CRM: configuração

Leads dos Formulários Instantâneos (Facebook/Instagram Lead Ads) entram sozinhos no CRM pelo
endpoint `POST /api/meta-leadgen` (código: `web/api/_lib/metaWebhook.js`, servido pela função
`lead-intake` via rewrite no `vercel.json`). Cada lead vira um cliente
(ou é ligado a um cliente existente pelo telefone/e-mail) + um negócio na primeira etapa do
pipeline, com origem **"Meta Lead Ad"**, campanha (`campaign_id`/`campaign_name`, usados no
relatório de ROI) e uma nota com as respostas extras (prazo, serviço quando não bate com um
serviço do CRM) e formulário / conjunto / anúncio de onde veio.

URL do webhook (produção): **`https://www.fialhohomeimprovement.site/api/meta-leadgen`**
(use exatamente o host que responde sem redirecionar — a Meta não segue redirects).

Dados atuais: Página Wish Cabinets `102603379538335`, formulário `2211372183589131`,
empresa no CRM `wish_cabinets`.

---

## Ordem recomendada

1. Subir o código (merge deste branch) e configurar as variáveis de ambiente (passo 5) **antes**
   de cadastrar o webhook — a Meta testa a URL na hora (passo 3).
2. Depois seguir os passos 1 → 6.

## 1. Criar (ou escolher) o app da Meta

1. Em <https://developers.facebook.com/apps> → **Criar app**.
2. Tipo/caso de uso: **Business** (ou "Outro" → "Business"). Associe o app ao **portfólio
   empresarial que é dono da Página Wish Cabinets**. Isso importa: se o app e a Página estão no
   mesmo portfólio, o acesso padrão (Standard Access) basta e **não precisa de App Review**.
3. Em **Configurações do app → Básico**: preencha a URL da Política de Privacidade (pode usar
   `https://www.fialhohomeimprovement.site/book/wish-cabinets/privacy`), categoria e ícone.
   Anote o **App Secret** (vai para `META_APP_SECRET`).
4. Coloque o app em modo **Live (Ativo)**. Em modo Desenvolvimento a Meta só entrega webhooks de
   leads de teste / de pessoas com função no app — leads reais do público não chegam.

## 2. Permissões

O token usado precisa destas permissões:

| Permissão | Para quê |
|---|---|
| `leads_retrieval` | ler o lead (`GET /{leadgen_id}`) |
| `pages_manage_metadata` | inscrever a Página no webhook do app |
| `pages_show_list` | listar as Páginas e pegar o token da Página |
| `pages_read_engagement` | exigida pela Meta junto com as anteriores |
| `pages_manage_ads` | a Meta pede para leitura de leads em várias versões da API — inclua; se a leitura der erro de permissão sem ela, este é o motivo |

**App Review:** não é necessário se o app pertence ao mesmo portfólio empresarial da Página e o
token é de um admin/usuário do sistema desse portfólio (Standard Access). Só é necessário
(Advanced Access + App Review + Verificação do Negócio) se o app for de **outro** portfólio
(ex.: da agência) e precisar acessar Páginas de clientes.

**Acesso a leads:** em **Configurações do Negócio → Integrações → Acesso a leads**, confira se a
Página não restringe CRMs. Se houver restrição, adicione este app e o usuário/usuário do sistema
que gera o token. Se isso estiver bloqueado, o Graph devolve erro de permissão mesmo com tudo certo.

## 3. Token da Página de longa duração (não expira)

**Opção A — Usuário do sistema (recomendada, não depende de uma pessoa):**

1. **Configurações do Negócio → Usuários → Usuários do sistema → Adicionar** (função Admin).
2. **Atribuir ativos**: a Página Wish Cabinets (controle total) e o app.
3. **Gerar novo token**: escolha o app, validade **Nunca**, marque as permissões do passo 2.
4. Com esse token, pegue o token da Página:
   `GET https://graph.facebook.com/v24.0/me/accounts?fields=id,name,access_token&access_token=<TOKEN_DO_USUÁRIO_DO_SISTEMA>`
   → copie o `access_token` da linha com id `102603379538335`.

**Opção B — Pelo Graph API Explorer (<https://developers.facebook.com/tools/explorer>):**

1. Selecione o app, "Token de usuário", marque as permissões do passo 2, **Gerar token**.
2. No Depurador de Token (<https://developers.facebook.com/tools/debug/accesstoken>) clique
   **Estender token de acesso** → token de usuário de 60 dias.
3. Com esse token longo: `GET /me/accounts?fields=id,name,access_token` → o `access_token` da
   Página gerado a partir de um token longo **não expira**.

Em qualquer opção, cole o token da Página no Depurador de Token e confirme: Tipo **Page**,
Expira **Nunca**, permissões presentes. Esse é o `META_PAGE_ACCESS_TOKEN`.
O token só pode ir para a variável de ambiente — nunca em código, planilha ou chat.

## 4. Webhook: cadastrar e inscrever a Página

1. No painel do app → **Webhooks** (adicione o produto se não existir) → objeto **Page** →
   **Assinar este objeto**:
   - URL de callback: `https://www.fialhohomeimprovement.site/api/meta-leadgen`
   - Token de verificação: o mesmo valor de `META_VERIFY_TOKEN`
   - **Verificar e salvar** (se falhar: o deploy com a variável ainda não está no ar, ou o token
     digitado é diferente).
2. Na lista de campos do objeto Page, **assine o campo `leadgen`**.
3. Inscreva a Página no app (com o token da Página):
   `POST https://graph.facebook.com/v24.0/102603379538335/subscribed_apps?subscribed_fields=leadgen&access_token=<TOKEN_DA_PÁGINA>`
   → resposta `{"success": true}`. Confira com
   `GET /102603379538335/subscribed_apps` (o app deve aparecer com `leadgen`).

## 5. Variáveis de ambiente (Vercel, projeto `web` → Settings → Environment Variables, Production)

| Variável | Valor |
|---|---|
| `META_APP_SECRET` | App Secret do app (Configurações → Básico). Valida a assinatura `X-Hub-Signature-256` e gera o `appsecret_proof`. |
| `META_VERIFY_TOKEN` | Uma string aleatória longa que você inventa; a mesma digitada no cadastro do webhook. |
| `META_PAGE_ACCESS_TOKEN` | Token da Página do passo 3. |
| `META_LEADGEN_PAGES` | `102603379538335:wish_cabinets` (formato `idDaPágina:idDaEmpresaNoCRM`, várias separadas por vírgula). |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Já existem no projeto (mesmas do `/book` e `/api/lead-intake`). |

Variáveis novas só valem para deploys novos: depois de salvar, faça **Redeploy** do último deploy
de produção. Sem `META_APP_SECRET` o endpoint recusa tudo (403); sem `META_VERIFY_TOKEN` a
verificação falha.

## 6. Testar

1. **Ferramenta de teste de Lead Ads:** <https://developers.facebook.com/tools/lead-ads-testing>
   → escolha a Página e o formulário → (apague o lead de teste anterior, se houver) → **Criar
   lead** → **Rastrear status**: deve mostrar o envio para o app com resposta **200**.
   - Os leads dessa ferramenta vêm com dados fictícios (`<test lead: dummy data for ...>`), sem
     e-mail/telefone válido; o endpoint responde 200 mas **não cria** o lead e registra
     `meta-leadgen <id>: no name plus valid US phone or email ... skipped` nos logs da Vercel
     (projeto `web` → Logs, filtro `meta-leadgen`). Isso já prova assinatura, token e mapeamento
     de Página.
2. **Teste ponta a ponta:** envie o formulário de verdade pelo anúncio (com dados reais seus,
   telefone dos EUA ou e-mail válido). Em poucos segundos aparece no CRM: cliente + negócio com
   origem "Meta Lead Ad" e nota com prazo/anúncio. Depois apague o cliente de teste.
3. Logs esperados na Vercel: `meta-leadgen <id>: saved`. Erros (`Graph API 400/403: ...`)
   indicam token/permissão/Acesso a leads — a Meta reenvia automaticamente por algumas horas,
   então depois de corrigir o lead entra sozinho (sem duplicar).

## Observações

- Se existir um Zap/cenário do Make "Facebook Lead Ads" mandando a mesma Página para
  `/api/lead-intake`, desligue-o para não receber o lead duas vezes.
- O serviço só preenche o serviço do negócio quando a resposta bate com um serviço cadastrado na
  empresa (Serviços no CRM). As opções atuais do formulário ("Full kitchen remodel", "Custom
  cabinets or built-ins", ...) não batem com os serviços de exemplo ("Kitchen Cabinets", ...): o
  negócio fica sem serviço e a resposta vai para a nota como `Service asked: ...`. Para preencher
  automaticamente, cadastre serviços com esses nomes no CRM.
- Lead de formulário não é consentimento de marketing por SMS/e-mail: nenhum registro de
  consentimento é criado (igual ao `/api/lead-intake`).
- Versão da Graph API fixada em `v24.0` (`web/api/_lib/metaLeadgen.js`, `GRAPH_VERSION`).
