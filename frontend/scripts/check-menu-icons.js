/* eslint-disable */
// Every entry of the side menu has its own icon (a repeated icon makes two departments look like the same place):
//   node scripts/check-menu-icons.js     (exit 1 when an icon is used by more than one entry)
const fs = require("fs");
const path = require("path");

const file = path.resolve(__dirname, "../src/layout/MainListItems.js");
const code = fs.readFileSync(file, "utf8");

// import XIcon from "lucide-react/dist/esm/icons/name";  ->  XIcon => name
const names = {};
for (const m of code.matchAll(/import (\w+) from "(?:lucide-react\/dist\/esm\/icons\/([\w-]+)|@material-ui\/icons\/(\w+))";/g)) names[m[1]] = m[2] || m[3];

const used = {};
for (const m of code.matchAll(/<ListItemLink\b[\s\S]*?\/>/g)) {
  const label = (m[0].match(/primary=(?:"([^"]+)"|\{[^}]*?listItems\.(\w+)"?\)?\})/) || [])[1] || (m[0].match(/listItems\.(\w+)/) || [])[1] || "?";
  const comp = (m[0].match(/icon=\{<(\w+)/) || [])[1];
  if (!comp) { console.error(`Item "${label}" has no icon`); process.exitCode = 1; continue; }
  const icon = names[comp] || comp;
  (used[icon] = used[icon] || []).push(label);
}
let bad = false;
for (const [icon, labels] of Object.entries(used)) {
  if (labels.length > 1) { bad = true; console.error(`Icon "${icon}" repeated in: ${labels.join(", ")}`); }
}

// the new menu (ESP-025, T01) is data: src/layout/menuModel.js, one `icon: XIcon` per item. Same rule: none repeated, and every icon imported
const modelFile = path.resolve(__dirname, "../src/layout/menuModel.js");
if (fs.existsSync(modelFile)) {
  const model = fs.readFileSync(modelFile, "utf8");
  const modelNames = {};
  for (const m of model.matchAll(/import (\w+) from "lucide-react\/dist\/esm\/icons\/([\w-]+)";/g)) modelNames[m[1]] = m[2];
  const modelUsed = {};
  for (const m of model.matchAll(/label: ([^,]+?),\s*icon: (\w+)/g)) (modelUsed[modelNames[m[2]] || m[2]] = modelUsed[modelNames[m[2]] || m[2]] || []).push(m[1].trim());
  for (const m of model.matchAll(/icon: (\w+)/g)) {
    if (!modelNames[m[1]]) { console.error(`menuModel.js: icon "${m[1]}" is not imported`); bad = true; }
  }
  for (const [icon, all] of Object.entries(modelUsed)) {
    // the same entry written twice for two situations (e.g. "Comece aqui" for the management and for the others) is one entry
    const labels = [...new Set(all)];
    if (labels.length > 1) { bad = true; console.error(`menuModel.js: icon "${icon}" repeated in: ${labels.join(", ")}`); }
  }
  console.log(`New menu model: ${Object.keys(modelUsed).length} icons, none repeated.`);
}
if (bad) process.exit(1);
console.log(`Menu icons ok: ${Object.keys(used).length} entries, none repeated.`);
