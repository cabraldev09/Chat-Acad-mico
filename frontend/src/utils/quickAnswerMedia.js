// The optional file of a quick answer (image, audio, video or PDF up to 16 MB). The server checks the content again; here the person only gets
// the answer sooner. Inserting the reply with "/" in a conversation attaches the file with the text as its caption.
export const QUICK_MEDIA_MAX = 16 * 1024 * 1024;
export const QUICK_MEDIA_ACCEPT = "image/*,audio/*,video/*,application/pdf";

export const quickMediaProblem = (file) => {
  if (!file) return null;
  if (file.size > QUICK_MEDIA_MAX) return "O arquivo passa de 16 MB. Escolha um arquivo menor.";
  if (!/^(image|audio|video)\//.test(file.type || "") && file.type !== "application/pdf") return "Use uma imagem, um áudio, um vídeo ou um PDF.";
  return null;
};

// what is sent to POST/PUT /quickAnswers: the same JSON as before, or a form when a file is added or removed
export const quickAnswerBody = (values, file, removeMedia) => {
  if (!file && !removeMedia) return values;
  const form = new FormData();
  form.append("shortcut", values.shortcut || "");
  form.append("message", values.message || "");
  if (file) form.append("media", file);
  else form.append("removeMedia", "1");
  return form;
};

// the file of a reply, ready to go to the preview of the conversation
export const fileOfQuickAnswer = async (api, answer) => {
  const { data } = await api.get(`/quickAnswers/${answer.id}/media`, { responseType: "blob" });
  return new File([data], answer.mediaName || "arquivo", { type: answer.mediaType || (data && data.type) || "" });
};
