import { Router } from "express";

import isAuth from "../middleware/isAuth";
import isSystemAdmin from "../middleware/isSystemAdmin";
import isManager from "../middleware/isManager";
import canEditUser from "../middleware/canEditUser";
import * as UserController from "../controllers/UserController";

const userRoutes = Router();

userRoutes.get("/users", isAuth, UserController.index);

userRoutes.post("/users", isAuth, isManager, UserController.store);

// the management edits the team; anyone edits their own profile (name, phone, password)
userRoutes.put("/users/:userId", isAuth, canEditUser, UserController.update);

// the register of a person: the management reads anyone; everybody else only their own (the list above serves the selectors)
userRoutes.get("/users/:userId", isAuth, canEditUser, UserController.show);

userRoutes.delete("/users/:userId", isAuth, isSystemAdmin, UserController.remove);

export default userRoutes;
