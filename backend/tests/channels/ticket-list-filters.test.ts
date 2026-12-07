import { describe, expect, it } from "vitest";

import { CHANNEL_SQL, QUICK_SQL, filterConditions, orderOf, parseListFilters } from "../../src/helpers/TicketListFilters";

// Filtros da caixa nova (ESP-025, T04). Dados fictícios.
const sqlOf = (f: any, now = new Date("2027-02-12T15:00:00Z")): string[] => filterConditions(f, now).map((c: any) => String(c.val));

describe("filtros da lista de conversas", () => {
  it("aceita só os valores das listas fechadas; o resto é ignorado (nunca erro nem texto livre no SQL)", () => {
    expect(parseListFilters({ channel: "instagram", window24: "closed", lastFrom: "2027-02-01", lastTo: "2027-02-10", order: "waiting" }))
      .toEqual({ channel: "instagram", window: "closed", lastFrom: "2027-02-01", lastTo: "2027-02-10", order: "waiting" });
    expect(parseListFilters({ channel: "x'; DROP TABLE \"Tickets\"; --", window24: "talvez", lastFrom: "ontem", lastTo: "2027-13-45", order: "nome" })).toEqual({});
    expect(parseListFilters({ order: "recent", channel: ["instagram"], window24: 1 })).toEqual({});
    expect(parseListFilters(undefined)).toEqual({});
  });

  it("um canal fora da lista nunca entra no SQL, mesmo se chegar por outro caminho", () => {
    expect(sqlOf({ channel: "x'; DROP TABLE y; --" })).toEqual([]);
  });

  it("sem filtro não acrescenta nenhuma condição nem muda a ordem", () => {
    expect(sqlOf({})).toEqual([]);
    expect(orderOf({})).toBeNull();
  });

  it("cada filtro é uma condição a mais sobre o ticket; a janela vale só nos canais que têm janela", () => {
    const [channel] = sqlOf({ channel: "whatsapp_cloud" });
    expect(channel).toContain('"Ticket"."whatsappId"');
    expect(channel).toContain("'whatsapp_cloud'");
    const [open] = sqlOf({ window: "open" });
    const [closed] = sqlOf({ window: "closed" });
    for (const c of [open, closed]) {
      expect(c).toContain("'whatsapp_cloud', 'instagram', 'messenger'");
      expect(c).toContain('wm."fromMe" = false');
      expect(c).toContain('wm."isDeleted" = false');
      // the same contact on the same number, as the rule of the send
      expect(c).toContain('wt."contactId" = "Ticket"."contactId"');
      expect(c).toContain('wt."whatsappId" = "Ticket"."whatsappId"');
      expect(c).toContain("'2027-02-11T15:00:00.000Z'::timestamptz");
    }
    expect(open).not.toContain("NOT EXISTS (SELECT 1 FROM \"Messages\"");
    expect(closed).toContain("NOT EXISTS (SELECT 1 FROM \"Messages\"");
    expect(sqlOf({ lastFrom: "2027-02-01", lastTo: "2027-02-10" }).length).toBe(2);
  });

  it("ordem: mais antigas, ou quem espera há mais tempo (a última mensagem é da pessoa) primeiro", () => {
    expect(orderOf({ order: "oldest" })!.map((o: any) => o[1])).toEqual(["ASC"]);
    const waiting = orderOf({ order: "waiting" })!;
    expect(waiting.length).toBe(2);
    expect(String(waiting[0][0].val)).toContain("lastMessageFromMe");
  });

  it("atalhos (C2): só os três nomes; o erro olha a própria mensagem e a agendada, a pendente da conversa ou do contato", () => {
    for (const quick of ["ia", "erro", "agendadas"] as const) {
      expect(parseListFilters({ quick })).toEqual({ quick });
      expect(sqlOf({ quick })).toEqual([QUICK_SQL[quick]]);
    }
    expect(parseListFilters({ quick: "todas'; --" })).toEqual({});
    expect(sqlOf({ quick: "outra" })).toEqual([]);
    expect(QUICK_SQL.erro).toContain('em."id" = "Ticket"."lastMessageId"');
    expect(QUICK_SQL.erro).toContain('em."ack" = -1');
    expect(QUICK_SQL.agendadas).toContain(`sc."status" = 'pending'`);
    expect(QUICK_SQL.agendadas).toContain('sc."ticketId" IS NULL AND sc."contactId" = "Ticket"."contactId"');
    expect(Object.keys(CHANNEL_SQL)).toEqual(["whatsapp", "whatsapp_cloud", "instagram", "messenger", "telegram", "webchat"]);
  });
});
