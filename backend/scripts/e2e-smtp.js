/* eslint-disable */
// A tiny SMTP server for the e2e suites: it accepts any message and keeps it (the invites of the coordination go only by e-mail).
// mock.mailedLinks(to): the tokens of the invite links e-mailed to one address, oldest first.
const net = require("net");

// options.onlyDomain: a recipient of another domain is refused (550) and kept in mock.violations (the tests of alerts: only fictitious addresses);
// mock.failing = true: every recipient is refused (a failure of the transport, simulated)
module.exports = (port, options = {}) => {
  const inbox = [];
  const violations = [];
  const mock = { failing: false };
  let server;
  const start = () => new Promise(resolve => {
    server = net.createServer(sock => {
      let mode = "cmd", buf = "";
      sock.write("220 mock ESMTP\r\n");
      sock.on("data", chunk => {
        buf += chunk.toString();
        if (mode === "data") {
          if (buf.endsWith("\r\n.\r\n")) { inbox.push(buf.replace(/=\r?\n/g, "").replace(/=3D/g, "=")); buf = ""; mode = "cmd"; sock.write("250 queued\r\n"); }
          return;
        }
        const lines = buf.split("\r\n"); buf = lines.pop();
        for (const line of lines) {
          if (/^EHLO|^HELO/i.test(line)) sock.write("250-mock\r\n250-AUTH PLAIN LOGIN\r\n250 8BITMIME\r\n");
          else if (/^AUTH PLAIN/i.test(line)) sock.write("235 ok\r\n");
          else if (/^RCPT TO:/i.test(line)) {
            const to = ((line.match(/<([^>]*)>/) || [])[1] || "").toLowerCase();
            if (options.onlyDomain && !to.endsWith(`@${options.onlyDomain}`)) { violations.push(to); sock.write("550 blocked by the test\r\n"); }
            else if (mock.failing) sock.write("550 simulated failure\r\n");
            else sock.write("250 ok\r\n");
          }
          else if (/^DATA/i.test(line)) { mode = "data"; sock.write("354 go\r\n"); }
          else if (/^QUIT/i.test(line)) { sock.write("221 bye\r\n"); sock.end(); }
          else sock.write("250 ok\r\n");
        }
      });
      sock.on("error", () => {});
    });
    server.listen(port, "127.0.0.1", resolve);
  });
  const close = () => { if (server) server.close(); };
  const mailedLinks = to => inbox.filter(m => new RegExp(`^To: .*${to.replace(".", "\\.")}`, "mi").test(m)).map(m => (m.match(/redefinir-senha\/([a-f0-9]{64})/) || [])[1]).filter(Boolean);
  return Object.assign(mock, { inbox, violations, start, close, mailedLinks });
};
