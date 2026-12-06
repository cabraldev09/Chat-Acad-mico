import AutomationTrigger from "../../models/AutomationTrigger";
import SocialPost from "../../models/SocialPost";
import { COMMENT_EVENT } from "../ChannelServices/InstagramComments";
import { PostAutomation, parseJson } from "./Posts";

// The automation chosen with a scheduled post: when the post goes out, the "Comentário em post" trigger is created for the id the network
// gave it, active, with the words, the replies and the flow chosen (docs/PUBLICACOES.md). It is a common trigger from then on: it shows in
// Chatbot e fluxos > Gatilhos, where it can be changed or switched off. Created once per post (triggerId).
export const attachAutomation = async (post: SocialPost, mediaId: string | null): Promise<string | null> => {
  const a = parseJson<PostAutomation | null>(post.automation, null);
  if (!a || post.triggerId || post.network !== "instagram") return null;
  if (!mediaId) return "Publicado, mas a automação de comentários não foi ligada: o Instagram não devolveu o id do post. Crie o gatilho em Chatbot e fluxos.";
  const label = String(post.caption || "").replace(/\s+/g, " ").trim().slice(0, 40) || "sem legenda";
  const when = new Date().toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
  const trigger = await AutomationTrigger.create({
    name: `Post de ${when}: ${label}`.slice(0, 80),
    event: COMMENT_EVENT,
    config: JSON.stringify({ whatsappId: post.whatsappId, mediaId: String(mediaId), keywords: a.keywords, publicReplies: a.publicReplies, dmText: a.dmText }),
    flowId: a.flowId || null,
    active: true,
    createdBy: post.createdBy || null
  } as any);
  const [saved] = await SocialPost.update({ triggerId: trigger.id } as any, { where: { id: post.id, triggerId: null } as any });
  // another turn attached one first: this one goes away (one trigger per post)
  if (!saved) await trigger.destroy();
  return null;
};
