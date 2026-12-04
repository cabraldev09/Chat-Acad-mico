import { Router } from "express";
import isAuth from "../middleware/isAuth";
import { cached } from "../middleware/refCache";

import isSystemAdmin from "../middleware/isSystemAdmin";
import { installModules } from "../helpers/InstallPlan";
import * as SettingController from "../controllers/SettingController";

const settingRoutes = Router();

settingRoutes.get("/settings", isAuth, cached(), SettingController.index);

// the plan of the installation (INSTALL_PLAN) and its modules, read only: only the administrator (docs/PLANOS.md)
settingRoutes.get("/install-plan", isAuth, isSystemAdmin, async (_req, res) => res.json(await installModules()));

// routes.get("/settings/:settingKey", isAuth, SettingsController.show);

// change setting key to key in future
settingRoutes.put("/settings/:settingKey", isAuth, SettingController.update);

export default settingRoutes;
