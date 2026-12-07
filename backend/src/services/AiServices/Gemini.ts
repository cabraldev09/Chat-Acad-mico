// Google Gemini through its REST API (v1beta generateContent, function calling). The agents already speak the shape of the OpenAI chat
// (messages, tools, tool_calls): the request is translated to Gemini on the way out and the answer back on the way in, so the loop of the
// tools, the budget (callWithBudget reads max_completion_tokens) and the usage accounting (usageCounts) stay the same for the three providers.
// The key goes in the x-goog-api-key header, never in the address (an address can end up in a log).

export const GEMINI_URL = (): string => process.env.GEMINI_API_URL || "https://generativelanguage.googleapis.com";
export const geminiEndpoint = (model: string): string => `${GEMINI_URL()}/v1beta/models/${encodeURIComponent(String(model || "").replace(/^models\//, ""))}:generateContent`;
export const geminiHeaders = (apiKey: string): Record<string, string> => ({ "x-goog-api-key": apiKey, "content-type": "application/json" });

// the subset of JSON Schema the API accepts in a function declaration (additionalProperties, $schema and the like are refused)
const SCHEMA_KEYS = new Set(["type", "format", "description", "nullable", "enum", "items", "properties", "required", "minItems", "maxItems", "minimum", "maximum", "minLength", "maxLength", "pattern", "anyOf", "title"]);
const cleanSchema = (schema: any): any => {
  if (!schema || typeof schema !== "object" || Array.isArray(schema)) return schema;
  const out: any = {};
  for (const [key, value] of Object.entries(schema)) {
    if (!SCHEMA_KEYS.has(key)) continue;
    if (key === "type" && Array.isArray(value)) {
      // ["string", "null"] → "string" + nullable
      const types = (value as any[]).filter(t => t !== "null");
      out.type = types[0] || "string";
      if (types.length < (value as any[]).length) out.nullable = true;
    } else if (key === "properties") {
      out.properties = Object.fromEntries(Object.entries(value as any).map(([k, v]) => [k, cleanSchema(v)]));
    } else if (key === "items") {
      out.items = cleanSchema(value);
    } else if (key === "anyOf" && Array.isArray(value)) {
      out.anyOf = value.map(cleanSchema);
    } else {
      out[key] = value;
    }
  }
  return out;
};

const declarationOf = (tool: any): any => {
  const fn = tool?.function || tool;
  const decl: any = { name: fn.name, description: fn.description || "" };
  const params = fn.parameters || fn.input_schema;
  // an object without properties is refused by the API: the tool goes without parameters
  if (params && Object.keys(params.properties || {}).length) decl.parameters = cleanSchema(params);
  return decl;
};

const contentText = (content: any): string => (Array.isArray(content) ? content.map(p => (typeof p === "string" ? p : p?.text || "")).join("") : String(content ?? ""));

const parseArgs = (raw: any): any => {
  if (raw && typeof raw === "object") return raw;
  try { return JSON.parse(String(raw || "{}")); } catch (e) { return {}; }
};

// the response of a function must be an object for the API
const responseOf = (content: any): any => {
  const text = contentText(content);
  try {
    const value = JSON.parse(text);
    if (value && typeof value === "object" && !Array.isArray(value)) return value;
    return { resultado: value };
  } catch (e) {
    return { resultado: text };
  }
};

// how much the model may think before answering: the 2.5 Flash models answer without thinking (it would eat the short answer
// ceiling of the agents); the 2.5 Pro cannot turn it off and gets the smallest budget; the Gemini 3 models get the low level
const thinkingOf = (model: string): { config?: any; extra: number } => {
  const m = String(model || "").toLowerCase().replace(/^models\//, "");
  if (/^gemini-2\.5-pro/.test(m)) return { config: { thinkingBudget: 128 }, extra: 256 };
  if (/^gemini-2\.5-flash/.test(m)) return { config: { thinkingBudget: 0 }, extra: 0 };
  if (/^gemini-3/.test(m)) return { config: { thinkingLevel: "low" }, extra: 1024 };
  return { extra: 0 };
};

export const toGeminiRequest = (body: any): any => {
  const messages: any[] = Array.isArray(body?.messages) ? body.messages : [];
  const system = messages.filter(m => m.role === "system").map(m => contentText(m.content)).filter(Boolean).join("\n\n");
  // the name of each tool call, for its result (the API pairs a result with its call by the name)
  const names = new Map<string, string>();
  for (const m of messages) for (const call of m.tool_calls || []) names.set(String(call.id), String(call.function?.name || ""));

  const contents: any[] = [];
  const add = (role: "user" | "model", parts: any[]) => {
    if (!parts.length) return;
    const last = contents[contents.length - 1];
    // two turns in a row of the same side go together (results of several tools, a text after them)
    if (last && last.role === role) last.parts.push(...parts);
    else contents.push({ role, parts: [...parts] });
  };
  for (const m of messages) {
    if (m.role === "system") continue;
    if (m.role === "assistant") {
      // the turn of the model goes back exactly as it came (Gemini requires its thought signatures in the round trip of a tool)
      if (Array.isArray(m._geminiParts) && m._geminiParts.length) { add("model", m._geminiParts); continue; }
      const parts: any[] = [];
      const text = contentText(m.content);
      if (text) parts.push({ text });
      for (const call of m.tool_calls || []) parts.push({ functionCall: { name: call.function?.name, args: parseArgs(call.function?.arguments) } });
      add("model", parts);
      continue;
    }
    if (m.role === "tool") {
      add("user", [{ functionResponse: { name: names.get(String(m.tool_call_id)) || String(m.name || ""), response: responseOf(m.content) } }]);
      continue;
    }
    const text = contentText(m.content);
    if (text) add("user", [{ text }]);
  }

  const thinking = thinkingOf(body?.model);
  const maxTokens = Number(body?.max_completion_tokens || body?.max_tokens || 0);
  const generationConfig: any = {};
  if (maxTokens > 0) generationConfig.maxOutputTokens = maxTokens + thinking.extra;
  if (typeof body?.temperature === "number") generationConfig.temperature = body.temperature;
  if (typeof body?.top_p === "number") generationConfig.topP = body.top_p;
  if (body?.response_format?.type === "json_object" || body?.response_format?.type === "json_schema") generationConfig.responseMimeType = "application/json";
  if (thinking.config) generationConfig.thinkingConfig = thinking.config;

  const request: any = { contents, generationConfig };
  if (system) request.systemInstruction = { parts: [{ text: system }] };
  const tools: any[] = Array.isArray(body?.tools) ? body.tools : [];
  if (tools.length) request.tools = [{ functionDeclarations: tools.map(declarationOf) }];
  return request;
};

// the reasons Gemini gives when it refuses to answer for its own filters
const BLOCKED = new Set(["SAFETY", "PROHIBITED_CONTENT", "BLOCKLIST", "SPII", "RECITATION", "IMAGE_SAFETY", "OTHER"]);

export const geminiBlocked = (reason: string): Error => Object.assign(new Error(`Gemini blocked the answer (${reason})`), { code: "GEMINI_BLOCKED", reason });

// the answer of Gemini in the shape of the OpenAI chat: choices[0].message (content, tool_calls) and usage (prompt_tokens with the cache
// inside, completion_tokens with the thinking, which Gemini charges as output)
export const fromGeminiResponse = (data: any): any => {
  const meta = data?.usageMetadata || {};
  const usage = {
    prompt_tokens: Number(meta.promptTokenCount || 0),
    completion_tokens: Number(meta.candidatesTokenCount || 0) + Number(meta.thoughtsTokenCount || 0),
    prompt_tokens_details: { cached_tokens: Number(meta.cachedContentTokenCount || 0) }
  };
  const blockReason = data?.promptFeedback?.blockReason;
  if (blockReason) throw geminiBlocked(String(blockReason));
  const candidate = (data?.candidates || [])[0] || {};
  const parts: any[] = candidate?.content?.parts || [];
  const text = parts.filter(p => typeof p.text === "string" && !p.thought).map(p => p.text).join("").trim();
  const calls = parts.filter(p => p.functionCall);
  if (!text && !calls.length && BLOCKED.has(String(candidate.finishReason || ""))) throw geminiBlocked(String(candidate.finishReason));
  const message: any = { role: "assistant", content: text };
  if (calls.length) {
    message.tool_calls = calls.map((p, i) => ({ id: String(p.functionCall.id || `gemini-call-${i + 1}`), type: "function", function: { name: String(p.functionCall.name || ""), arguments: JSON.stringify(p.functionCall.args || {}) } }));
    message._geminiParts = parts;
  }
  return { choices: [{ message, finish_reason: candidate.finishReason || null }], usage };
};

// one call: the post of axios (given by the caller, so the tests simulate the provider) with a time limit like the other providers
export const geminiChat = async (post: (url: string, data: any, config: any) => Promise<{ data: any }>, apiKey: string, body: any, timeout = 60000): Promise<any> => {
  const { data } = await post(geminiEndpoint(body.model), toGeminiRequest(body), { headers: geminiHeaders(apiKey), timeout });
  return fromGeminiResponse(data);
};
