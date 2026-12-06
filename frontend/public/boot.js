// The first loading ring (the .boot of index.html) in the theme the person chose (or the one of the system) and, in the light theme, in the color
// of the company saved by the last visit (CompanyContext). A file of the site and not a script inside index.html: the Content-Security-Policy
// (script-src 'self', vercel.json) blocks scripts written in the page. Test: src/__tests__/boot-script.test.js.
(function () {
  try {
    var boot = document.querySelector(".boot");
    if (!boot) return;
    var t = localStorage.getItem("theme");
    var dark = t ? t === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
    var c = JSON.parse(localStorage.getItem("company") || "null");
    if (dark) boot.className += " is-dark";
    else if (c && /^#[0-9a-f]{3,6}$/i.test(c.color || "")) boot.style.color = c.color;
  } catch (e) {}
})();
