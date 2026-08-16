export interface LlmMessage {
  role: "system" | "user";
  content: string;
}

export interface LlmClientOptions {
  baseUrl: string;
  apiKey: string;
  model: string;
  fetchImpl?: typeof fetch;
}

interface ChatCompletionResponse {
  choices?: Array<{
    message?: {
      content?: unknown;
    };
  }>;
}

export class LlmClient {
  private readonly fetchImpl: typeof fetch;

  constructor(private readonly options: LlmClientOptions) {
    this.fetchImpl = options.fetchImpl ?? fetch;
    if (!options.baseUrl.trim()) throw new Error("LLM base URL is required");
    if (!options.apiKey.trim()) throw new Error("LLM API key is required");
    if (!options.model.trim()) throw new Error("LLM model is required");
  }

  async complete(messages: LlmMessage[], signal?: AbortSignal): Promise<string> {
    if (messages.length === 0) throw new Error("At least one LLM message is required");

    const response = await this.fetchImpl(
      `${this.options.baseUrl.replace(/\/$/, "")}/chat/completions`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${this.options.apiKey}`,
        },
        body: JSON.stringify({
          model: this.options.model,
          messages,
          temperature: 0.65,
        }),
        signal,
      },
    );

    if (!response.ok) {
      const body = await response.text().catch(() => "");
      throw new Error(`LLM request failed with ${response.status}: ${body.slice(0, 300)}`);
    }

    const payload = (await response.json()) as ChatCompletionResponse;
    const content = payload.choices?.[0]?.message?.content;

    if (typeof content !== "string" || content.trim().length === 0) {
      throw new Error("LLM response did not contain usable text content");
    }

    return content.trim();
  }
}

export function createConfiguredLlmClient(fetchImpl?: typeof fetch): LlmClient {
  const baseUrl = process.env.ATLAS_LLM_BASE_URL;
  const apiKey = process.env.ATLAS_LLM_API_KEY;
  const model = process.env.ATLAS_LLM_MODEL;

  if (!baseUrl || !apiKey || !model) {
    throw new Error("ATLAS_LLM_BASE_URL, ATLAS_LLM_API_KEY, and ATLAS_LLM_MODEL are required");
  }

  return new LlmClient({ baseUrl, apiKey, model, fetchImpl });
}
