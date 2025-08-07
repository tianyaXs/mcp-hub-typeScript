import { ChatOpenAI } from "@langchain/openai";
import { ChatAnthropic } from "@langchain/anthropic";
export function initChatModel(config) {
    let model;
    const { modelProvider, modelName, apiKey, temperature, maxTokens, tools, baseUrl } = config;
    try {
        switch (modelProvider.toLowerCase()) {
            case 'openai':
                if (!modelName || !apiKey) {
                    throw new Error("For 'openai' provider, 'modelName' and 'apiKey' are required.");
                }
                model = new ChatOpenAI({
                    modelName,
                    temperature,
                    maxTokens,
                    streaming: true,
                    configuration: {
                        apiKey: apiKey,
                        baseURL: baseUrl,
                    },
                });
                break;
            case 'anthropic':
                if (!modelName || !apiKey) {
                    throw new Error("For 'anthropic' provider, 'modelName' and 'apiKey' are required.");
                }
                model = new ChatAnthropic({
                    modelName,
                    anthropicApiKey: apiKey,
                    temperature,
                    maxTokens,
                    streaming: true,
                });
                break;
            default:
                throw new Error(`Unsupported model_provider: ${modelProvider}`);
        }
        if (typeof model.bindTools === "function" && tools && tools.length > 0) {
            model = model.bindTools(tools);
        }
        else if (tools && tools.length > 0) {
            throw new Error(`Tool calling unsupported by model_provider: ${modelProvider}`);
        }
        return model;
    }
    catch (error) {
        throw new Error(`Failed to initialize chat model: ${error instanceof Error ? error.message : "Unknown error"}`);
    }
}
