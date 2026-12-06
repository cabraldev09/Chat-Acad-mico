import { Router } from "express";

import isAuth from "../middleware/isAuth";
import isManager from "../middleware/isManager";
import * as Post from "../controllers/PostController";

// Publicações (docs/PUBLICACOES.md): the administration and the coordination (isManager). Inside, the coordination sees only the posts of
// its polos and the ones it created, and the connections it reaches (PostController).
const r = Router();
r.get("/posts/overview", isAuth, isManager, Post.overview);
r.get("/posts", isAuth, isManager, Post.index);
r.get("/posts/:id", isAuth, isManager, Post.show);
r.post("/posts", isAuth, isManager, Post.store);
r.put("/posts/:id", isAuth, isManager, Post.update);
r.delete("/posts/:id", isAuth, isManager, Post.remove);
export default r;
