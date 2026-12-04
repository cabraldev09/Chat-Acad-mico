import dotenv from "dotenv";

dotenv.config({
  path: process.env.NODE_ENV === "test" ? ".env.test" : ".env"
});

// every call to another service gets a time limit (after the .env is read, so HTTP_TIMEOUT_MS there counts)
// eslint-disable-next-line @typescript-eslint/no-var-requires
require("./config/http").applyHttpDefaults();
