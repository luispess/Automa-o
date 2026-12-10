import type { Provider } from "@automator/contracts";
import type { SecretBox } from "@automator/shared";
import type { BudgetGuard } from "../budget/budget-guard.js";

export interface LlmMessage {
  role: "system" | "user" | "assistant" | "tool";
  content: string;
}

export interface LlmCompletionRequest {
  model: string;
  messages: LlmMessage[];
  signal?: AbortSignal;
}

export interface LlmCompletionResponse {
  content: string;
  toolCall?: {
    name: string;
    args: Record<string, unknown>;
  };
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
}

export interface ProviderAdapter {
  readonly provider: Provider;
  complete(apiKey: string, req: LlmCompletionRequest): Promise<LlmCompletionResponse>;
}

export class ProviderFactory {
  private readonly adapters: Record<Provider, ProviderAdapter>;

  constructor(
    private readonly secretBox: SecretBox,
    private readonly budgetGuard: BudgetGuard,
    adapters: Record<Provider, ProviderAdapter>,
    private readonly logger: { info: (msg: string, meta?: Record<string, unknown>) => void } = {
      info: () => {},
    }
  ) {
    this.adapters = adapters;
  }

  async invokeModel(params: {
    userId: string;
    agentId: string;
    provider: Provider;
    model: string;
    encryptedApiKey: string;
    messages: LlmMessage[];
    signal?: AbortSignal;
  }): Promise<LlmCompletionResponse> {
    const adapter = this.adapters[params.provider];
    if (!adapter) {
      throw new Error(`UNSUPPORTED_PROVIDER:${params.provider}`);
    }

    // Decifra credencial apenas na memória volátil do escopo da chamada; nunca entra em logs
    const plainApiKey = this.secretBox.decrypt(params.encryptedApiKey);

    this.logger.info("Invoking LLM provider", {
      userId: params.userId,
      agentId: params.agentId,
      provider: params.provider,
      model: params.model,
      credentialStatus: "[REDACTED]",
    });

    const response = await adapter.complete(plainApiKey, {
      model: params.model,
      messages: params.messages,
      signal: params.signal,
    });

    await this.budgetGuard.assertAndRecordUsage({
      userId: params.userId,
      agentId: params.agentId,
      inputTokens: response.inputTokens,
      outputTokens: response.outputTokens,
      costUsd: response.costUsd,
    });

    return response;
  }
}
