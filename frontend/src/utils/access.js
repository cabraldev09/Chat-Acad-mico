// What a person may do is decided by the server; the screens only decide what to show.
//  admin         everything
//  coordenacao   coordinator: manages the team, the sectors, the connections and the CRM, but never creates or
//                promotes administrators and never reads the credentials (payment gateway, API tokens, webhooks,
//                AI keys, e-mail/SMTP): those are the administrator's alone (isStrictAdmin)
//  everyone else their own area
export const accessLevel = (user) => (user && user.profile === "admin" ? "admin" : user && user.role === "coordenacao" ? "coordenacao" : "user");
export const isManager = (user) => accessLevel(user) !== "user";
// the retention area: the maintainer (administrator) and the academic coordinator
export const canOperateRetention = (user) => accessLevel(user) === "admin" || (!!user && user.role === "coordenacao" && user.coordArea === "academica");
export const isStrictAdmin = (user) => accessLevel(user) === "admin";
// who confirms (or undoes) an enrollment: the administration, the coordination and the consultant. The server answers 403 to the others (the tutor,
// the academic and the relationship roles: "academico" is read as "tutor"), so the screens do not offer them the button or the question. A user
// with no known role is a consultant, as on the server (helpers/Roles.roleOf).
export const canEnrollLead = (user) => {
  if (!user) return false;
  if (user.profile === "admin") return true;
  const known = ["coordenacao", "consultor", "tutor", "academico", "relacionamento"].includes(user.role);
  const role = known ? user.role : "consultor";
  return role === "coordenacao" || role === "consultor";
};
// a QR Code number the management gave to this person (they read its QR Code on their own phone)
export const isOwnQrNumber = (user, w) => !!user && !!w && w.ownerId === user.id && (w.channel || "whatsapp") === "whatsapp";
// who may connect a WhatsApp of their own by QR Code (the server checks the same: canConnectOwnQr)
export const canConnectOwnQr = (user) => !!user && ["consultor", "tutor", "academico", "relacionamento"].includes(user.role);
// Conexões: the management, whoever has a QR Code number of their own, and whoever may connect one
export const canSeeConnections = (user, whatsApps) => isManager(user) || canConnectOwnQr(user) || (whatsApps || []).some((w) => isOwnQrNumber(user, w));

export const COORD_AREA_LABEL = { comercial: "Coordenação comercial", academica: "Coordenação acadêmica" };
export const roleLabel = (u) =>
  ({ admin: "Administrador", consultor: "Consultor", tutor: "Tutor (acadêmico)", academico: "Tutor (acadêmico)", relacionamento: "Relacionamento" }[u.role]) ||
  (u.role === "coordenacao" ? COORD_AREA_LABEL[u.coordArea] || "Coordenação" : u.profile);
