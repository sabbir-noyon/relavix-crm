import { providerKinds, type ProviderKind } from './copilot-provider.js';

export interface CopilotConfiguration {
  kind: ProviderKind;
  openai?: { apiKey: string; model: string; dailyRequests: number };
}

export function readCopilotConfiguration(
  env: NodeJS.ProcessEnv,
): CopilotConfiguration {
  const configured = env.AI_PROVIDER ?? 'rules';
  const kind = providerKinds.find((entry) => entry === configured);
  if (!kind)
    throw new Error('AI_PROVIDER must be disabled, rules, mock, or openai.');
  if (kind !== 'openai' || env.OPENAI_EXTERNAL_ENABLED !== 'true')
    return { kind };

  const apiKey = env.OPENAI_API_KEY?.trim();
  const model = env.OPENAI_MODEL?.trim();
  const limit = env.OPENAI_DAILY_REQUEST_LIMIT ?? '';
  if (
    !apiKey ||
    apiKey.length > 512 ||
    /[^!-~]/.test(apiKey) ||
    !model ||
    !/^[a-z\d][a-z\d_.:-]{0,99}$/i.test(model) ||
    !/^(?:[1-9]|[1-4]\d|50)$/.test(limit)
  ) {
    return { kind };
  }
  return { kind, openai: { apiKey, model, dailyRequests: Number(limit) } };
}
