// Unsent text of each conversation, kept on this device (like WhatsApp's "Rascunho"). The list listens to the event.
const key = (id) => `draft:${id}`;

export const getDraft = (id) => {
  try {
    return localStorage.getItem(key(id)) || "";
  } catch (e) {
    return "";
  }
};

export const setDraft = (id, text) => {
  try {
    if (text && text.trim()) localStorage.setItem(key(id), text);
    else localStorage.removeItem(key(id));
  } catch (e) {
    /* storage blocked: the draft just is not kept */
  }
  window.dispatchEvent(new CustomEvent("chatDraft", { detail: { ticketId: Number(id) } }));
};

// leaving the system (Sair) on a shared computer: the unsent texts of the conversations (and the test number of the campaigns) do not stay
// for the next person. A login that only expired keeps them (the same person signs in again and finds the text).
export const clearDeviceData = () => {
  try {
    const keys = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i);
      if (k && (k.startsWith("draft:") || k === "campaignTestNumber")) keys.push(k);
    }
    keys.forEach((k) => localStorage.removeItem(k));
  } catch (e) {
    /* storage blocked: nothing was kept */
  }
};
