import fs from "fs";
import path from "path";
import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

// the cover photos live in a throw-away folder
const uploadDir = vi.hoisted(() => {
  const d = `${String(process.env.TMPDIR || "/tmp").replace(/\/$/, "")}/polo-covers-${process.pid}-${Date.now()}`;
  process.env.UPLOAD_DIR = d;
  return d;
});

const { db, matches, withRowMethods, modelOf, upsertLead, sendApprovedTemplate, queueWebsiteLead } = vi.hoisted(() => {
// Sequelize operators are global symbols (Symbol.for)
const OP_IN = Symbol.for("in");
const OP_GTE = Symbol.for("gte");
const OP_OR = Symbol.for("or");
// In-memory tables for the models the service reads and writes
const db = {
  polos: [] as any[],
  pages: [] as any[],
  links: [] as any[],
  subs: [] as any[],
  courses: [] as any[],
  offers: [] as any[],
  members: [] as any[],
  users: [] as any[],
  leads: [] as any[]
};

// a tiny `where` reader: equality, Op.in, Op.gte, Op.or of equalities
const matches = (row: any, where: any = {}): boolean =>
  Object.keys(where).every(k => {
    const want = where[k];
    if (want && typeof want === "object" && !(want instanceof Date)) {
      if (want[OP_IN]) return (want[OP_IN] as any[]).map(Number).includes(Number(row[k]));
      if (want[OP_GTE]) return new Date(row[k]) >= want[OP_GTE];
      return true;
    }
    return row[k] === want;
  }) && (!where[OP_OR] || (where[OP_OR] as any[]).some(w => matches(row, w)));

const withRowMethods = (row: any, table: any[]) => {
  row.set = (patch: any) => Object.assign(row, patch);
  row.save = vi.fn(async () => row);
  row.destroy = vi.fn(async () => { table.splice(table.indexOf(row), 1); });
  row.increment = vi.fn(async (field: string) => { row[field] = (row[field] || 0) + 1; });
  return row;
};

const modelOf = (key: keyof typeof db) => {
  let next = 1;
  const t = () => db[key];
  return {
    default: {
      findByPk: vi.fn(async (id: number) => t().find(r => r.id === Number(id)) || null),
      findOne: vi.fn(async (q: any = {}) => t().find(r => matches(r, q.where)) || null),
      findAll: vi.fn(async (q: any = {}) => {
        const rows = t().filter(r => matches(r, q.where));
        if (key === "pages") rows.forEach(p => { p.links = db.links.filter(l => l.pageId === p.id); });
        return rows;
      }),
      count: vi.fn(async (q: any = {}) => {
        const rows = t().filter(r => matches(r, q.where));
        if (q.group) {
          const by: Record<string, number> = {};
          rows.forEach(r => { by[r.pageId] = (by[r.pageId] || 0) + 1; });
          return Object.keys(by).map(pageId => ({ pageId: Number(pageId), count: by[pageId] }));
        }
        return rows.length;
      }),
      create: vi.fn(async (data: any) => {
        const row = withRowMethods({ id: 100 + next++, createdAt: new Date(), ...data }, t());
        t().push(row);
        return row;
      }),
      bulkCreate: vi.fn(async (list: any[]) => list.map(data => {
        const row = withRowMethods({ id: 100 + next++, clicks: 0, active: true, ...data }, t());
        t().push(row);
        return row;
      })),
      destroy: vi.fn(async (q: any) => {
        const gone = t().filter(r => matches(r, q.where));
        gone.forEach(r => t().splice(t().indexOf(r), 1));
        return gone.length;
      })
    }
  };
};

// the CRM's own rule (LeadCore.upsertLead): the same phone is the same lead. Here: one lead per phone, so the test sees what the service
// passes to it and how it records a second submission of the same person.
const upsertLead = vi.fn(async (input: any) => {
  const twin = db.leads.find(l => l.phone === input.phone);
  if (twin) return { lead: twin, created: false };
  const lead = { id: 500 + db.leads.length, name: input.name, phone: input.phone, poloId: input.pinPolo ?? null, courseId: input.courseId ?? null, ownerId: null };
  db.leads.push(lead);
  return { lead, created: true };
});
const sendApprovedTemplate = vi.fn(async (..._args: any[]) => "sent");
const queueWebsiteLead = vi.fn(async (..._args: any[]) => null);
return { db, matches, withRowMethods, modelOf, upsertLead, sendApprovedTemplate, queueWebsiteLead };
});

vi.mock("../../src/models/Polo", () => modelOf("polos"));
vi.mock("../../src/models/PoloPage", () => modelOf("pages"));
vi.mock("../../src/models/PoloPageLink", () => modelOf("links"));
vi.mock("../../src/models/PoloPageSubmission", () => modelOf("subs"));
vi.mock("../../src/models/Course", () => modelOf("courses"));
vi.mock("../../src/models/PoloCourseOffer", () => modelOf("offers"));
vi.mock("../../src/models/PoloMember", () => modelOf("members"));
vi.mock("../../src/models/User", () => modelOf("users"));
vi.mock("../../src/models/Lead", () => modelOf("leads"));
vi.mock("../../src/models/Queue", () => ({ default: { findAll: vi.fn(async () => []) } }));
vi.mock("../../src/models/WhatsappQueue", () => ({ default: { findAll: vi.fn(async () => []) } }));
vi.mock("../../src/models/Whatsapp", () => ({ default: { findAll: vi.fn(async () => [{ id: 7, channel: "whatsapp_cloud" }]) } }));
vi.mock("../../src/helpers/AppSettings", () => ({ getSetting: vi.fn(async (_k: string, fallback: string) => fallback) }));
vi.mock("../../src/helpers/LogoFile", () => ({ logoDataUri: () => null }));
vi.mock("../../src/helpers/Institution", () => ({
  institutionById: vi.fn(async (id: number | null) => (id === 2 ? { id: 2, name: "Universidade Dois", shortName: "Uni2", brandColor: "#123456", site: "uni2.edu.br", logoFile: null, isDefault: false } : { id: 1, name: "Universidade Um", shortName: null, brandColor: null, site: null, logoFile: null, isDefault: true })),
  runAsInstitution: async (_inst: any, fn: () => Promise<any>) => fn(),
  courseInstitutionWhere: async () => ({})
}));

vi.mock("../../src/services/CrmServices/LeadCore", () => ({ upsertLead: (input: any) => upsertLead(input) }));
vi.mock("../../src/services/MarketingServices/MetaConversions", () => ({ queueWebsiteLead: (...a: any[]) => (queueWebsiteLead as any)(...a) }));
vi.mock("../../src/services/MarketingServices/WelcomeTemplate", () => ({ sendApprovedTemplate: (...a: any[]) => (sendApprovedTemplate as any)(...a) }));

import {
  CAPTURE_SOURCE, MAX_COVER_BYTES, PHONE_DAILY_MAX, allowedPolos, cleanLinkUrl, countClick, countVisit, coverFileOf, createPage, hrefOf, listPages,
  listSubmissions, pagePreview, phoneHash, publicCapture, publicLinks, removeCover, saveCover, saveLinks, slugify, submitCapture, updatePage, validSlug
} from "../../src/services/MarketingServices/PoloPages";
import publicRoutes from "../../src/routes/poloPagePublicRoutes";

const page = (data: any) => {
  const row = withRowMethods({ id: db.pages.length + 1, institutionId: null, courseId: null, color: null, intro: "", captureEnabled: true, linksEnabled: true, welcomeEnabled: false, welcomeTemplate: null, welcomeLanguage: "pt_BR", ...data }, db.pages);
  db.pages.push(row);
  return row;
};
const ok = { name: "Maria da Silva", phone: "(69) 99999-1234", courseId: 11, consent: true, utm_source: "instagram", utm_medium: "bio", utm_campaign: "vestibular" };

beforeEach(() => {
  Object.values(db).forEach(t => t.splice(0, t.length));
  db.polos.push({ id: 1, name: "Polo Centro", city: "Porto Velho", state: "RO", active: true }, { id: 2, name: "Polo Norte", city: "Ariquemes", state: "RO", active: true }, { id: 3, name: "Polo Fechado", active: false });
  db.courses.push({ id: 11, name: "Pedagogia", modality: "EAD", active: true }, { id: 12, name: "Enfermagem", modality: "Semipresencial", active: true });
  db.members.push({ poloId: 1, userId: 40 }, { poloId: 1, userId: 41 }, { poloId: 2, userId: 42 });
  db.users.push({ id: 40, role: "consultor" }, { id: 41, role: "tutor" }, { id: 42, role: "consultor" });
  upsertLead.mockClear();
  sendApprovedTemplate.mockClear();
  queueWebsiteLead.mockClear();
});

describe("página de captura do polo: o envio público", () => {
  it("cria o lead no polo da página, com a origem, o UTM e os consultores do polo", async () => {
    page({ slug: "polo-centro", poloId: 1, title: "Graduação no Polo Centro" });
    const out = await submitCapture("polo-centro", ok);
    expect(out.status).toBe(200);
    expect(upsertLead).toHaveBeenCalledTimes(1);
    const input = upsertLead.mock.calls[0][0];
    expect(input).toMatchObject({ pinPolo: 1, ownerPool: [40], source: CAPTURE_SOURCE, channel: "form", courseId: 11, phone: "5569999991234", utmSource: "instagram", utmMedium: "bio", utmCampaign: "vestibular" });
    expect(input.consentAt).toBeInstanceOf(Date);
    expect(db.leads[0].poloId).toBe(1);
    // the submission keeps the phone only as a hash
    expect(db.subs).toHaveLength(1);
    expect(db.subs[0]).toMatchObject({ pageId: 1, leadId: db.leads[0].id, created: true, welcome: "off" });
    expect(db.subs[0].phoneHash).toBe(phoneHash("5569999991234"));
    expect(JSON.stringify(db.subs[0])).not.toContain("99999");
  });

  it("a mesma pessoa de novo completa o lead que existe, sem criar outro contato", async () => {
    page({ slug: "polo-centro", poloId: 1, title: "Página" });
    await submitCapture("polo-centro", ok);
    await submitCapture("polo-centro", { ...ok, phone: "69 99999 1234" });
    expect(db.leads).toHaveLength(1);
    expect(db.subs.map(s => s.created)).toEqual([true, false]);
    expect(db.subs[1].leadId).toBe(db.leads[0].id);
  });

  it("campo escondido preenchido (robô): responde que deu certo e não grava nada", async () => {
    page({ slug: "polo-centro", poloId: 1, title: "Página" });
    const out = await submitCapture("polo-centro", { ...ok, website: "http://spam" });
    expect(out).toMatchObject({ status: 200, message: "Recebido" });
    expect(upsertLead).not.toHaveBeenCalled();
    expect(db.subs).toHaveLength(0);
  });

  it("sem o aceite da LGPD, recusa e não grava", async () => {
    page({ slug: "polo-centro", poloId: 1, title: "Página" });
    for (const consent of [false, undefined, "sim"]) {
      const out = await submitCapture("polo-centro", { ...ok, consent });
      expect(out.status).toBe(400);
      expect(out.error).toContain("aceitar");
    }
    expect(upsertLead).not.toHaveBeenCalled();
  });

  it("recusa nome curto e WhatsApp sem DDD", async () => {
    page({ slug: "polo-centro", poloId: 1, title: "Página" });
    expect((await submitCapture("polo-centro", { ...ok, name: "A" })).status).toBe(400);
    expect((await submitCapture("polo-centro", { ...ok, phone: "9999-1234" })).status).toBe(400);
    expect(upsertLead).not.toHaveBeenCalled();
  });

  it("limite por WhatsApp por dia: o seguinte recebe 429 e não vira lead", async () => {
    page({ slug: "polo-centro", poloId: 1, title: "Página" });
    for (let i = 0; i < PHONE_DAILY_MAX; i++) expect((await submitCapture("polo-centro", ok)).status).toBe(200);
    const out = await submitCapture("polo-centro", ok);
    expect(out.status).toBe(429);
    expect(upsertLead).toHaveBeenCalledTimes(PHONE_DAILY_MAX);
  });

  it("curso que o polo não oferece é recusado; a página com curso fixo usa o curso dela", async () => {
    page({ slug: "polo-centro", poloId: 1, title: "Página" });
    db.offers.push({ poloId: 1, courseId: 11, modality: "ead" });
    expect((await submitCapture("polo-centro", { ...ok, courseId: 12 })).status).toBe(400);
    expect((await submitCapture("polo-centro", { ...ok, courseId: undefined })).error).toBe("Escolha o curso de interesse.");
    page({ slug: "pedagogia-centro", poloId: 1, title: "Pedagogia", courseId: 11 });
    expect((await submitCapture("pedagogia-centro", { ...ok, courseId: 12 })).status).toBe(200);
    expect(upsertLead.mock.calls[0][0].courseId).toBe(11);
  });

  it("página desligada, de polo inativo ou com endereço estranho: 404", async () => {
    page({ slug: "desligada", poloId: 1, title: "Página", captureEnabled: false });
    page({ slug: "polo-fechado", poloId: 3, title: "Página" });
    expect((await submitCapture("desligada", ok)).status).toBe(404);
    expect((await submitCapture("polo-fechado", ok)).status).toBe(404);
    expect((await submitCapture("../etc", ok)).status).toBe(404);
    expect(await publicCapture("desligada")).toBeNull();
  });

  it("boas-vindas: desligada por padrão; ligada, sai pelo modelo aprovado", async () => {
    page({ slug: "polo-centro", poloId: 1, title: "Página" });
    await submitCapture("polo-centro", ok);
    expect(sendApprovedTemplate).not.toHaveBeenCalled();
    page({ slug: "com-boas-vindas", poloId: 1, title: "Página", welcomeEnabled: true, welcomeTemplate: "boas_vindas_polo" });
    await submitCapture("com-boas-vindas", { ...ok, phone: "69988887777" });
    expect(sendApprovedTemplate).toHaveBeenCalledTimes(1);
    expect((sendApprovedTemplate.mock.calls[0] as any[])[2]).toBe("boas_vindas_polo");
    expect(db.subs[1].welcome).toBe("sent");
  });

  it("a página pública mostra a marca da universidade e os cursos, sem dado de ninguém", async () => {
    page({ slug: "polo-norte", poloId: 2, title: "Polo Norte", institutionId: 2 });
    const data: any = await publicCapture("polo-norte");
    expect(data).toMatchObject({ title: "Polo Norte", color: "#123456", polo: { name: "Polo Norte" }, institution: { name: "Uni2" }, fixedCourseId: null });
    expect(data.courses.map((c: any) => c.id)).toEqual([11, 12]);
    expect(data.consent).toContain("LGPD");
  });
});

describe("página de links do polo", () => {
  it("aceita só endereços http(s) e WhatsApp com DDD", () => {
    expect(cleanLinkUrl("site", "https://uni.edu.br/cursos")).toBe("https://uni.edu.br/cursos");
    expect(cleanLinkUrl("custom", "javascript:alert(1)")).toBeUndefined();
    expect(cleanLinkUrl("custom", "data:text/html,oi")).toBeUndefined();
    expect(cleanLinkUrl("whatsapp", "(69) 3222-1000")).toBe("556932221000");
    expect(cleanLinkUrl("whatsapp", "1234")).toBeUndefined();
    expect(cleanLinkUrl("capture", "qualquer")).toBeNull();
    expect(hrefOf({ kind: "whatsapp", url: "556932221000" }, "x")).toBe("https://wa.me/556932221000");
    expect(hrefOf({ kind: "capture", url: null }, "polo-centro")).toBe("/p/polo-centro");
  });

  it("cada clique soma 1, só no link da própria página", async () => {
    const p = page({ slug: "polo-centro", poloId: 1, title: "Página" });
    const other = page({ slug: "polo-norte", poloId: 2, title: "Outra" });
    db.links.push(withRowMethods({ id: 1, pageId: p.id, kind: "site", label: "Site", url: "https://a.br/", position: 0, active: true, clicks: 0 }, db.links));
    db.links.push(withRowMethods({ id: 2, pageId: other.id, kind: "site", label: "Site", url: "https://b.br/", position: 0, active: true, clicks: 0 }, db.links));
    expect(await countClick("polo-centro", 1)).toBe(true);
    expect(await countClick("polo-centro", 2)).toBe(false);
    expect(db.links[0].clicks).toBe(1);
    expect(db.links[1].clicks).toBe(0);
  });

  it("a lista pública esconde o link da captura quando a captura está desligada", async () => {
    const p = page({ slug: "polo-centro", poloId: 1, title: "Página", captureEnabled: false });
    db.links.push(withRowMethods({ id: 1, pageId: p.id, kind: "capture", label: "Cadastro", url: null, position: 0, active: true, clicks: 0 }, db.links));
    db.links.push(withRowMethods({ id: 2, pageId: p.id, kind: "whatsapp", label: "WhatsApp", url: "556932221000", position: 1, active: true, clicks: 0 }, db.links));
    const data: any = await publicLinks("polo-centro");
    expect(data.links).toEqual([{ id: 2, kind: "whatsapp", label: "WhatsApp", href: "https://wa.me/556932221000" }]);
  });
});

describe("gestão das páginas: admin em todos os polos, coordenação só nos seus", () => {
  it("cria com endereço livre e os links de sempre", async () => {
    const created: any = await createPage({ poloId: 2, title: "Polo Norte", institutionId: 2, whatsapp: "69 3222-1000" }, null);
    expect(created.slug).toBe("polo-norte");
    expect(created.links.map((l: any) => l.kind)).toEqual(["whatsapp", "capture", "site"]);
    expect(created.links[2].url).toBe("https://uni2.edu.br/");
    expect(created.welcomeEnabled).toBe(false);
    const second: any = await createPage({ poloId: 2, title: "Polo Norte" }, null);
    expect(second.slug).toBe("polo-norte-2");
  });

  it("a coordenação não cria nem vê página de outro polo", async () => {
    await expect(createPage({ poloId: 2, title: "Outro polo" }, [1])).rejects.toMatchObject({ message: "ERR_POLO_PAGE_POLO", statusCode: 403 });
    page({ slug: "polo-norte", poloId: 2, title: "Norte" });
    page({ slug: "polo-centro", poloId: 1, title: "Centro" });
    expect((await listPages([1])).map(p => p.slug)).toEqual(["polo-centro"]);
    await expect(updatePage(1, { title: "Mudou" }, [1])).rejects.toMatchObject({ message: "ERR_POLO_PAGE_NOT_FOUND", statusCode: 404 });
    await expect(updatePage(2, { poloId: 2 }, [1])).rejects.toMatchObject({ message: "ERR_POLO_PAGE_POLO" });
    await expect(listSubmissions(1, [1])).rejects.toMatchObject({ statusCode: 404 });
    // the polos offered on the screen: the coordination only its own (and only the active ones for everybody)
    expect((await allowedPolos([1])).map(p => p.id)).toEqual([1]);
    expect((await allowedPolos(null)).map(p => p.id).sort()).toEqual([1, 2]);
    expect(await allowedPolos([])).toEqual([]);
  });

  it("valida endereço, cor e boas-vindas sem modelo", async () => {
    page({ slug: "polo-centro", poloId: 1, title: "Centro" });
    page({ slug: "polo-norte", poloId: 2, title: "Norte" });
    await expect(updatePage(1, { slug: "polo-norte" }, null)).rejects.toMatchObject({ message: "ERR_POLO_PAGE_SLUG_TAKEN" });
    await expect(updatePage(1, { slug: "-ruim" }, null)).rejects.toMatchObject({ message: "ERR_POLO_PAGE_SLUG_INVALID" });
    await expect(updatePage(1, { color: "red" }, null)).rejects.toMatchObject({ message: "ERR_POLO_PAGE_COLOR" });
    await expect(updatePage(1, { welcomeEnabled: true }, null)).rejects.toMatchObject({ message: "ERR_POLO_PAGE_TEMPLATE_REQUIRED" });
    const ok2: any = await updatePage(1, { welcomeEnabled: true, welcomeTemplate: "boas_vindas" }, null);
    expect(ok2.welcomeEnabled).toBe(true);
    expect(validSlug("polo-centro")).toBe(true);
    expect(slugify("Polo São José!")).toBe("polo-sao-jose");
  });

  it("salvar os links mantém os cliques dos que ficaram e recusa endereço ruim", async () => {
    const p = page({ slug: "polo-centro", poloId: 1, title: "Centro" });
    db.links.push(withRowMethods({ id: 1, pageId: p.id, kind: "site", label: "Site", url: "https://a.br/", position: 0, active: true, clicks: 9 }, db.links));
    db.links.push(withRowMethods({ id: 2, pageId: p.id, kind: "custom", label: "Velho", url: "https://b.br/", position: 1, active: true, clicks: 3 }, db.links));
    const out: any = await saveLinks(p.id, [{ kind: "custom", label: "Novo", url: "https://c.br/" }, { id: 1, kind: "site", label: "Site da universidade", url: "https://a.br/" }], null);
    expect(out.links.map((l: any) => [l.label, l.clicks])).toEqual([["Novo", 0], ["Site da universidade", 9]]);
    await expect(saveLinks(p.id, [{ kind: "custom", label: "X", url: "javascript:alert(1)" }], null)).rejects.toMatchObject({ message: "ERR_POLO_PAGE_LINK_INVALID" });
  });

  it("nos envios, a coordenação não vê o lead que já era de outro polo", async () => {
    page({ slug: "polo-centro", poloId: 1, title: "Centro" });
    db.leads.push({ id: 900, name: "Pessoa de outro polo", phone: "5569999991234", poloId: 2 });
    await submitCapture("polo-centro", ok);
    const forCoord = await listSubmissions(1, [1]);
    expect(forCoord[0]).toMatchObject({ leadId: null, name: null, otherPolo: true, created: false });
    const forAdmin = await listSubmissions(1, null);
    expect(forAdmin[0]).toMatchObject({ leadId: 900, name: "Pessoa de outro polo" });
  });
});

// ---------- Páginas do polo 2.0 ----------

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, 1)]);
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64, 2)]);

describe("conteúdo novo da página: destaques, perguntas, endereço, horário e mapa", () => {
  it("guarda os campos limpos e recusa o que passa do limite", async () => {
    page({ slug: "polo-centro", poloId: 1, title: "Centro" });
    const out: any = await updatePage(1, {
      address: "  Rua das Flores, 100 - Centro ", hours: "Segunda a sexta, das 8h às 18h", mapsUrl: "https://maps.google.com/?q=polo",
      highlights: ["Laboratório de informática", "  ", "Atendimento presencial"], faq: [{ q: "Preciso ir ao polo?", a: "Só nas provas." }, { q: "", a: "" }]
    }, null);
    expect(out).toMatchObject({ address: "Rua das Flores, 100 - Centro", hours: "Segunda a sexta, das 8h às 18h", mapsUrl: "https://maps.google.com/?q=polo" });
    expect(out.highlights).toEqual(["Laboratório de informática", "Atendimento presencial"]);
    expect(out.faq).toEqual([{ q: "Preciso ir ao polo?", a: "Só nas provas." }]);
    expect(out.views).toBe(0);
    const bad: Array<[any, string]> = [
      [{ highlights: ["a", "b", "c", "d", "e"] }, "ERR_POLO_PAGE_HIGHLIGHTS"],
      [{ highlights: ["x".repeat(81)] }, "ERR_POLO_PAGE_HIGHLIGHTS"],
      [{ highlights: "texto" }, "ERR_POLO_PAGE_HIGHLIGHTS"],
      [{ faq: Array.from({ length: 7 }, () => ({ q: "Pergunta?", a: "Resposta." })) }, "ERR_POLO_PAGE_FAQ"],
      [{ faq: [{ q: "Pergunta sem resposta?", a: "" }] }, "ERR_POLO_PAGE_FAQ"],
      [{ faq: [{ q: "P?", a: "r".repeat(601) }] }, "ERR_POLO_PAGE_FAQ"],
      [{ mapsUrl: "http://maps.google.com" }, "ERR_POLO_PAGE_MAPS"],
      [{ mapsUrl: "javascript:alert(1)" }, "ERR_POLO_PAGE_MAPS"],
      [{ address: "r".repeat(201) }, "ERR_POLO_PAGE_ADDRESS"],
      [{ hours: "h".repeat(201) }, "ERR_POLO_PAGE_HOURS"]
    ];
    for (const [input, code] of bad) await expect(updatePage(1, input, null)).rejects.toMatchObject({ message: code, statusCode: 400 });
    const cleared: any = await updatePage(1, { mapsUrl: "", address: "", highlights: [], faq: [] }, null);
    expect(cleared).toMatchObject({ mapsUrl: null, address: null, highlights: [], faq: [] });
  });

  it("a página pública traz os campos novos, os cursos por formato e o WhatsApp do polo", async () => {
    const p = page({ slug: "polo-centro", poloId: 1, title: "Centro", address: "Rua A, 1", hours: "8h às 18h", mapsUrl: "https://maps.app/x", highlights: ["Perto do centro"], faq: [{ q: "P?", a: "R." }] });
    db.links.push(withRowMethods({ id: 1, pageId: p.id, kind: "whatsapp", label: "WhatsApp antigo", url: "556900000000", position: 0, active: false, clicks: 0 }, db.links));
    db.links.push(withRowMethods({ id: 2, pageId: p.id, kind: "whatsapp", label: "WhatsApp", url: "556932221000", position: 1, active: true, clicks: 0 }, db.links));
    const data: any = await publicCapture("polo-centro");
    expect(data).toMatchObject({ address: "Rua A, 1", hours: "8h às 18h", mapsUrl: "https://maps.app/x", highlights: ["Perto do centro"], faq: [{ q: "P?", a: "R." }], coverUrl: null });
    expect(data.whatsapp).toBe("556932221000");
    expect(data.courseGroups).toEqual([
      { modality: "EAD", courses: [{ id: 11, name: "Pedagogia", modality: "EAD" }] },
      { modality: "Semipresencial", courses: [{ id: 12, name: "Enfermagem", modality: "Semipresencial" }] }
    ]);
    // the counter of visits is never public
    expect(data.views).toBeUndefined();
  });
});

describe("foto de capa da página", () => {
  it("aceita PNG, JPG e WebP pelos primeiros bytes; recusa outro tipo e foto grande", async () => {
    page({ slug: "polo-centro", poloId: 1, title: "Centro" });
    await expect(saveCover(1, Buffer.from("<svg onload=alert(1)>"), null)).rejects.toMatchObject({ message: "ERR_POLO_PAGE_COVER", statusCode: 400 });
    await expect(saveCover(1, undefined, null)).rejects.toMatchObject({ message: "ERR_POLO_PAGE_COVER" });
    const big = Buffer.concat([PNG, Buffer.alloc(MAX_COVER_BYTES, 0)]);
    await expect(saveCover(1, big, null)).rejects.toMatchObject({ message: "ERR_POLO_PAGE_COVER_SIZE", statusCode: 400 });
    expect(MAX_COVER_BYTES).toBe(2 * 1024 * 1024);
    expect(fs.existsSync(uploadDir) ? fs.readdirSync(uploadDir) : []).toEqual([]);
  });

  it("a coordenação não troca a capa de página de outro polo", async () => {
    page({ slug: "polo-norte", poloId: 2, title: "Norte" });
    await expect(saveCover(1, PNG, [1])).rejects.toMatchObject({ message: "ERR_POLO_PAGE_NOT_FOUND", statusCode: 404 });
    await expect(removeCover(1, [1])).rejects.toMatchObject({ statusCode: 404 });
  });

  it("guarda a foto, troca apagando a anterior, serve pelo endereço da página e remove", async () => {
    page({ slug: "polo-centro", poloId: 1, title: "Centro" });
    const first: any = await saveCover(1, PNG, [1]);
    expect(first.coverUrl).toMatch(/^\/public\/polo-pages\/polo-centro\/capa\?v=[0-9a-f]+$/);
    const firstFile = db.pages[0].coverUrl;
    expect(fs.existsSync(path.join(uploadDir, firstFile))).toBe(true);
    const second: any = await saveCover(1, JPG, null);
    expect(second.coverUrl).not.toBe(first.coverUrl);
    await new Promise(r => setTimeout(r, 20));
    expect(fs.existsSync(path.join(uploadDir, firstFile))).toBe(false);
    const served = await coverFileOf("polo-centro");
    expect(served).toMatchObject({ type: "image/jpeg" });
    expect(fs.readFileSync(served!.file).equals(JPG)).toBe(true);
    expect((await publicCapture("polo-centro") as any).coverUrl).toBe(second.coverUrl);
    const gone: any = await removeCover(1, null);
    expect(gone.coverUrl).toBeNull();
    expect(await coverFileOf("polo-centro")).toBeNull();
    await new Promise(r => setTimeout(r, 20));
    expect(fs.readdirSync(uploadDir)).toEqual([]);
  });
});

describe("visitas da página de captura", () => {
  it("soma 1 por visita, só em página no ar; nada de quem visitou fica guardado", async () => {
    page({ slug: "polo-centro", poloId: 1, title: "Centro", views: 0 });
    page({ slug: "desligada", poloId: 1, title: "Off", captureEnabled: false, views: 0 });
    expect(await countVisit("polo-centro")).toBe(true);
    expect(await countVisit("polo-centro")).toBe(true);
    expect(await countVisit("desligada")).toBe(false);
    expect(await countVisit("../x")).toBe(false);
    expect(db.pages[0].views).toBe(2);
    expect(db.pages[1].views).toBe(0);
    expect(((await listPages(null)).find(p => p.slug === "polo-centro") as any).views).toBe(2);
  });

  it("a rota pública limita as visitas contadas por endereço (IP)", async () => {
    page({ slug: "polo-centro", poloId: 1, title: "Centro", views: 0 });
    const app = express();
    app.use("/public/polo-pages", publicRoutes);
    for (let i = 0; i < 25; i++) {
      // eslint-disable-next-line no-await-in-loop
      const res = await request(app).post("/public/polo-pages/polo-centro/visita");
      expect(res.status).toBe(204);
    }
    expect(db.pages[0].views).toBeGreaterThan(0);
    expect(db.pages[0].views).toBeLessThanOrEqual(10);
  });
});

describe("origem da visita: UTMs novos", () => {
  it("guarda utm_content, utm_term, fbclid e gclid com o lead, cortados em 120", async () => {
    page({ slug: "polo-centro", poloId: 1, title: "Centro" });
    await submitCapture("polo-centro", { ...ok, utm_content: "video-1", utm_term: "pedagogia ead", fbclid: "f".repeat(300), gclid: "g-123" } as any);
    expect(upsertLead.mock.calls[0][0]).toMatchObject({ utmContent: "video-1", utmTerm: "pedagogia ead", fbclid: "f".repeat(120), gclid: "g-123" });
  });
});

describe("evento Lead da Meta (API de Conversões) pela página de captura", () => {
  it("cada envio aceito pede o Lead do site com o endereço público da página e o navegador; recusado, nada", async () => {
    process.env.FRONTEND_URL = "https://app.exemplo.test/,https://outro.exemplo.test";
    page({ slug: "polo-centro", poloId: 1, title: "Página" });
    await submitCapture("polo-centro", { ...ok, consent: false });
    expect(queueWebsiteLead).not.toHaveBeenCalled();
    await submitCapture("polo-centro", ok, { userAgent: "Mozilla/5.0 Teste" });
    expect(queueWebsiteLead).toHaveBeenCalledTimes(1);
    expect(queueWebsiteLead.mock.calls[0]).toEqual([db.leads[0].id, { sourceUrl: "https://app.exemplo.test/p/polo-centro", userAgent: "Mozilla/5.0 Teste" }]);
    delete process.env.FRONTEND_URL;
  });

  it("a rota pública passa o navegador (user agent) e nunca o IP", async () => {
    page({ slug: "polo-centro", poloId: 1, title: "Página" });
    const app = express();
    app.use("/public/polo-pages", publicRoutes);
    const res = await request(app).post("/public/polo-pages/polo-centro/captura").set("User-Agent", "Navegador/1.0").send(ok);
    expect(res.status).toBe(200);
    const [, pageInfo] = queueWebsiteLead.mock.calls[0] as any[];
    expect(pageInfo.userAgent).toBe("Navegador/1.0");
    expect(JSON.stringify(pageInfo)).not.toMatch(/127\.0\.0\.1|::1|ffff/);
  });
});

describe("prévia de link (pagePreview)", () => {
  it("só da parte no ar e de polo ativo; traz título, polo, cidade e a capa", async () => {
    page({ slug: "polo-centro", poloId: 1, title: "Graduação", intro: "Venha", captureEnabled: true, linksEnabled: false, coverUrl: "polo-cover-1-0123456789abcdef.png" });
    page({ slug: "polo-fechado", poloId: 3, title: "Fechado" });
    const p = await pagePreview("polo-centro", "capture");
    expect(p).toMatchObject({ title: "Graduação", intro: "Venha", polo: { name: "Polo Centro", city: "Porto Velho", state: "RO" } });
    expect(p!.coverPath).toMatch(/^\/public\/polo-pages\/polo-centro\/capa\?v=[0-9a-f]{12}$/);
    expect(await pagePreview("polo-centro", "links")).toBeNull();
    expect(await pagePreview("polo-fechado", "capture")).toBeNull();
    expect(await pagePreview("../x", "capture")).toBeNull();
  });
});
