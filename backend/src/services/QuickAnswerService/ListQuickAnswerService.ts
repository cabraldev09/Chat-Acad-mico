import { searchSql } from "../../helpers/Search";
import { Op, Sequelize } from "sequelize";
import QuickAnswer from "../../models/QuickAnswer";

interface Request {
  searchParam?: string;
  pageNumber?: string;
}

interface Response {
  quickAnswers: QuickAnswer[];
  count: number;
  hasMore: boolean;
}

const ListQuickAnswerService = async ({
  searchParam = "",
  pageNumber = "1"
}: Request): Promise<Response> => {
  // typing "/ficha" in a conversation must find "fichamatricula": the shortcut counts as much as the text
  // the search of the whole system (helpers/Search): no accents, words in any order
  const cond = searchSql(searchParam, ['"QuickAnswer"."shortcut"', '"QuickAnswer"."message"']);
  const whereCondition: any = cond ? { [Op.and]: [Sequelize.literal(cond)] } : {};
  const limit = 40;
  const offset = limit * (+pageNumber - 1);

  const { count, rows: quickAnswers } = await QuickAnswer.findAndCountAll({
    where: whereCondition,
    limit,
    offset,
    order: [["shortcut", "ASC"]]
  });

  const hasMore = count > offset + quickAnswers.length;

  return {
    quickAnswers,
    count,
    hasMore
  };
};

export default ListQuickAnswerService;
