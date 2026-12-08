import { Router } from "express";

import isAuth from "../middleware/isAuth";
import isManager from "../middleware/isManager";
import isSystemAdmin from "../middleware/isSystemAdmin";
import * as Post from "../controllers/PostController";
import * as Tiktok from "../controllers/TiktokController";

// Publicações (docs/PUBLICACOES.md): the administration and the coordination (isManager). Inside, the coordination sees only the posts of
// its polos and the ones it created, and the connections it reaches (PostController).
const r = Router();
r.get("/posts/overview", isAuth, isManager, Post.overview);
r.get("/posts/limit/:whatsappId", isAuth, isManager, Post.limit);
// the switch that sends the posts to Instagram: the administrator alone
r.put("/posts/settings", isAuth, isSystemAdmin, Post.saveSettings);
// TikTok: the app is the administrator's alone; the management connects the accounts and reads the creator data before posting
r.get("/posts/tiktok/app", isAuth, isSystemAdmin, Tiktok.getApp);
r.put("/posts/tiktok/app", isAuth, isSystemAdmin, Tiktok.putApp);
r.get("/posts/tiktok/authorize", isAuth, isManager, Tiktok.authorize);
r.get("/posts/tiktok/accounts", isAuth, isManager, Tiktok.accounts);
r.delete("/posts/tiktok/accounts/:accountId", isAuth, isManager, Tiktok.removeAccount);
r.get("/posts/tiktok/creator/:accountId", isAuth, isManager, Tiktok.creator);
r.get("/posts/summary", isAuth, isManager, Post.summary);
// a publication for several networks (one post per network, the same groupId): edit and remove all of it at once
r.put("/posts/groups/:key", isAuth, isManager, Post.updateGroup);
r.delete("/posts/groups/:key", isAuth, isManager, Post.removeGroup);
r.get("/posts", isAuth, isManager, Post.index);
r.get("/posts/:id", isAuth, isManager, Post.show);
r.post("/posts", isAuth, isManager, Post.store);
r.put("/posts/:id", isAuth, isManager, Post.update);
r.delete("/posts/:id", isAuth, isManager, Post.remove);
r.post("/posts/:id/retry", isAuth, isManager, Post.retry);
export default r;
