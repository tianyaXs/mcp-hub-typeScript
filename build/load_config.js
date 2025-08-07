import { ChatAnthropic } from '@langchain/anthropic';
import { ChatOpenAI } from '@langchain/openai';
export function initChatModel(config) {
    let model;
    const { modelProvider, tools, ...llmConfig } = config;
    try {
        switch (modelProvider.toLowerCase()) {
            case 'openai':
                model = new ChatOpenAI(llmConfig);
                break;
            case 'anthropic':
                model = new ChatAnthropic(llmConfig);
                break;
            default:
                throw new Error(`Unsupported model_provider: ${modelProvider}`);
        }
        if (typeof model?.bindTools === 'function') {
            if (tools && tools.length > 0) {
                model = model.bindTools(tools);
            }
        }
        else {
            throw new Error(`Tool calling unsupported by model_provider: ${modelProvider}`);
        }
        return model;
    }
    catch (error) {
        throw new Error(`Failed to initialize chat model: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
}
