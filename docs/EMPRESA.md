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
| Fuso horário | `appTimezone` | Todo "hoje", todo limite de dia e toda data mostrada (backend `getAppTz()`, frontend `appTz()`). |

A parte pública (`GET /company/public`, sem login) traz só a marca e os contatos: o login e as páginas públicas precisam dela. O logo é
servido em `GET /company/logo` (com o tipo certo e `nosniff`). O frontend guarda a última marca no navegador para mostrar o logo na hora.

## Instalação nova x instalação que já existia

- **Instalação nova** (banco vazio + migrações): nenhuma marca, nome, fuso ou texto de outro cliente. O fuso é o `APP_TIMEZONE` do servidor,
  senão Brasília. O administrador preenche a empresa (Configurações → Empresa e marca, ou o assistente de implantação).
- **Instalação que já existia** (a migração `20270212000001-company-profile` encontra pessoas cadastradas): recebe como configuração os
  valores que antes estavam escritos no código (nome, logo do sistema, rodapé, fuso, regras do MEC ligadas), **só onde nada foi escolhido**.
  As telas, os textos e o fuso ficam iguais aos de antes.
- `COMPANY_PROFILE=atual` faz a migração tratar um banco vazio como a instalação atual: as suítes de ponta a ponta usam isso para provar que a
  operação atual não muda; a suíte `company-e2e.js` roda sem ele (instalação nova).

## Testes

- `backend/tests/channels/company.test.ts`: CNPJ, validação dos campos, parte pública.
- `backend/scripts/company-e2e.js` (`npm run test:company`, CI "instalação nova e empresa"): migração na instalação que já existia (sem
  trocar o que foi escolhido), instalação nova sem marca, permissões, validação, fuso, logo (tipos, tamanho, troca e remoção).
- `frontend/src/__tests__/company-brand.test.js`: logo do sistema, logo enviado, nome sem logo, fuso.
