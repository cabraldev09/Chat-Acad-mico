import { searchSql } from "../../helpers/Search";
import { Sequelize, Op } from "sequelize";
import Queue from "../../models/Queue";
import User from "../../models/User";
import Whatsapp from "../../models/Whatsapp";

interface Request {
  searchParam?: string;
  pageNumber?: string | number;
}

interface Response {
  users: User[];
  count: number;
  hasMore: boolean;
}

const ListUsersService = async ({
  searchParam = "",
  pageNumber = "1"
}: Request): Promise<Response> => {
  // the search of the whole system (helpers/Search): no accents, words in any order
  const cond = searchSql(searchParam, ['"User"."name"', '"User"."email"']);
  const whereCondition: any = cond ? { [Op.and]: [Sequelize.literal(cond)] } : {};
  const limit = 20;
  const offset = limit * (+pageNumber - 1);

  const { count, rows: users } = await User.findAndCountAll({
    where: whereCondition,
    attributes: ["name", "id", "email", "profile", "role", "coordArea", "phone", "billetDesk", "createdAt"],
    limit,
    offset,
    // users with several queues are one user (without this the total counted them once per queue)
    distinct: true,
    order: [["createdAt", "DESC"]],
    include: [
      { model: Queue, as: "queues", attributes: ["id", "name", "color"] },
      { model: Whatsapp, as: "whatsapp", attributes: ["id", "name"] }
    ]
  });

  const hasMore = count > offset + users.length;

  return {
    users,
    count,
    hasMore
  };
};

export default ListUsersService;
