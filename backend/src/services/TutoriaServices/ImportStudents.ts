import { Op } from "sequelize";

import sequelize from "../../database";

import { normalizeEmail, normalizePhone } from "../../helpers/Phone";
import { brPhoneVariants } from "../../helpers/PhoneVariants";
import Contact from "../../models/Contact";
import Course from "../../models/Course";
import Lead from "../../models/Lead";
import LeadStage from "../../models/LeadStage";
import Polo from "../../models/Polo";
import PoloMember from "../../models/PoloMember";
import Student from "../../models/Student";
import User from "../../models/User";
import { addActivity } from "../CrmServices/LeadCore";

// The tutor (or the management for a tutor) brings the students they already follow: each one becomes a student of that tutor in the
// whole system (Alunos da tutoria, the portal and the next mass messages). A student already of another tutor is not taken without
// the management. Imported students are "historical": they do not count as new leads or new enrollments in the reports.
// Whoever is not the administration works only inside their polos (opts.polos: the coordination's polos, or the tutor's; null for the
// administration): never a student of another polo, never a new one there, and the coordination never hands a student to a tutor who
// is not of the team of its polos. A student is judged by where they really are: the polo of the lead, of the portal student, of the
// lead the portal student points to, and their tutor; a record of another polo gets one message only (nothing tells what it is there).
export interface ImportRow { line: number; status: "new" | "update" | "error"; name: string; error?: string }

const plain = (s: unknown): string => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
const dateOf = (raw: unknown): Date | null => {
  const s = String(raw ?? "").trim();
  const br = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  const d = br ? new Date(`${br[3]}-${br[2].padStart(2, "0")}-${br[1].padStart(2, "0")}T12:00:00`) : /^\d{4}-\d{2}-\d{2}/.test(s) ? new Date(`${s.slice(0, 10)}T12:00:00`) : null;
  return d && !Number.isNaN(d.getTime()) ? d : null;
};

export const importTutorStudents = async (
  items: any[], opts: { actorId: number; tutorId: number | null; manager: boolean; dryRun: boolean; polos?: number[] | null }
): Promise<{ created: number; updated: number; errors: number; rows: ImportRow[] }> => {
  const [courses, polos, tutors, won] = await Promise.all([
    Course.findAll({ attributes: ["id", "name"] }),
    Polo.findAll({ attributes: ["id", "name", "code", "city"] }),
    User.findAll({ where: { role: { [Op.in]: ["tutor", "academico"] } } as any, attributes: ["id", "name", "email"] }),
    // the won column of the default funnel (an imported student has no other)
    import("../CrmServices/Pipelines").then(m => m.firstStageOfType(null, "won"))
  ]);
  // the polos of whoever imports (null: the administration) and the people of the teams of those polos (the tutors the coordination may
  // hand a student to; a tutor importing is the tutor of every line)
  const ownPolos = opts.polos ? opts.polos.map(Number) : null;
  const ownPeople = ownPolos
    ? new Set((await PoloMember.findAll({ where: { poloId: { [Op.in]: ownPolos.length ? ownPolos : [0] } } as any, attributes: ["userId"] })).map(m => Number(m.userId)))
    : null;
  if (ownPeople && !opts.manager && opts.tutorId) ownPeople.add(Number(opts.tutorId));
  const inOwnPolo = (poloId: number | null | undefined) => !ownPolos || (!!poloId && ownPolos.includes(Number(poloId)));
  // with a single polo, a line without the Polo column is of that polo
  const onlyPolo = ownPolos && ownPolos.length === 1 ? polos.find(p => p.id === ownPolos[0]) || null : null;
  const courseOf = (v: unknown) => { const k = plain(v); return k ? courses.find(c => plain(c.name) === k) || courses.find(c => plain(c.name).startsWith(k)) || null : null; };
  const poloOf = (v: unknown) => { const k = plain(v); return k ? polos.find(p => plain(p.code) === k || plain(p.name) === k) || polos.find(p => plain(p.name).includes(k) || plain(p.city) === k) || null : null; };
  const tutorOf = (v: unknown) => { const k = plain(v); return k ? tutors.find(t => plain(t.email) === k || plain(t.name) === k) || tutors.find(t => plain(t.name).startsWith(k)) || null : null; };
  // every lookup in a few queries up front (up to 2000 lines): leads by RGM, phone (with and without the 9) and e-mail, the portal
  // students by RGM and the contacts by phone
  const clean = items.map((it: any) => ({
    it,
    name: String(it.name || "").replace(/\s+/g, " ").trim().slice(0, 200),
    phone: normalizePhone(it.phone),
    email: normalizeEmail(it.email),
    rgm: String(it.rgm || "").replace(/\s+/g, "").replace(/[^A-Za-z0-9.\-/]/g, "").slice(0, 40) || null
  }));
  const rgms = [...new Set(clean.map(c => c.rgm).filter(Boolean))] as string[];
  const phones = [...new Set(clean.flatMap(c => (c.phone ? brPhoneVariants(c.phone) : [])))];
  const emails = [...new Set(clean.map(c => c.email).filter(Boolean))] as string[];
  const [byRgmRows, byPhoneRows, byEmailRows, studentRows, contactRows] = await Promise.all([
    rgms.length ? Lead.findAll({ where: { rgm: { [Op.in]: rgms } } as any }) : [],
    phones.length ? Lead.findAll({ where: { phone: { [Op.in]: phones } } as any, order: [["enrolledAt", "DESC NULLS LAST"], ["id", "DESC"]] } as any) : [],
    emails.length ? Lead.findAll({ where: { email: { [Op.in]: emails } } as any }) : [],
    rgms.length ? Student.findAll({ where: { rgm: { [Op.in]: rgms } } as any }) : [],
    phones.length ? Contact.findAll({ where: { number: { [Op.in]: phones } } as any, order: [["id", "ASC"]] }) : []
  ]);
  const byRgm = new Map((byRgmRows as Lead[]).map(l => [l.rgm, l]));
  const byPhone = new Map<string, Lead>();
  (byPhoneRows as Lead[]).forEach(l => brPhoneVariants(l.phone || "").forEach(v => { if (!byPhone.has(v)) byPhone.set(v, l); }));
  const byEmail = new Map((byEmailRows as Lead[]).map(l => [l.email, l]));
  const studentOf = new Map((studentRows as Student[]).map(st => [st.rgm, st]));
  // the lead each portal student points to (a portal student with no polo is of the polo of that lead)
  const studentLeadIds = [...new Set((studentRows as Student[]).map(st => (st as any).leadId).filter(Boolean))] as number[];
  const studentLeadOf = new Map(
    (studentLeadIds.length ? await Lead.findAll({ where: { id: { [Op.in]: studentLeadIds } } as any, attributes: ["id", "poloId", "onboardingTutorId"] }) : []).map(l => [l.id, l])
  );
  const contactOf = new Map<string, Contact>();
  (contactRows as Contact[]).forEach(c => { if (!contactOf.has(c.number)) contactOf.set(c.number, c); });
  const findLead = (rgm: string | null, phone: string | null, email: string | null): Lead | null =>
    (rgm && byRgm.get(rgm)) || (phone && brPhoneVariants(phone).map(v => byPhone.get(v)).find(Boolean)) || (email && byEmail.get(email)) || null;

  const rows: ImportRow[] = [];
  const activities: Array<{ leadId: number; text: string }> = [];
  for (const [i, c] of clean.entries()) {
    const { it, name, phone, email, rgm } = c;
    const line = i + 1;
    const fail = (error: string) => rows.push({ line, status: "error", name, error });
    if (!name) { fail("Falta o nome"); continue; }
    if (!phone && !rgm) { fail("Informe o telefone ou o RGM"); continue; }
    // whose student: the tutor importing, or the tutor named in the line (management)
    let tutorId = opts.tutorId;
    if (opts.manager && it.tutor) {
      const t = tutorOf(it.tutor);
      if (!t) { fail(`Tutor "${it.tutor}" não encontrado`); continue; }
      tutorId = t.id;
    }
    if (!tutorId) { fail("Escolha o tutor"); continue; }
    if (ownPeople && !ownPeople.has(Number(tutorId))) { fail("O tutor não é da equipe dos seus polos"); continue; }
    const course = courseOf(it.course);
    const named = poloOf(it.polo);
    if (it.polo && !named) { fail(`Polo "${it.polo}" não encontrado`); continue; }
    if (named && !inOwnPolo(named.id)) { fail("Polo de fora dos seus polos"); continue; }
    const polo = named || onlyPolo;
    const existing = findLead(rgm, phone, email);
    const student = rgm ? studentOf.get(rgm) : undefined;
    // FIRST where the student really is (before any other check, so a refusal never tells what a record of another polo is): the lead,
    // the portal student, the lead the portal student points to, and their tutors
    if (ownPolos) {
      const studentLead = student && (student as any).leadId ? studentLeadOf.get((student as any).leadId) : undefined;
      const polosNow = [existing?.poloId, (student as any)?.poloId, studentLead?.poloId].filter(Boolean).map(Number);
      const tutorsNow = [existing?.onboardingTutorId, student?.responsibleUserId, studentLead?.onboardingTutorId].filter(Boolean).map(Number);
      const outside = polosNow.some(p => !inOwnPolo(p)) || tutorsNow.some(t => !ownPeople!.has(t)) || (student && !polosNow.length && !tutorsNow.length);
      if (outside) { fail("Fora dos seus polos: só a administração altera este aluno"); continue; }
      if (!polosNow.length && !polo) { fail("Informe o polo do aluno (um dos seus polos)"); continue; }
    }
    // a person of the sales funnel is never made a student by a spreadsheet: the enrollment is confirmed in the CRM (with the RGM)
    if (existing && !existing.enrolledAt) { fail("Está no funil e ainda não é aluno matriculado: a matrícula é confirmada no CRM"); continue; }
    if (existing && existing.onboardingTutorId && existing.onboardingTutorId !== tutorId && !opts.manager) {
      fail("Já é aluno de outro tutor: peça à coordenação para trocar"); continue;
    }
    if (student && student.responsibleUserId && student.responsibleUserId !== tutorId && !opts.manager) {
      fail("No portal, já é aluno de outro tutor: peça à coordenação para trocar"); continue;
    }
    rows.push({ line, status: existing ? "update" : "new", name });
    if (opts.dryRun) continue;
    const enrolledAt = dateOf(it.enrolledAt) || new Date();
    // eslint-disable-next-line no-await-in-loop
    await sequelize.transaction(async transaction => {
      let leadId: number;
      if (existing) {
        const patch: any = { onboardingTutorId: tutorId };
        if (!existing.onboardingStatus || existing.onboardingStatus === "none") patch.onboardingStatus = "done";
        if (!existing.rgm && rgm) patch.rgm = rgm;
        if (!existing.poloId && polo) patch.poloId = polo.id;
        if (!existing.courseId && course) patch.courseId = course.id;
        if (!existing.phone && phone) patch.phone = phone;
        if (!existing.email && email) patch.email = email;
        await existing.update(patch, { transaction });
        leadId = existing.id;
        activities.push({ leadId, text: "Aluno incluído na carteira do tutor pela importação de alunos" });
      } else {
        const contact = phone ? brPhoneVariants(phone).map(v => contactOf.get(v)).find(Boolean) || null : null;
        const lead = await Lead.create({
          name, phone, email, rgm, courseId: course?.id || null, poloId: polo?.id || null, stageId: won ? won.id : null, ownerId: null, contactId: contact?.id || null,
          source: "Tutoria (importação)", enrolledAt, onboardingStatus: "done", onboardingTutorId: tutorId, isHistorical: true
        } as any, { transaction });
        leadId = lead.id;
        // the next lines of the same spreadsheet find it too
        if (rgm) byRgm.set(rgm, lead);
        if (phone) brPhoneVariants(phone).forEach(v => byPhone.set(v, lead));
        if (email) byEmail.set(email, lead);
        activities.push({ leadId, text: "Aluno importado pela tutoria" });
      }
      // the portal: the student of this tutor (by the RGM)
      if (rgm) {
        const data: any = { name, responsibleUserId: tutorId, leadId, ...(phone ? { phone } : {}), ...(course ? { courseName: course.name } : it.course ? { courseName: String(it.course).slice(0, 200) } : {}), ...(polo ? { poloId: polo.id } : {}) };
        try {
          if (student) await student.update(data, { transaction });
          else studentOf.set(rgm, await Student.create({ rgm, ...data, ...(email ? { email } : {}) } as any, { transaction }));
        } catch (err) { /* an e-mail already used by another student: the lead is in, the portal is done by hand */ }
      }
    }).catch(err => {
      rows[rows.length - 1] = { line, status: "error", name, error: `Não foi possível gravar: ${(err as Error).message}`.slice(0, 200) };
    });
  }
  for (const a of activities) {
    // eslint-disable-next-line no-await-in-loop
    await addActivity(a.leadId, opts.actorId, "system", a.text).catch(() => undefined);
  }
  return { created: rows.filter(r => r.status === "new").length, updated: rows.filter(r => r.status === "update").length, errors: rows.filter(r => r.status === "error").length, rows };
};
