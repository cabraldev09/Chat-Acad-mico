import Queue from "../models/Queue";
import User from "../models/User";
import Whatsapp from "../models/Whatsapp";
import { roleOf } from "./Roles";

interface SerializedUser {
  acceptsNewTickets: boolean;
  maxOpenTickets: number;
  id: number;
  name: string;
  email: string;
  profile: string;
  role: string;
  coordArea: string | null;
  phone: string | null;
  // ESP-024 6a: the "secretaria" permission of the slips (only the administrator changes it)
  billetDesk: boolean;
  queues: Queue[];
  whatsapp: Whatsapp;
}

export const SerializeUser = (user: User): SerializedUser => {
  return {
    acceptsNewTickets: user.acceptsNewTickets,
    maxOpenTickets: user.maxOpenTickets,
    id: user.id,
    name: user.name,
    email: user.email,
    profile: user.profile,
    role: roleOf(user),
    coordArea: user.coordArea || null,
    phone: user.phone || null,
    billetDesk: !!user.billetDesk,
    queues: user.queues,
    whatsapp: user.whatsapp
  };
};
