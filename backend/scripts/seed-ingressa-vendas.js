/* eslint-disable */
// Seed of the environment "Ingressa Vendas" (the installation where the Ingressa sells the system to keepers of teaching polos).
// Run ONLY in that environment, by hand, after the migrations and after the company is saved (Configurações → Empresa e marca):
//   node scripts/seed-ingressa-vendas.js            (pasta backend, depois de npm run build; no contêiner: /app/backend)
// Idempotent: makes the funnel "Mantenedores" and its columns, the custom fields (instituicao, cargo, cidade, quantidade_polos) and the
// agent of B2B prospecting turned off, with the knowledge of the Ingressa; only what is missing. No secret, no message, no call to the Meta.
// The step by step is in docs/INGRESSA-VENDAS.md (services/SystemServices/IngressaVendas.ts has the texts).
require("dotenv").config();

(async () => {
  const sequelize = require("../dist/database").default;
  try {
    const { seedIngressaVendas } = require("../dist/services/SystemServices/IngressaVendas");
    const out = await seedIngressaVendas();
    if (out.created.length) console.log(`[ingressa] Criado: ${out.created.join(", ")}.`);
    else console.log("[ingressa] Nada a criar: tudo já existia.");
    console.log("[ingressa] O agente fica desligado: revise, teste pelo Testar e ative em Agentes de IA.");
  } catch (err) {
    console.error(`[ingressa] ${err.message}`);
    process.exitCode = 1;
  } finally {
    await sequelize.close().catch(() => undefined);
  }
})();
