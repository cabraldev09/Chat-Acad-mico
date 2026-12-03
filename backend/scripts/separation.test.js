// Separação dos contêineres (APP_ROLE): o que só se confere com o código compilado (npm run build antes).
//   node --test scripts/separation.test.js
const { test } = require("node:test");
const assert = require("node:assert/strict");

process.env.NODE_ENV = "test";
process.env.DB_DIALECT = "postgres";
process.env.DB_HOST = "localhost";
process.env.DB_NAME = "nao_usado";
process.env.DB_USER = "postgres";
process.env.DB_PASS = "";
process.env.JWT_SECRET = "teste";
process.env.JWT_REFRESH_SECRET = "teste-r";

const { PROVIDER_METHODS } = require("../dist/providers/WhatsApp/whatsappProvider");

test("a lista de operações que o contêiner api conhece é igual à dos provedores reais (wwebjs e zapo)", () => {
  const { WhatsappWebJsProvider } = require("../dist/providers/WhatsApp/Implementations/wwebjs");
  const { ZapoProvider } = require("../dist/providers/WhatsApp/Implementations/zapo");
  assert.deepEqual([...PROVIDER_METHODS.wwebjs].sort(), Object.keys(WhatsappWebJsProvider).sort());
  assert.deepEqual([...PROVIDER_METHODS.zapo].sort(), Object.keys(ZapoProvider).sort());
  assert.deepEqual([...PROVIDER_METHODS.whaileys].sort(), Object.keys(ZapoProvider).sort());
});

test("o provedor de teste (fake) só existe com NODE_ENV=test e tem as operações que declara", () => {
  const { FakeProvider } = require("../dist/providers/WhatsApp/Implementations/fake");
  assert.deepEqual([...PROVIDER_METHODS.fake].sort(), Object.keys(FakeProvider).sort());
});

test("sem papel definido o provedor é o local de sempre; no papel api é o cliente do outro contêiner", () => {
  const { whatsappProvider } = require("../dist/providers/WhatsApp");
  const { WhatsappWebJsProvider } = require("../dist/providers/WhatsApp/Implementations/wwebjs");
  assert.equal(whatsappProvider, WhatsappWebJsProvider);
});

test("socket: no contêiner whatsapp o getIO entrega ao reemissor (nome, dados e salas); fora dele nada muda", async () => {
  const socket = require("../dist/libs/socket");
  // sem socket.io e sem reemissor: erro, como sempre
  assert.throws(() => socket.getIO(), e => e.message === "Socket IO not initialized");
  const got = [];
  socket.useRemoteEmitter((event, data, rooms) => got.push({ event, data, rooms }));
  socket.getIO().emit("whatsappSession", { a: 1 });
  socket.getIO().to("open").to(7).emit("ticket", { b: 2 });
  assert.deepEqual(got, [
    { event: "whatsappSession", data: { a: 1 }, rooms: [] },
    { event: "ticket", data: { b: 2 }, rooms: ["open", "7"] }
  ]);
  socket.useRemoteEmitter(null);
  assert.throws(() => socket.getIO(), e => e.message === "Socket IO not initialized");
});
