import { vi } from "vitest";

(process.env as Record<string, string>).NODE_ENV = "test";
process.env.DATABASE_URL ??= "postgresql://test:test@localhost:5432/test";
process.env.AUTH_SECRET ??= "test-secret-test-secret-test-secret-1234";
process.env.APP_ENCRYPTION_KEY ??= Buffer.alloc(32, 7).toString("base64");
process.env.APP_ENCRYPTION_KEY_VERSION ??= "1";
process.env.CRON_SECRET ??= "test-cron-secret-123456";
// the unit tests check the current operation (its time zone), the one the installation that existed before keeps as a setting
process.env.APP_TIMEZONE ??= "America/Porto_Velho";

// "server-only" é um marcador do Next; em testes é um módulo vazio.
vi.mock("server-only", () => ({}));

// the unit tests check the texts of the current operation: its company (helpers/Company starts with its values when COMPANY_PROFILE is
// "atual", the same switch the migrations use). A test of a new installation calls useCompanyForTests with its own.
process.env.COMPANY_PROFILE ??= "atual";
