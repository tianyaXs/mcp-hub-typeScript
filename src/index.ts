import dotenv from 'dotenv';
import { loadConfig } from './config.js';
import { initChatModel } from './init-chat-model.js';
import { initializeAgent } from './agent.js';
import { createApp } from './api.js';
import { McpServiceManager } from './client.js';
import { Implementation } from "@modelcontextprotocol/sdk/types.js";
import type { Runnable } from "@langchain/core/runnables";

process.env.LANGCHAIN_TRACING_V2 = "false";
process.env.LANGCHAIN_ENDPOINT = "";

dotenv.config();

export let agent: Runnable;
export let llm: any;
export let mcpManager: McpServiceManager;

async function main() {
    // 1. 加载配置
    console.log('正在加载配置...');
    const config = loadConfig();
    const { server: serverConfig, llm: llmConfig } = config;

    // 2. 初始化核心服务
    console.log('正在初始化 McpServiceManager...');
    const defaultManagerImplementation: Implementation = {
        name: "McpAggregatorService",
        version: "1.0.0"
    };
    mcpManager = new McpServiceManager(defaultManagerImplementation);

    console.log(`正在初始化 LLM (${llmConfig.modelProvider})...`);
    llm = initChatModel(llmConfig);

    console.log('正在初始化 React Agent...');
    agent = await initializeAgent(llm, mcpManager);

    console.log('正在创建 Express 应用...');
    const app = createApp(serverConfig.api_prefix, mcpManager, agent);

    app.listen(serverConfig.port, () => {
        console.log(`✅ 服务启动成功，正在监听端口 ${serverConfig.port}`);
        console.log(`API 端点位于 ${serverConfig.api_prefix} 前缀下`);
        console.log(`\n--- 可用端点 ---`);
        console.log(`  管理服务:`);
        console.log(`    POST   ${serverConfig.api_prefix}/register`);
        console.log(`    DELETE ${serverConfig.api_prefix}/delete/{serviceName}`);
        console.log(`  查询工具:`);
        console.log(`    GET    ${serverConfig.api_prefix}/list`);
        console.log(`    GET    ${serverConfig.api_prefix}/all_tools`);
        console.log(`  Agent 交互:`);
        console.log(`    POST   ${serverConfig.api_prefix}/chat`);
        console.log(`----------------`);
    });
}

// --- 程序启动 ---
main().catch(error => {
    console.error('❌ 应用启动失败:', error);
    process.exit(1);
});