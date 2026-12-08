# Empresa da instalação (revenda)

Cada cliente que compra o sistema tem **uma instalação só dele**: o mesmo código, com banco de dados e servidor próprios. Por isso os dados
da empresa são configurações simples (tabela `Settings`) e nada aqui mistura duas empresas: os leads, as conversas e as pessoas de um
cliente ficam no banco dele e nunca aparecem na instalação de outro (LGPD: isolamento por banco separado, não por filtro).

## O que é configurável

CRM → Configurações → **Empresa e marca** (só o administrador; `GET/PUT /company`):

| Campo | Chave | Onde aparece |
|---|---|---|
| Nome da empresa | `company_name` | Telas, e-mails, propostas, páginas públicas. Vazio: a instalação ainda não foi configurada. |
| Razão social, CNPJ | `company_legal_name`, `company_cnpj` | Páginas públicas e documentos. O CNPJ é conferido (dígitos verificadores). |
| Logo | `company_logo` | Telas, login, portal. PNG, JPG ou WebP até 1 MB (SVG não: pode carregar script). Sem logo, aparece o nome. |
| Cores | `company_color`, `company_color_accent` | Cor principal e de destaque do tema claro. Vazio: as cores do sistema. |
| Frase de rodapé | `company_footer` | Login, portal e páginas públicas. |
| Suporte | `support_email`, `support_phone` | Contato mostrado nas telas e páginas. |
| Redes sociais | `social_instagram`, `social_facebook`, `social_linkedin` | Ícones no rodapé do site público. Só `https://` e do próprio site da rede (instagram.com, facebook.com/fb.com/fb.me, linkedin.com/lnkd.in; `ERR_COMPANY_SOCIAL`). Vazio: o ícone não aparece. Uma variável `VITE_SITE_INSTAGRAM`, `VITE_SITE_FACEBOOK` ou `VITE_SITE_LINKEDIN` do deploy, quando existe, vale primeiro. |
| Como o nome aparece | `company_article` | "a" (da Rede X), "o" (do Grupo X) ou vazio (de Rede X), nos e-mails. |
| Fuso horário | `appTimezone` | Todo "hoje", todo limite de dia e toda data mostrada (backend `getAppTz()`, frontend `appTz()`). |

A parte pública (`GET /company/public`, sem login) traz só a marca e os contatos: o login e as páginas públicas precisam dela. O logo é
servido em `GET /company/logo` (com o tipo certo e `nosniff`). O frontend guarda a última marca no navegador para mostrar o logo na hora.

## Textos que antes citavam a operação atual

Os trechos fixos com o nome da operação atual passaram a vir da configuração:

- **Nome da empresa** (`helpers/Company`: `brandName()`, `brandFooter()`, `ofBrand()`): cabeçalho e rodapé dos e-mails, remetente padrão,
  formulário público de leads, login, portal do aluno, página de curso, Central do Afiliado (textos de divulgação usam `{{instituicao}}`),
  relatório acadêmico, site público (razão social, CNPJ e contato vêm da empresa; variáveis `VITE_SITE_*` continuam valendo primeiro).
- **Agente comercial pronto:** a chave do modelo é `graduacao_comercial` (a antiga, com o nome da operação, continua aceita e cria o
  mesmo agente; nada gravado muda).
- **Nome da instituição que a IA usa** (`institutionName()`, Configurações → Geral): sem nome escolhido, o nome da empresa, senão
  "nossa instituição". Agente comercial pronto, fluxos prontos, gerador de fluxos, pesquisa NPS e textos do MEC.
- **Logo dos e-mails e do formulário:** o logo da empresa (PNG ou JPG); sem logo, o nome em texto.
- **Respostas rápidas:** variável `{{empresa}}`.
- **Feriados de Rondônia:** só quando o fuso da empresa é `America/Porto_Velho`. O fuso do texto que a IA recebe ("fuso de …") segue o da empresa.

## Regras do MEC e conteúdo educacional pronto

`mec_rules_enabled` (Configurações → Empresa e marca, chave "Regras do MEC e conteúdo educacional pronto"): ligado na instalação que já
existia, desligado numa nova. Ligado: o agente comercial recebe as regras do MEC e os textos da operação (polos, taxas, calendário), o catálogo
padrão pode ser carregado e as grades que acompanham o sistema são importadas. Desligado: nada disso aparece (`ERR_CATALOG_NOT_AVAILABLE`).
Numa instalação que não é a operação atual, os textos das regras que o agente recebe saem neutros: "os polos liberados para isso" no
lugar das cidades da operação atual, sem o estado e sem a marca (`CommercialServices/OperationText.ts`, QA-R07). A operação atual recebe
os textos como sempre.

## Dados da operação atual

`company_profile = atual` marca a instalação que já existia. Só ela recebe as planilhas de polos, metas e cidades que acompanham o código
(`SeedPoloGoals`, `SeedCoverage`), o bot SESTED pronto e o slogan e o site do relatório acadêmico. Numa instalação nova, a migração
`20270212000002-company-texts` troca os dados que migrações antigas gravavam com o nome da operação atual: a primeira universidade vira
"Instituição principal", três modelos de proposta perdem o nome da operação e duas respostas rápidas passam a usar `{{empresa}}`.

Únicas mudanças visíveis na instalação atual: exemplos de campos (endereços de e-mail de exemplo, "Ex.: Centro", "Polo Centro") e o texto
alternativo de uma foto; a variável nova `{{empresa}}` aparece na lista de variáveis das respostas rápidas.

## Assistente de implantação

`/implantacao` (só o administrador; a página inicial leva até ele enquanto a empresa não tem nome). Cinco passos, cada um "feito" quando os
dados existem (`GET /setup/status`), então dá para sair e voltar:

1. **Empresa:** nome, CNPJ, razão social, rodapé, suporte, artigo, fuso, e as instituições vendidas (renomear a principal e incluir outras).
2. **Polos:** nome, cidade e UF; as metas ficam em Metas dos polos (link no passo).
3. **Funcionários:** convite um a um ou por planilha colada (`Nome;E-mail;Perfil;Polo`), com perfil e polo de cada pessoa.
4. **WhatsApp:** leva a Conexões, onde se conecta o número oficial e os números QR (a escolha do histórico de cada QR é da ESP-016, na mesma tela).
5. **IA (opcional):** cria o agente comercial pelo modelo, com o nome e o tom escolhidos; liga e desliga cada agente.

"Pronta" = empresa, pelo menos um polo, uma pessoa da equipe e uma conexão. Configurações → Prontidão do sistema mostra os mesmos itens no
topo, com o botão para o assistente. O que o assistente deixa opcional só vira **obrigatório** na Prontidão quando a instalação usa: os itens
da Meta (número oficial, webhook, modelos) quando há número oficial cadastrado; a chave de IA quando há agente de IA ligado; o número da
Tutoria quando há tutor na equipe. Antes disso são recomendações (um cliente só com números QR fica "pronto" nos dois lugares). Na operação
atual, que usa os três, nada muda. Depois do login, a página inicial leva o administrador de uma instalação sem empresa ao assistente.

**Primeiro acesso e polos.** Sem nenhum polo ativo, a página inicial do administrador abre o assistente no passo **Polos**
(`/implantacao?passo=polos`), antes do resto. "Fazer depois" fica guardado para a pessoa (`polosSetupLater` em `/me/preferences`) e o
"Comece aqui" continua cobrando. Cada polo tem nome, cidade/UF e o **código no SIAA** (opcional, 1 a 10 dígitos, sem repetir; só o
administrador do sistema informa, no cadastro ou em Configurações › Boletos dos alunos). Com a área de boletos ligada, "Comece aqui" e
Prontidão mostram ao administrador "Falta o código SIAA de N polos".

## Convite de funcionário

`POST /invites` (administração; coordenação só para os próprios polos e nunca para administrador ou coordenação) cria a pessoa com uma senha
que ninguém conhece e um link de **uso único**, válido por **7 dias** (o mesmo fluxo de "Esqueci minha senha", `PasswordResets.purpose =
invite`). A pessoa abre o link, vê "Crie a sua senha" e entra. Com o e-mail configurado o link vai por e-mail; só o **administrador** recebe
também o link na tela, para enviar de outro jeito (uma instalação nova ainda não tem e-mail). O convite da **coordenação** vai só por e-mail:
sem e-mail configurado, é recusado (`ERR_MAIL_NOT_CONFIGURED`) e ninguém é criado. `POST /invites/:userId/resend` gera um link novo (o
antigo deixa de valer) só para convite **pendente**: quem já criou a senha, entrou ou pediu "Esqueci minha senha" recebe 409
(`ERR_INVITE_NOT_PENDING`), sem link. A coordenação reenvia para quem está em qualquer um dos seus polos (a pessoa pode estar em mais de um).
A pessoa convidada já entra no time do polo escolhido.

**Tela Usuários** (administração e coordenação): o botão **Convidar** abre o mesmo convite, com o que cada um pode escolher vindo de
`GET /invites` (a coordenação vê só os perfis fora da gestão e só os seus polos, e o polo é obrigatório; sem e-mail configurado, o convite
fica bloqueado com o aviso para pedir ao administrador). Quem ainda não criou a senha aparece com **Convite pendente** (ou **Convite
vencido**, depois dos 7 dias) e o botão **Reenviar convite**, só nessas linhas: o administrador vê o link novo na tela, a coordenação recebe
"Novo convite enviado por e-mail". `GET /invites` traz à coordenação só os convites pendentes dos seus polos, sem a gestão.

## Primeiro administrador

Não há cadastro público (`userCreation = disabled`). O primeiro administrador nasce das variáveis do ambiente na criação da instalação:
`ADMIN_EMAIL`, `ADMIN_PASSWORD` (8+ caracteres) e `ADMIN_NAME`, lidas por `scripts/bootstrap-production.js` a cada início do contêiner
(cria só se não existir). Sem elas, um administrador com senha aleatória é criado e a senha aparece uma única vez no log.

**Instalação de cliente (ESP-017):** `ADMIN_EMAIL`, `ADMIN_NAME` e `ADMIN_INVITE=true`, **sem senha**. O administrador nasce com uma senha
que ninguém conhece e recebe o convite (o mesmo link de uso único, 7 dias) por e-mail. O link **nunca** vai para o log: sem e-mail
configurado, o log diz "Convite não enviado: configure o e-mail ou gere o link com `node scripts/admin-invite-link.js <email>`", e esse
comando manual imprime um link novo (o anterior deixa de valer). Idempotente: com o administrador já criado, nada muda.

## Instalação nova x instalação que já existia

- **Instalação nova** (banco vazio + migrações): nenhuma marca, nome, fuso ou texto de outro cliente. O fuso é o `APP_TIMEZONE` do servidor,
  senão Brasília. O administrador preenche a empresa (Configurações → Empresa e marca, ou o assistente de implantação).
- **Instalação que já existia** (a migração `20270212000001-company-profile` encontra pessoas cadastradas): recebe como configuração os
  valores que antes estavam escritos no código (nome, logo do sistema, rodapé, fuso, regras do MEC ligadas), **só onde nada foi escolhido**.
  As telas, os textos e o fuso ficam iguais aos de antes.
- `COMPANY_PROFILE=atual` faz a migração tratar um banco vazio como a instalação atual: as suítes de ponta a ponta usam isso para provar que a
  operação atual não muda; a suíte `company-e2e.js` roda sem ele (instalação nova).

## App da Meta da revenda
O WhatsApp oficial em um clique usa, em cada cliente, o app da Meta da revenda (`META_APP_ID`, `META_APP_SECRET`, `META_ES_CONFIG_ID`, postos
pelo dono em `deploy/tenants/config.env` e levados a cada instalação). O administrador do cliente vê "Configurado pela revenda" e pode trocar
por um app próprio. Detalhes: `docs/WHATSAPP-NUMEROS.md`, "Revenda: um app da Meta para todos os clientes".

## Testes

- `backend/tests/channels/company.test.ts`: CNPJ, validação dos campos, parte pública.
- `backend/scripts/company-e2e.js` (`npm run test:company`, CI "instalação nova e empresa"): migração na instalação que já existia (sem
  trocar o que foi escolhido), instalação nova sem marca, permissões, validação, fuso, logo (tipos, tamanho, troca e remoção).
- `frontend/src/__tests__/company-brand.test.js`: logo do sistema, logo enviado, nome sem logo, fuso.
- `frontend/src/__tests__/setup-assistant.test.js`: planilha da equipe, passos do assistente, convite com o link.
- `backend/scripts/new-install-journey.js` (`npm run test:journey`, local, não roda no CI): a jornada de um cliente novo **pelas telas**, do
  jeito real (banco vazio, migrações, administrador por convite, API em modo de produção sem as chaves de teste, build de produção das telas):
  senha pelo convite, assistente nos 5 passos, número QR com a escolha do histórico (ESP-016), convidados entrando, Prontidão igual ao
  assistente, varredura do menu do administrador, do `/site` e da Central do Afiliado (textos, títulos e **imagens**, inclusive a hashtag das
  legendas), prévia dos e-mails, modelos de agente de IA (com as chaves), um agente comercial criado com as Regras do MEC ligadas (QA-R07) e
  dados do banco sem nenhuma menção à operação atual; na tela Usuários, o
  administrador reenvia um convite pendente e vê o link novo (o antigo deixa de valer), a coordenação convida no seu polo sem ver o link (o
  convite chega por e-mail, num servidor de e-mail de teste), reenvia, e com todos dentro não sobra nenhum "Reenviar convite". Tudo descartável.
- `company-e2e.js`, assistente: de 0 a pronta (empresa, polo, dois convidados, conexão; a prontidão confirma), convite de uso único que vence
  e é cancelado por um novo, ninguém entra antes de criar a senha, recorte por polo (coordenação só nos seus polos, nunca a gestão),
  e-mail repetido, perfil desconhecido; o primeiro administrador vem das variáveis do ambiente.
- `backend/tests/channels/company-texts.test.ts`: e-mails da instalação atual iguais; nenhum e-mail de uma instalação nova cita a operação
  atual; nome, artigo, rodapé e cor da empresa; feriados de Rondônia só no fuso de Rondônia.
- `company-e2e.js` também confere, numa instalação nova: universidades, modelos de proposta, respostas rápidas, configurações, fluxos e
  agentes prontos (prompt e base de conhecimento), todos os e-mails e o formulário público sem nenhuma menção à operação atual.
