import { Request, Response } from "express";

import { getIO } from "../libs/socket";
import AppError from "../errors/AppError";
import { isManagerRole, roleOf } from "../helpers/Roles";
import { SEALED_SETTINGS } from "../helpers/SecretSettings";
import { isUiFlagKey } from "../helpers/UiFlags";
import User from "../models/User";
import { approverEmails, isApproverEmail } from "../services/BilletServices/Settings";

import UpdateSettingService, { CREATABLE, CREATABLE_PREFIX } from "../services/SettingServices/UpdateSettingService";
import ListSettingsService from "../services/SettingServices/ListSettingsService";

// The generic list of settings is for the administration (the coordination has the same powers, see Roles.isManagerRole). The secrets never
// travel in it: the e-mail password lives only behind /mail/settings, the AI keys behind /ai-keys (the list shows only whether they are set).
export const index = async (req: Request, res: Response): Promise<Response> => {
  if (!isManagerRole(roleOf(req.user))) {
    throw new AppError("ERR_NO_PERMISSION", 403);
  }

  const settings = await ListSettingsService();
  // the old single API token is a working credential (isAuthApi): only the administrator reads it, like the other API tokens
  const strictAdmin = roleOf(req.user) === "admin";
  const visible = (settings || [])
    .filter(s => s.key !== "mail_pass" && (strictAdmin || s.key !== "userApiToken"))
    .map(s => (SEALED_SETTINGS.includes(s.key) ? { ...s.toJSON(), value: s.value ? "••••••••" : "" } : s));
  return res.status(200).json(visible);
};

export const update = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const { settingKey: key } = req.params;
  if (!isManagerRole(roleOf(req.user))) {
    throw new AppError("ERR_NO_PERMISSION", 403);
  }
  // secrets have their own routes (sealed at rest); writing them here would store them in plain text
  if (key === "consultant_copilot" || key === "mail_pass" || SEALED_SETTINGS.includes(key)) throw new AppError("ERR_NO_PERMISSION", 403);
  // the e-mail of the system, while there are approvers of the slips, is changed only by an approver (G-01, R-1: the same rule of
  // PUT /mail/settings; else this route would be the way around it)
  if (key.startsWith("mail_") && approverEmails().length) {
    const actor = await User.findByPk(req.user.id, { attributes: ["email"] });
    if (!isApproverEmail(actor?.email)) throw new AppError("ERR_BILLET_APPROVER_MAIL", 403);
  }
  // the switches of the new screens (ESP-025): the system administrator's alone (the coordination has these keys in the allow list below,
  // so it is refused here first); the value is checked by the service
  if (isUiFlagKey(key) && roleOf(req.user) !== "admin") throw new AppError("ERR_NO_PERMISSION", 403);
  // the API token is the administrator's alone (it authenticates the external integrations)
  if (key === "userApiToken" && roleOf(req.user) !== "admin") throw new AppError("ERR_NO_PERMISSION", 403);
  // the retention of conversations and voice notes deletes content: only through its own route (administrator, validated days)
  if (key.startsWith("retention_")) throw new AppError("ERR_NO_PERMISSION", 403);
  // the account of the charges (Efí) is set only on its own screen, by the administrator (Configurações, Pagamentos)
  if (key.startsWith("efi_")) throw new AppError("ERR_NO_PERMISSION", 403);
  // the reseller's late notice to a client (ESP-018) is edited only by the owner of the resale, on its own route (Clientes da revenda)
  if (key.startsWith("reseller_")) throw new AppError("ERR_NO_PERMISSION", 403);
  // Captação: the Meta Conversions API and the public page of the analysis are switched on only on their own screen (administrator)
  if (key.startsWith("meta_capi_") || key.startsWith("aproveitamento_")) throw new AppError("ERR_NO_PERMISSION", 403);
  // Publicações: the switch that sends posts to the networks is turned on only on its own route (administrator, PUT /posts/settings)
  if (key.startsWith("posts_")) throw new AppError("ERR_NO_PERMISSION", 403);
  // the Facebook login (Pages) and the TikTok app: their own routes, the administrator's alone (they hold secrets and switches)
  if (key.startsWith("facebook_") || key.startsWith("tiktok_")) throw new AppError("ERR_NO_PERMISSION", 403);
  // the price of a model enters the daily cap of the AI in dollars: like the caps (Limites e orçamento), the administrator's alone
  if (key.startsWith("ai_price_") && roleOf(req.user) !== "admin") throw new AppError("ERR_NO_PERMISSION", 403);
  // the coordination writes only the settings of its screens (an allow list): the rest of the table (the e-mail server, the readings,
  // the old API token, Meta...) is the administrator's. A list of what is forbidden let the coordination point the e-mail server to
  // its own and receive the administrator's password reset link.
  if (roleOf(req.user) !== "admin" && !CREATABLE.includes(key) && !CREATABLE_PREFIX.some(p => key.startsWith(p))) {
    throw new AppError("ERR_NO_PERMISSION", 403);
  }
  const { value } = req.body;

  const setting = await UpdateSettingService({
    key,
    value
  });

  // the "settings" event reaches every manager: the API token never travels in it (the administrator who changed it has the answer)
  if (key !== "userApiToken") {
    const io = getIO();
    io.emit("settings", {
      action: "update",
      setting
    });
  }

  return res.status(200).json(setting);
};
