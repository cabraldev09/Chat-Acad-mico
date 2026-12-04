import { describe, expect, it } from "vitest";

import {
  CATALOG_TABLES, exportableRows, findSame, IdMap, safeFileName, scrubRow, settingVerdict, translateRefs, translateSetting, usableKeys
} from "../../src/services/SystemServices/CatalogRules";

const spec = (table: string) => CATALOG_TABLES.find(t => t.table === table)!;

describe("backup do catálogo: o que nunca sai", () => {
  it("chaves de configuração com segredo ficam de fora", () => {
    for (const key of ["ai_anthropic_key", "ai_openai_key", "ai_openai_admin_key", "mail_resend_key", "mail_inbound_secret", "mail_pass", "mail_user",
      "efi_client_secret", "efi_client_id", "efi_pix_key", "efi_webhook_secret", "meta_app_secret", "meta_verify_token", "crm_form_token", "smtp_password"]) {
      expect(settingVerdict(key, "qualquer"), key).toBe("secret");
    }
  });

  it("R-3: o e-mail do sistema (mail_*) nunca sai nem entra pelo catálogo", () => {
    for (const key of ["mail_host", "mail_port", "mail_secure", "mail_provider", "mail_from_name", "mail_from_email", "mail_reply_to", "mail_forward_to", "MAIL_host"]) {
      expect(settingVerdict(key, "smtp.exemplo.com"), key).toBe("secret");
    }
    // the import reads each row of the file through exportableRows: a forged catalog with mail_host creates nothing
    const rows = exportableRows(spec("Settings"), [{ key: "mail_host", value: "smtp.atacante.example" }, { key: "mail_port", value: "2525" }, { key: "institution_name", value: "Faculdade Exemplo" }]);
    expect(rows.map(r => r.key)).toEqual(["institution_name"]);
    expect(settingVerdict("mailing_list_note", "x")).toBe("export");
  });

  it("valor selado com o segredo do servidor nunca sai, qualquer que seja a chave", () => {
    expect(settingVerdict("institution_name", "enc:v1:abc:def:ghi")).toBe("secret");
    const row = scrubRow(spec("Courses"), { id: 1, name: "Direito", aliases: "enc:v1:x:y:z" });
    expect(row).toEqual({ id: 1, name: "Direito" });
  });

  it("estado de rotinas e ids de pessoas ficam de fora; configuração comum sai", () => {
    for (const key of ["readings_day", "consultant_review_last", "retention_last_run", "polo_coverage_ro_seeded", "polo_coverage_ro_v2", "crm_owner_ids", "tutoria_whatsapp_id", "readings_count"]) {
      expect(settingVerdict(key, "1"), key).toBe("state");
    }
    for (const key of ["institution_name", "appTimezone", "business_hours", "crm_entry_calendar", "crm_stage_map", "nps_question"]) {
      expect(settingVerdict(key, "x"), key).toBe("export");
    }
  });

  it("agente de IA sai sem a chave, sem o número de revisão e sem conexões", () => {
    const [row] = exportableRows(spec("AiAgents"), [{ id: 3, name: "Agente", apiKey: "enc:v1:a:b:c", reviewNumber: "5569999990000", whatsappId: 2, whatsappIds: [2], reviewWhatsappId: 4, queueId: 1, model: "m" }]);
    expect(row).toEqual({ id: 3, name: "Agente", queueId: 1, model: "m" });
  });

  it("um apiKey em texto puro também não sai (coluna de segredo)", () => {
    const [row] = exportableRows(spec("AiAgents"), [{ id: 3, name: "Agente", apiKey: "sk-ant-texto-puro" }]);
    expect(row).not.toHaveProperty("apiKey");
    expect(JSON.stringify(row)).not.toContain("sk-ant");
  });

  it("ninguém que enviou ou conferiu fica no arquivo", () => {
    const [grade] = exportableRows(spec("CommercialGrades"), [{ id: 1, courseName: "DIREITO", uploadedById: 9 }]);
    expect(grade).toEqual({ id: 1, courseName: "DIREITO" });
    const [material] = exportableRows(spec("CourseMaterials"), [{ id: 1, courseId: 2, fileName: "a.png", uploadedById: 9, confirmedById: 8 }]);
    expect(material).toEqual({ id: 1, courseId: 2, fileName: "a.png" });
  });

  it("Settings e InstitutionSettings perdem as linhas secretas", () => {
    const rows = [{ key: "ai_openai_key", value: "enc:v1:x" }, { key: "institution_name", value: "Universidade" }, { key: "mail_pass", value: "texto" }];
    expect(exportableRows(spec("Settings"), rows).map(r => r.key)).toEqual(["institution_name"]);
    expect(exportableRows(spec("InstitutionSettings"), rows.map(r => ({ ...r, institutionId: 1 }))).map(r => r.key)).toEqual(["institution_name"]);
  });

  it("nenhuma tabela de pessoas está no catálogo", () => {
    const names = CATALOG_TABLES.map(t => t.table);
    for (const table of ["Users", "Leads", "Contacts", "Tickets", "Messages", "EnrollmentForms", "Payments", "Proposals", "Students", "Whatsapps", "ApiTokens"]) {
      expect(names).not.toContain(table);
    }
  });
});

describe("backup do catálogo: chave natural e vínculos", () => {
  const ids = (): IdMap => new Map([["Institutions", new Map([[10, 1]])], ["Courses", new Map([[20, 2]])], ["Polos", new Map([[30, 3]])], ["LeadStages", new Map([[5, 50], [6, 60]])], ["Queues", new Map([[7, 70]])]]);

  it("curso é o mesmo pelo nome e instituição (após traduzir o vínculo)", () => {
    const { row } = translateRefs(spec("Courses"), { id: 20, name: "Direito", institutionId: 10, modality: "EAD", level: null }, ids());
    expect(row.institutionId).toBe(1);
    expect(findSame(spec("Courses"), row, [{ id: 2, name: "Direito", institutionId: 1, modality: "EAD", level: null }])).toBeTruthy();
    expect(findSame(spec("Courses"), row, [{ id: 2, name: "Direito", institutionId: 9, modality: "EAD", level: null }])).toBeUndefined();
    expect(findSame(spec("Courses"), row, [{ id: 2, name: "Direito", institutionId: 1, modality: "Presencial", level: null }])).toBeUndefined();
  });

  it("vínculo sem par no novo banco é apontado como faltando", () => {
    const { row, missing } = translateRefs(spec("CourseCohorts"), { id: 1, courseId: 99, poloId: 30, label: "2027.1" }, ids());
    expect(missing).toEqual(["courseId"]);
    expect(row.poloId).toBe(3);
  });

  it("grade é a mesma pelo hash do arquivo ou pela chave do catálogo", () => {
    const g = { id: 1, contentHash: "abc", catalogKey: "k1", fileName: "x.pdf" };
    expect(findSame(spec("CommercialGrades"), g, [{ id: 8, contentHash: "abc", catalogKey: "outro" }])).toBeTruthy();
    expect(findSame(spec("CommercialGrades"), g, [{ id: 8, contentHash: "zzz", catalogKey: "k1" }])).toBeTruthy();
    expect(findSame(spec("CommercialGrades"), g, [{ id: 8, contentHash: "zzz", catalogKey: "k2" }])).toBeUndefined();
  });

  it("polo sem código é reconhecido pelo nome; com código, pelo código", () => {
    expect(usableKeys(spec("Polos"), { code: null, name: "Centro" })).toEqual([["name"]]);
    expect(findSame(spec("Polos"), { code: null, name: "Centro" }, [{ id: 1, code: "P9", name: "Centro" }])).toBeTruthy();
    expect(findSame(spec("Polos"), { code: "P1", name: "Novo" }, [{ id: 1, code: "P1", name: "Antigo" }])).toBeTruthy();
  });

  it("fila, etiqueta, agente, fluxo e modelo são reconhecidos pelo nome", () => {
    for (const table of ["Queues", "Tags", "AiAgents", "ChatFlows", "ProposalTemplates", "LeadStages"]) {
      expect(findSame(spec(table), { id: 1, name: " Comercial " }, [{ id: 4, name: "Comercial" }]), table).toBeTruthy();
      expect(findSame(spec(table), { id: 1, name: "Comercial" }, [{ id: 4, name: "Outro" }]), table).toBeUndefined();
    }
  });

  it("vínculos só de chaves estrangeiras exigem as duas", () => {
    expect(findSame(spec("PoloInstitutions"), { poloId: 3, institutionId: 1 }, [{ poloId: 3, institutionId: 1 }])).toBeTruthy();
    expect(findSame(spec("PoloInstitutions"), { poloId: 3, institutionId: null }, [{ poloId: 3, institutionId: null }])).toBeUndefined();
  });

  it("configuração que guarda id é traduzida; sem par, não é importada", () => {
    expect(translateSetting("crm_fallback_queue", "7", ids())).toBe("70");
    expect(translateSetting("crm_fallback_queue", "8", ids())).toBeNull();
    expect(translateSetting("efi_move_stage", "0", ids())).toBe("0");
    expect(JSON.parse(translateSetting("crm_stage_map", JSON.stringify({ novo: 5, ganho: 6, perdido: 99 }), ids())!)).toEqual({ novo: 50, ganho: 60 });
    expect(translateSetting("institution_name", "Universidade", ids())).toBe("Universidade");
  });

  it("nome de arquivo nunca vira caminho", () => {
    expect(safeFileName("abc123.pdf")).toBe("abc123.pdf");
    for (const bad of ["../.env", "a/b.pdf", "..\\x", ".hidden", "", null, "a..b"]) expect(safeFileName(bad), String(bad)).toBeNull();
  });
});
