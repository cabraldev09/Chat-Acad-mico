import axios, { AxiosInstance } from "axios";

// every call to another service (Meta, OpenAI, e-mail...) has a time limit: a connection that never answers fails instead of holding the
// background task that made it forever
export const HTTP_TIMEOUT_MS = Number(process.env.HTTP_TIMEOUT_MS) || 30000;

export const applyHttpDefaults = (client: AxiosInstance = axios): void => {
  if (!client.defaults.timeout) client.defaults.timeout = HTTP_TIMEOUT_MS;
};
