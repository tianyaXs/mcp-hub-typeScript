// File: McpServiceManager.ts
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { SSEClientTransport } from "@modelcontextprotocol/sdk/client/sse.js";
import { DynamicStructuredTool } from "@langchain/core/tools";
export class McpServiceManager {
    // --- MODIFICATION 2: 更新 services Map 的类型 ---
    services;
    defaultClientImplementation;
    constructor(defaultClientImplementation) {
        this.services = new Map();
        this.defaultClientImplementation = defaultClientImplementation;
    }
    async registerService(serviceName, baseUrlString, clientImplementation, clientOptions) {
        if (this.services.has(serviceName)) {
            throw new Error(`服务 "${serviceName}" 已经注册。`);
        }
        const actualClientImpl = clientImplementation || this.defaultClientImplementation;
        const actualClientOptions = clientOptions || {};
        let connectedClient;
        const serviceBaseUrl = new URL(baseUrlString);
        try {
            const clientAttempt = new Client(actualClientImpl, actualClientOptions);
            const transport = new StreamableHTTPClientTransport(serviceBaseUrl);
            await clientAttempt.connect(transport);
            console.log(`服务 "${serviceName}": 已使用 Streamable HTTP transport 连接。`);
            connectedClient = clientAttempt;
        }
        catch (error) {
            const errorMessage = error instanceof Error ? error.message : String(error);
            console.warn(`服务 "${serviceName}": Streamable HTTP 连接失败。错误: ${errorMessage}。正在尝试回退到 SSE transport。`);
            try {
                const clientFallback = new Client(actualClientImpl, actualClientOptions);
                const sseTransport = new SSEClientTransport(serviceBaseUrl);
                await clientFallback.connect(sseTransport);
                console.log(`服务 "${serviceName}": 已使用 SSE transport 连接。`);
                connectedClient = clientFallback;
            }
            catch (sseError) {
                const sseErrorMessage = sseError instanceof Error ? sseError.message : String(sseError);
                const mainError = new Error(`服务 "${serviceName}" 连接失败 (尝试了 Streamable HTTP 和 SSE)。SSE 错误: ${sseErrorMessage}`);
                mainError.cause = sseError;
                console.error(mainError.message);
                throw mainError;
            }
        }
        // --- MODIFICATION 3: 存储 client 和 urlString ---
        this.services.set(serviceName, {
            client: connectedClient,
            urlString: baseUrlString
        });
        console.log(`服务 "${serviceName}" 已成功注册。`);
    }
    async unregisterService(serviceName) {
        // --- MODIFICATION 4: 从新的对象结构中获取 client ---
        const managedService = this.services.get(serviceName);
        if (!managedService) {
            throw new Error(`服务 "${serviceName}" 未找到。`);
        }
        try {
            if (typeof managedService.client.dispose === 'function') {
                await managedService.client.dispose();
            }
            else {
                console.warn(`服务 "${serviceName}": Client 实例上未找到 dispose 方法。可能需要其他关闭方式。`);
            }
            console.log(`服务 "${serviceName}" 已断开连接。`);
        }
        catch (error) {
            const errorMessage = error instanceof Error ? error.message : String(error);
            console.warn(`断开服务 "${serviceName}" 连接时出错: ${errorMessage}。继续注销操作。`);
        }
        this.services.delete(serviceName);
        console.log(`服务 "${serviceName}" 已成功注销。`);
    }
    // --- MODIFICATION 5: 更新 listRegisteredServices 以返回名称和地址 ---
    listRegisteredServices() {
        const details = [];
        for (const [name, managedService] of this.services.entries()) {
            details.push({
                name: name,
                urlString: managedService.urlString,
            });
        }
        return details;
    }
    async listToolsForService(serviceName, params) {
        // --- MODIFICATION 6: 从新的对象结构中获取 client ---
        const managedService = this.services.get(serviceName);
        if (!managedService) {
            throw new Error(`服务 "${serviceName}" 未找到。`);
        }
        try {
            const toolsResult = await managedService.client.listTools(params);
            return toolsResult;
        }
        catch (error) {
            const errorMessage = error instanceof Error ? error.message : String(error);
            console.error(`为服务 "${serviceName}" 列出工具时出错: ${errorMessage}`);
            throw error;
        }
    }
    async getAllTools() {
        const allTools = [];
        for (const [serviceName, managedService] of this.services.entries()) {
            try {
                // --- MODIFICATION 7: 从新的对象结构中获取 client ---
                const clientInstance = managedService.client;
                const serviceToolsResult = await clientInstance.listTools();
                for (const toolDef of serviceToolsResult.tools) {
                    console.log(`[Tool] 注册工具: ${toolDef.name}, schema:`, toolDef.inputSchema);
                    const executableTool = new DynamicStructuredTool({
                        name: toolDef.name,
                        description: toolDef.description ?? toolDef.name,
                        schema: toolDef.inputSchema,
                        func: async (input) => {
                            console.log(`[Tool] ${toolDef.name} 被调用，收到参数:`, input);
                            const result = await clientInstance.callTool({
                                name: toolDef.name,
                                arguments: input,
                            });
                            console.log(`[Tool] ${toolDef.name} 返回结果:`, result);
                            return typeof result === "string" ? result : JSON.stringify(result);
                        },
                    });
                    allTools.push(executableTool);
                }
            }
            catch (error) {
                // Fixed empty catch block
                console.error(`为服务 "${serviceName}" 获取和注册工具时出错:`, error);
            }
        }
        return allTools;
    }
}
