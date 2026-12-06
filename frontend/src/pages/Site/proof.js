// The proof of the sales page (/site): testimonials and logos of institutions that use the system. Only real content, with the institution's
// authorization: write the date of the authorization in authorizedAt (AAAA-MM-DD); without it the item is not shown. With nothing usable the
// section does not appear at all (sections/Proof.js). Logos go in frontend/public/site/ and src is their path ("/site/nome.png").
//
// TESTIMONIALS: { quote, name, role, institution, authorizedAt }  (role is optional)
// LOGOS:        { name, src, authorizedAt }

export const TESTIMONIALS = [];
export const LOGOS = [];

const filled = (v, min = 1) => String(v || "").trim().length >= min;
const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || "")) && !Number.isNaN(Date.parse(v));

const ok = (i) => !!i && isDate(i.authorizedAt) && (
  "quote" in i ? filled(i.quote, 10) && filled(i.name) && filled(i.institution) : filled(i.name) && filled(i.src)
);

export const usable = (list) => (Array.isArray(list) ? list.filter(ok) : []);
