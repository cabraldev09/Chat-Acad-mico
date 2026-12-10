// What the server answers when a ready-made message (a grade, a print) went out: when the official number was out of its 24 hours, the send
// moved to a QR Code number, and the person is told which one, so nothing goes out through a number they did not expect.
export const sentThrough = (data) =>
  data && data.fellBack && data.connection
    ? ` Foi pelo número "${data.connection.name}", porque o número oficial está fora das 24 horas.`
    : "";

// the kind of number, to tell them apart in the list
export const connectionKind = (w) => (w && w.channel === "whatsapp_cloud" ? " (oficial)" : w && w.channel === "whatsapp" ? " (QR Code)" : "");
