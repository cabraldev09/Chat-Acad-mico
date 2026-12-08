import express from "express";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

// The forms of the site (page of a course, /leadform, referral link) ask the Meta for the "Lead" of the site after the lead is saved: with the
// public address of the page (never the token of the form) and the browser, never the IP. MetaConversions itself decides (switch, consent, once).
const { upsertLead, queueWebsiteLead } = vi.hoisted(() => ({
  upsertLead: vi.fn(async (_input: any) => ({ lead: { id: 77 }, created: true })),
  queueWebsiteLead: vi.fn(async (..._a: any[]) => null)
}));

vi.mock("../../src/database", () => ({ default: { query: vi.fn(), getDialect: () => "postgres" } }));
vi.mock("../../src/helpers/AppSettings", () => ({
  getSetting: vi.fn(async (k: string, fallback: string) => (k === "crm_form_token" ? "tok-123456" : fallback))
}));
vi.mock("../../src/models/Course", () => ({
  default: { findByPk: vi.fn(async (id: number) => (id === 11 ? { id: 11, name: "Pedagogia", modality: "EAD", active: true, institutionId: null } : null)), findAll: vi.fn(async () => []) }
}));
vi.mock("../../src/models/Affiliate", () => ({
  default: { findOne: vi.fn(async () => ({ id: 5, name: "Ana Souza", refCode: "ANA5", ownerId: 3 })) }
}));
vi.mock("../../src/helpers/Institution", () => ({
  institutionById: vi.fn(async () => null),
  institutionBySlug: vi.fn(async () => null),
  runAsInstitution: async (_i: any, fn: () => Promise<any>) => fn(),
  courseInstitutionWhere: async () => ({})
}));
vi.mock("../../src/services/CrmServices/LeadCore", () => ({ upsertLead: (i: any) => upsertLead(i) }));
vi.mock("../../src/services/MarketingServices/MetaConversions", () => ({ queueWebsiteLead: (...a: any[]) => (queueWebsiteLead as any)(...a) }));
vi.mock("../../src/services/AffiliateServices/Clicks", () => ({ recordClick: vi.fn() }));
vi.mock("../../src/services/AffiliateServices/ReferralNotice", () => ({ notifyReferral: vi.fn() }));

import courseLandingRoutes from "../../src/routes/courseLandingRoutes";
import leadFormRoutes, { referralRouter } from "../../src/routes/leadFormRoutes";

const app = express();
app.use("/public/courses", courseLandingRoutes);
app.use("/leadform", leadFormRoutes);
app.use("/r", referralRouter);

const ok = { name: "Maria da Silva", phone: "(69) 99999-1234", consent: true };

beforeEach(() => {
  upsertLead.mockClear();
  queueWebsiteLead.mockClear();
  process.env.FRONTEND_URL = "https://app.exemplo.test";
  process.env.PUBLIC_URL = "https://api.exemplo.test";
});

afterAll(() => {
  delete process.env.FRONTEND_URL;
  delete process.env.PUBLIC_URL;
});

describe("evento Lead da Meta pelos formulários do site", () => {
  it("página do curso: guarda o fbclid e pede o Lead com o endereço público da página e o navegador", async () => {
    const res = await request(app).post("/public/courses/11-pedagogia/lead").set("User-Agent", "Navegador/1.0").send({ ...ok, fbclid: "IwAR0abc", utm_source: "facebook" });
    expect(res.status).toBe(200);
    expect(upsertLead.mock.calls[0][0]).toMatchObject({ fbclid: "IwAR0abc", utmSource: "facebook", courseId: 11 });
    expect(queueWebsiteLead).toHaveBeenCalledWith(77, { sourceUrl: "https://app.exemplo.test/curso/11-pedagogia", userAgent: "Navegador/1.0" });
  });

  it("página do curso sem aceite: recusa e não pede evento", async () => {
    const res = await request(app).post("/public/courses/11-pedagogia/lead").send({ ...ok, consent: false });
    expect(res.status).toBe(400);
    expect(queueWebsiteLead).not.toHaveBeenCalled();
  });

  it("/leadform: pede o Lead sem o token do formulário no endereço", async () => {
    const res = await request(app).post("/leadform/tok-123456/submit").set("User-Agent", "Navegador/2.0").send({ ...ok, fbclid: "IwAR0xyz" });
    expect(res.status).toBe(200);
    expect(upsertLead.mock.calls[0][0]).toMatchObject({ fbclid: "IwAR0xyz" });
    expect(queueWebsiteLead).toHaveBeenCalledWith(77, { sourceUrl: "https://api.exemplo.test/leadform", userAgent: "Navegador/2.0" });
    expect(JSON.stringify(queueWebsiteLead.mock.calls)).not.toContain("tok-123456");
  });

  it("link de indicação: o endereço é o do link (/r/<código>)", async () => {
    const res = await request(app).post("/r/ANA5/submit").send(ok);
    expect(res.status).toBe(200);
    expect(queueWebsiteLead.mock.calls[0][1].sourceUrl).toBe("https://api.exemplo.test/r/ANA5");
  });
});
