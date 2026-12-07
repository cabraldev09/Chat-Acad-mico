// The group of a flow in the list of automations (A5): plain text up to 40 characters, spaces squeezed; empty = no group ("Sem grupo")
export const cleanFolder = (v: any): string | null => {
  const s = String(v ?? "").replace(/[\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 40);
  return s || null;
};
