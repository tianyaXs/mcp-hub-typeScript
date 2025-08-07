import { createReactAgent } from '@langchain/langgraph/prebuilt';
import { MemorySaver } from '@langchain/langgraph';
import { BaseChatModel } from '@langchain/core/language_models/chat_models';
import { McpServiceManager } from './client.js';
import { DynamicStructuredTool } from '@langchain/core/tools';

/**
 * 初始化 React Agent
 * @param llm - 已初始化的语言模型实例
 * @param mcpManager - MCP 服务管理器，它会提供所有可执行的工具
 * @returns 返回一个配置好的 React Agent 实例
 */
export async function initializeAgent(
    llm: BaseChatModel,
    mcpManager: McpServiceManager
): Promise<ReturnType<typeof createReactAgent>> {
    console.log('正在从 McpServiceManager 动态获取所有可执行工具...');

    const dynamicTools: DynamicStructuredTool[] = await mcpManager.getAllTools();

    if (dynamicTools.length === 0) {
        console.warn('警告: 未从 mcpManager 获取到任何工具，Agent 将不具备工具调用能力。');
    } else {
        console.log(`成功获取 ${dynamicTools.length} 个可执行工具:`, dynamicTools.map(t => t.name));
    }

    // 创建 Agent，并传入 LLM 和获取到的工具
    const agent = createReactAgent({
        llm,
        tools: dynamicTools,
        checkpointSaver: new MemorySaver(),
    });

    return agent;
}