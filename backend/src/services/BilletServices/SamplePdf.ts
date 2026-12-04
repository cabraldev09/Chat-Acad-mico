// A small valid PDF (one A4 page, Helvetica, the lines given) with the right lengths and cross-reference table. Used for the FICTITIOUS
// example the Meta asks for a template with a document header, and by the tests and the e2e to make synthetic slips. Never a real slip.
const esc = (s: string): string => String(s).replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)").replace(/[\r\n]+/g, " ");

export const simplePdf = (lines: string[], opts: { fontSize?: number; drawOnly?: boolean } = {}): Buffer => {
  const size = opts.fontSize || 12;
  // drawOnly: a page with a rectangle and no text (like the scan of a paper slip): nothing to read
  const content = opts.drawOnly
    ? "0.2 g 60 600 300 120 re f"
    : `BT /F1 ${size} Tf 50 790 Td ${Math.round(size * 1.4)} TL ${lines.map(l => `(${esc(l)}) Tj T*`).join(" ")} ET`;
  const stream = Buffer.from(content, "latin1");
  const objects = [
    "<</Type/Catalog/Pages 2 0 R>>",
    "<</Type/Pages/Kids[3 0 R]/Count 1>>",
    "<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>",
    null,
    "<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>"
  ];
  const parts: Buffer[] = [Buffer.from("%PDF-1.4\n", "latin1")];
  const offsets: number[] = [];
  let at = parts[0].length;
  objects.forEach((o, i) => {
    offsets.push(at);
    const chunk = o === null
      ? Buffer.concat([Buffer.from(`${i + 1} 0 obj\n<</Length ${stream.length}>>\nstream\n`, "latin1"), stream, Buffer.from("\nendstream\nendobj\n", "latin1")])
      : Buffer.from(`${i + 1} 0 obj\n${o}\nendobj\n`, "latin1");
    parts.push(chunk);
    at += chunk.length;
  });
  const xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map(o => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  parts.push(Buffer.from(`${xref}trailer\n<</Size ${objects.length + 1}/Root 1 0 R>>\nstartxref\n${at}\n%%EOF\n`, "latin1"));
  return Buffer.concat(parts);
};
