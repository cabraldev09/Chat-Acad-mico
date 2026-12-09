import { Op } from "sequelize";

// A Sequelize model in memory, for the tests that need a few tables with their real rules (equality, null, lt/gte, lists) and no database.
type Db = { tables: Record<string, any[]>; seq: number; users?: Record<number, any> };

const test = (value: any, cond: any): boolean => {
  if (cond === null) return value === null || value === undefined;
  if (Array.isArray(cond)) return cond.includes(value);
  if (cond instanceof Date) return value instanceof Date && value.getTime() === cond.getTime();
  if (cond && typeof cond === "object") {
    const ops = Object.getOwnPropertySymbols(cond);
    if (ops.length) {
      return ops.every(op => {
        const v = cond[op];
        const n = (x: any) => (x instanceof Date ? x.getTime() : x);
        if (op === Op.lt) return value != null && n(value) < n(v);
        if (op === Op.lte) return value != null && n(value) <= n(v);
        if (op === Op.gt) return value != null && n(value) > n(v);
        if (op === Op.gte) return value != null && n(value) >= n(v);
        if (op === Op.in) return v.includes(value);
        if (op === Op.ne) return value !== v;
        throw new Error(`operador não suportado no teste: ${String(op)}`);
      });
    }
  }
  return value === cond;
};
export const matches = (row: any, where: any = {}): boolean => Object.keys(where || {}).every(k => test(row[k], where[k]));

export const memoryModel = (db: Db, table: string) => {
  const rows = (): any[] => (db.tables[table] = db.tables[table] || []);
  const wrap = (data: any) => {
    const r: any = { createdAt: new Date(), updatedAt: new Date(), ...data };
    Object.defineProperties(r, {
      set: { value: (patch: any) => Object.assign(r, patch), enumerable: false },
      save: { value: async () => r, enumerable: false },
      update: { value: async (patch: any) => Object.assign(r, patch), enumerable: false },
      destroy: { value: async () => { db.tables[table] = rows().filter(x => x !== r); }, enumerable: false },
      get: { value: () => ({ ...r }), enumerable: false }
    });
    return r;
  };
  const withIncludes = (r: any, include: any[] = []) => {
    include.forEach(inc => {
      if (inc.as === "client") r.client = (db.tables.clients || []).find(c => c.id === r.clientId) || null;
      if (inc.as === "user") r.user = (db.users || {})[r.userId] || null;
    });
    return r;
  };
  return {
    create: async (data: any) => {
      const r = wrap({ id: db.seq++, ...data });
      rows().push(r);
      return r;
    },
    bulkCreate: async (list: any[]) => Promise.all(list.map(d => { const r = wrap({ id: db.seq++, ...d }); rows().push(r); return r; })),
    findOne: async (opts: any = {}) => rows().find(r => matches(r, opts.where)) || null,
    findByPk: async (id: any) => rows().find(r => r.id === Number(id)) || null,
    findAll: async (opts: any = {}) => rows().filter(r => matches(r, opts.where)).map(r => withIncludes(r, opts.include)).slice(0, opts.limit || 10000),
    count: async (opts: any = {}) => rows().filter(r => matches(r, opts.where)).length,
    update: async (patch: any, opts: any = {}) => {
      const hit = rows().filter(r => matches(r, opts.where));
      hit.forEach(r => Object.assign(r, patch));
      return [hit.length];
    },
    destroy: async (opts: any = {}) => {
      const before = rows().length;
      db.tables[table] = rows().filter(r => !matches(r, opts.where));
      return before - db.tables[table].length;
    }
  };
};
