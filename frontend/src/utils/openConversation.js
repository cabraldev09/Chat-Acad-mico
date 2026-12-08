import api from "../services/api";

// Opens (or finds) the conversation with a contact and answers its id. The server picks the number (the one the person talked to, my own,
// the default, the only one) unless `whatsappId` says which. When the person already has an open conversation there, that one is used
// instead of an error.
export const openConversation = async ({ contactId, userId, whatsappId }) => {
  try {
    const { data } = await api.post("/tickets", { contactId, userId, status: "open", ...(whatsappId ? { whatsappId } : {}) });
    return data.id;
  } catch (err) {
    const body = err && err.response && err.response.data;
    if (body && body.error === "ERR_OTHER_OPEN_TICKET" && body.data && body.data.ticketId) return body.data.ticketId;
    throw err;
  }
};

export default openConversation;
