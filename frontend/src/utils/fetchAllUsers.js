import api from "../services/api";

// The list of users answers 20 at a time: a selector (owner, member of a polo, filter) that reads only the first page
// cannot offer the older users. This reads every page; the answer has the same shape as one page ({ data: { users } }),
// so the screens that used the single call keep their code.
// Many screens ask for it (17 places): one answer is shared for a minute, and screens asking at the same time share the
// same request. A failure is not kept. Any change to users, invites or the login (POST, PUT, DELETE) drops the copy.
const FRESH_MS = 60000;
let cached = null; // { at, promise }

const readAll = async () => {
  let all = [];
  for (let page = 1; page <= 25; page += 1) {
    // eslint-disable-next-line no-await-in-loop
    const { data } = await api.get("/users", { params: { pageNumber: page } });
    all = all.concat((data && data.users) || []);
    if (!data || !data.hasMore) break;
  }
  return all;
};

export const clearUsersCache = () => { cached = null; };

if (api.interceptors) {
  api.interceptors.request.use((config) => {
    const method = String(config.method || "get").toLowerCase();
    if (method !== "get" && /^\/?(users|invites|auth)\b/.test(String(config.url || ""))) clearUsersCache();
    return config;
  });
}

export const fetchAllUsers = () => {
  if (cached && Date.now() - cached.at < FRESH_MS) return cached.promise.then((list) => list.slice());
  const entry = { at: Date.now(), promise: null };
  entry.promise = readAll().catch((err) => {
    if (cached === entry) cached = null;
    throw err;
  });
  cached = entry;
  return entry.promise.then((list) => list.slice());
};

export const fetchAllUsersPage = async () => ({ data: { users: await fetchAllUsers() } });
