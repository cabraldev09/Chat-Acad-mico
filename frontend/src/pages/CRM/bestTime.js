// Onda 4, item 4: the best time of a lead (GET /leads/:id/best-time) on the screen.

const SOURCE = { lead: "", course: " (pelo curso)", general: " (média dos leads)" };

// "Costuma responder: terça e quinta, das 19h às 21h (pelo curso)"; null when there is not enough data
export const bestTimeText = (best) => (best && best.text ? `Costuma responder: ${best.text}${SOURCE[best.source] || ""}` : null);

const pad = (n) => String(n).padStart(2, "0");

// the next start of the lead's window, at least 30 minutes from now, on one of its days ("any day" when none), as the value of a
// datetime-local field
export const nextBestSlot = (window, now = new Date()) => {
  if (!window || typeof window.from !== "number") return "";
  for (let i = 0; i < 8; i += 1) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i, window.from, 0, 0, 0);
    if (d.getTime() < now.getTime() + 30 * 60000) continue;
    if (window.days && window.days.length && !window.days.includes(d.getDay())) continue;
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:00`;
  }
  return "";
};
