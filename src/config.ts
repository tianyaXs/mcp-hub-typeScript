export interface LLMConfig {
    modelProvider: string;
    modelName: string;
    apiKey: string;
    temperature?: number;
    maxTokens?: number;
    baseUrl?: string;
}

export interface ServerConfig {
    port: number;
    api_prefix: string;
}

export interface Config {
    server: ServerConfig;
    llm: LLMConfig;
}

export function loadConfig(): Config {
    try {
        // --- 解析 Server 配置 ---
        const port = parseInt(process.env.SERVER_PORT || '3000', 10);
        if (isNaN(port)) {
            throw new Error('环境变量 SERVER_PORT 必须是一个有效的数字。');
        }

        const api_prefix = process.env.SERVER_API_PREFIX;
        if (!api_prefix) {
            throw new Error('缺少必需的环境变量: SERVER_API_PREFIX。');
        }

        const server: ServerConfig = { port, api_prefix };

        const modelProvider = process.env.LLM_MODEL_PROVIDER;
        if (!modelProvider) {
            throw new Error('缺少必需的环境变量: LLM_MODEL_PROVIDER。');
        }

        const temperatureStr = process.env.LLM_TEMPERATURE;
        const maxTokensStr = process.env.LLM_MAX_TOKENS;

        const apiKey = process.env.LLM_API_KEY;
        if (!apiKey) {
            throw new Error('缺少必需的环境变量: LLM_API_KEY。');
        }

        const llm: LLMConfig = {
            modelProvider,
            modelName: process.env.LLM_MODEL!,
            apiKey,
            baseUrl: process.env.LLM_BASE_URL,
            temperature: temperatureStr ? parseFloat(temperatureStr) : undefined,
            maxTokens: maxTokensStr ? parseInt(maxTokensStr, 10) : undefined,
        };
        const config: Config = {
            server,
            llm
        };
        validateConfig(config);
        return config;
    } catch (error) {
        if (error instanceof Error) {
            throw new Error(`从环境变量加载配置失败: ${error.message}`);
        }
        throw error;
    }
}

function validateConfig(config: any): asserts config is Config {
    if (typeof config !== 'object' || config === null) {
        throw new Error('配置必须是一个对象');
    }
    if (!config.server || typeof config.server.port !== 'number' || typeof config.server.api_prefix !== 'string') {
        throw new Error('内部错误：无效的 "server" 配置对象');
    }
    if (!config.llm || typeof config.llm.modelProvider !== 'string') {
        throw new Error('内部错误：无效的 "llm" 配置对象');
    }
}