import Whatsapp from "../../models/Whatsapp";
import { MIN_PASSWORD } from "../../helpers/Passwords";
import { joinRelationshipQueue } from "../RelationshipServices/Relationship";
import * as Yup from "yup";
import { col, fn, where } from "sequelize";

import AppError from "../../errors/AppError";
import { assertRoom } from "../../helpers/Plan";
import { normalizePhone } from "../../helpers/Phone";
import { SerializeUser } from "../../helpers/SerializeUser";
import User from "../../models/User";
import { COORD_AREAS, ROLES } from "../../helpers/Roles";
import { assertApproverAccount, isApproverEmail } from "../BilletServices/Settings";

interface Request {
  email: string;
  password: string;
  name: string;
  queueIds?: number[];
  profile?: string;
  role?: string;
  whatsappId?: number;
  coordArea?: string;
  phone?: string;
  // ESP-021: the e-mail of who is creating the account (undefined = the system itself, never a request)
  actorEmail?: string | null;
  // the account comes from an invite (a random password nobody knows; the person creates one by the link sent to the e-mail)
  invited?: boolean;
}

interface Response {
  email: string;
  name: string;
  id: number;
  profile: string;
}

const CreateUserService = async ({
  email,
  password,
  name,
  queueIds = [],
  profile = "user",
  role,
  whatsappId,
  coordArea,
  phone,
  actorEmail,
  invited = false
}: Request): Promise<Response> => {
  const schema = Yup.object().shape({
    name: Yup.string().trim().required("ERR_NAME_REQUIRED").min(2, "ERR_USER_NAME_SHORT"),
    email: Yup.string()
      .trim()
      .required("ERR_INVALID_EMAIL")
      .email("ERR_INVALID_EMAIL")
      .test(
        "Check-email",
        "ERR_USER_EMAIL_EXISTS",
        async value => {
          if (!value) return false;
          const emailExists = await User.findOne({
            where: where(fn("LOWER", col("email")), value.trim().toLowerCase())
          });
          return !emailExists;
        }
      ),
    password: Yup.string().required("ERR_PASSWORD_REQUIRED").min(MIN_PASSWORD, "ERR_PASSWORD_SHORT")
  });

  try {
    await schema.validate({ email, password, name });
  } catch (err) {
    throw new AppError(err.message);
  }

  if (role !== undefined && !(ROLES as readonly string[]).includes(role)) {
    throw new AppError("ERR_INVALID_ROLE", 400);
  }
  // ESP-021: an account with the e-mail of an approver of the slips is made only by an approver (else an administrator would approve
  // its own batches through it)
  assertApproverAccount(email, actorEmail);
  // G-01: by a request, an approver's account is made only by invite: a password typed by another person would give that person the account
  if (actorEmail !== undefined && !invited && isApproverEmail(email) && String(actorEmail || "").trim().toLowerCase() !== String(email || "").trim().toLowerCase()) {
    throw new AppError("ERR_BILLET_APPROVER_BY_INVITE", 403);
  }
  // the number the person uses must exist (a typo or a deleted connection would leave their sends without a number)
  if (whatsappId && !(await Whatsapp.findByPk(Number(whatsappId), { attributes: ["id"] }))) throw new AppError("ERR_NO_WAPP_FOUND", 404);
  // the role decides the permission level: only "admin" is an administrator
  const finalRole = role || (profile === "admin" ? "admin" : "consultor");
  // the accounts of the plan (resale, MAX_USUARIOS): the screen and the invite both come here
  await assertRoom("users", () => User.count());

  const user = await User.create(
    {
      email: String(email).trim().toLowerCase(),
      password,
      name,
      profile: finalRole === "admin" ? "admin" : "user",
      role: finalRole,
      coordArea: finalRole === "coordenacao" && (COORD_AREAS as readonly string[]).includes(String(coordArea)) ? coordArea : null,
      phone: normalizePhone(phone) || null,
      whatsappId: whatsappId ? whatsappId : null
    },
    { include: ["queues", "whatsapp"] }
  );

  await user.$set("queues", queueIds);
  // the relationship team works from the queue of the department
  if (finalRole === "relacionamento") await joinRelationshipQueue(user.id);

  await user.reload();

  return SerializeUser(user);
};

export default CreateUserService;
