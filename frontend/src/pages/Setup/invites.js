// The spreadsheet of the team for the setup assistant: one person per line, "Nome;E-mail;Perfil;Polo" (comma or semicolon; the first line may
// be the header). The profile is written as people say it ("Consultor", "Coordenação", "Tutor"...); the polo, by its name.
export const ROLES = [
  { value: "coordenacao", label: "Coordenação" },
  { value: "consultor", label: "Consultor" },
  { value: "tutor", label: "Tutor" },
  { value: "academico", label: "Acadêmico" },
  { value: "relacionamento", label: "Relacionamento" },
  { value: "admin", label: "Administrador" },
];

const plain = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();
const ROLE_WORDS = { coordenacao: "coordenacao", coordenador: "coordenacao", coordenadora: "coordenacao", consultor: "consultor", consultora: "consultor", vendedor: "consultor", vendedora: "consultor", tutor: "tutor", tutora: "tutor", tutoria: "tutor", academico: "academico", academica: "academico", relacionamento: "relacionamento", administrador: "admin", administradora: "admin", admin: "admin" };
export const roleOf = (text) => ROLE_WORDS[plain(text)] || "";

export const parseTeamCsv = (text, polos = []) => {
  const lines = String(text || "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length && /e-?mail/i.test(lines[0]) && /nome/i.test(lines[0])) lines.shift();
  return lines.map((line, i) => {
    const [name = "", email = "", profile = "", polo = ""] = line.split(/[;,\t]/).map((c) => c.trim());
    const role = roleOf(profile);
    const found = polo ? polos.find((p) => plain(p.name) === plain(polo)) : null;
    const problems = [];
    if (name.length < 2) problems.push("nome");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) problems.push("e-mail");
    if (!role) problems.push("perfil");
    if (polo && !found) problems.push("polo não encontrado");
    return { line: i + 1, raw: line, name, email: email.toLowerCase(), role, poloId: found ? found.id : null, poloName: polo, problems };
  });
};
