# Polos

Cadastro, equipe e cidades atendidas ficam em **Configurações > Polos e equipes** (`/configuracoes?secao=polos`, administração e coordenação). As regras de quem vê os
leads de cada polo estão em `docs/ROTAS.md`; como o agente descobre o polo, em `docs/AGENTE-COMERCIAL.md`.

## Cursos que este polo pode oferecer (marco do EAD)

Com as novas regras do EAD, cada polo só pode vender os cursos e os formatos para os quais está autorizado.

- **Onde marcar:** Polos e equipes → botão **Cursos** no cartão do polo. Para cada curso ativo do catálogo há duas caixas: **EAD** e
  **Semipresencial**. O cartão mostra "Pode oferecer N cursos" ou "Pode oferecer todos os cursos".
- **Quem marca:** a administração (qualquer polo) e a coordenação **daquele polo** (`GET/PUT /polos/:id/offers`, rota da gestão; o
  controlador recusa com 403 a coordenação de outro polo). Consultor e tutor não veem nem mudam.
- **É por adesão:** polo **sem nada marcado vende tudo**, como antes. Basta marcar um curso para a regra valer naquele polo. "Desmarcar
  todos" desliga a regra.
- **Tabela:** `PoloCourseOffers` (`poloId`, `courseId`, `modality` = `ead` ou `semipresencial`; única por polo, curso e formato).
- **Uma só função decide:** `backend/src/services/PoloServices/Offers.ts`
  - `checkPoloOffer(poloId, courseId, formato)`: sem linhas no polo, tudo liberado; com linhas, o curso precisa estar marcado no
    formato do curso (EAD ou semipresencial). Formato desconhecido ou fora desses dois: vale o curso marcado em qualquer formato.
  - O formato vem do curso (`Courses.modality`) e, sem ele, do lead (`Leads.modality`).

### Onde a regra vale

| Onde | O que acontece |
|---|---|
| Proposta (`ProposalController`) | Criar (`POST /proposals`) e enviar (`POST /proposals/:id/send`) para lead de polo com restrição, com curso ou formato não marcado, é recusado com `ERR_POLO_COURSE_NOT_OFFERED`. A prévia (`POST /proposals/preview`) devolve `offer` com o aviso, e a tela da proposta mostra o aviso e trava "Enviar ao candidato" antes de enviar. Proposta avulsa (sem lead) não tem polo e não é conferida. |
| Agente comercial (`CommercialServices/Turn.ts`) | Diz, sem o modelo e sem prometer nada, que o curso não é oferecido naquele polo e passa a conversa ao consultor (motivo `polo_offer`, "Curso não oferecido no polo" na Central do agente). |

Testes: `backend/tests/channels/polo-offers.test.ts` (a regra) e o cenário "o que o polo pode vender" em `backend/scripts/analytics-e2e.js`
(polo com cursos marcados recusa a proposta de outro curso, polo sem nada marcado aceita tudo, envio recusado depois da restrição).

## Gatilhos do funil (CRM → Automatizar) e polos
- A administração cria gatilhos para qualquer polo, inclusive sem a condição de polo. Isso não mudou.
- A coordenação vê e altera só os gatilhos cuja condição "Do polo" é um dos seus polos. O polo é obrigatório (sem ele: 400 `ERR_AUTOMATION_POLO`; polo de fora: 403).
- "Mudar o responsável" só aceita pessoas da equipe desse polo.
- Na execução, um gatilho criado pela coordenação nunca alcança lead de outro polo: nem ao entrar na etapa, nem em "Aplicar aos que já estão", nem numa execução já agendada. "Passar para" alguém de fora da equipe do polo do lead é pulado, e o rodízio usa só a equipe desse polo.
- Isso vale também para gatilhos antigos da coordenação sem polo: o limite vem dos polos de quem criou o gatilho.
