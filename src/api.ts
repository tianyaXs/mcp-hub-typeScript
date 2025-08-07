import express, { Request, Response, NextFunction } from 'express';
import { ClientOptions } from "@modelcontextprotocol/sdk/client/index.js";
import { HumanMessage } from '@langchain/core/messages';
import { McpServiceManager } from './client.js';
import { Implementation } from "@modelcontextprotocol/sdk/types.js";
import type { Runnable } from "@langchain/core/runnables"; 
import { HttpError } from "http-errors";
import path from 'path';
import { fileURLToPath } from 'url';
import {
    ListToolsRequest as SDKListToolsRequest,
} from "@modelcontextprotocol/sdk/types.js";
import { agent as globalAgent, llm, mcpManager } from './index.js';
import { initializeAgent } from './agent.js';

// --- 错误处理 ---
const handleApiError = (err: Error | HttpError, res: Response) => {
    const status = (err as HttpError).status || (err as any).statusCode || 500;
    const message = err.message || "Internal Server Error";

    res.status(status).json({
        success: false,
        error: message,
        // 可选：开发环境下返回堆栈信息
        ...(process.env.NODE_ENV !== "production" && { stack: err.stack }),
    });
};

export type ActualListToolsParams = SDKListToolsRequest['params'];
export function createApp(
    apiPrefix: string,
    mcpManager: McpServiceManager,
    agent: Runnable // 将 agent 实例传入
) {

    const __filename = fileURLToPath(import.meta.url);
    const __dirname = path.dirname(__filename);
    const app = express();
    app.use(express.json());

    // 添加 CORS 中间件
    app.use((req: Request, res: Response, next: NextFunction) => {
        res.header('Access-Control-Allow-Origin', '*');
        res.header('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
        res.header('Access-Control-Allow-Headers', 'Content-Type, Authorization');
        if (req.method === 'OPTIONS') {
            res.sendStatus(200);
            return;
        }
        next();
    });

    // --- 新增：托管前端静态文件 ---
    // 假设你的前端文件放在项目根目录下的 'public' 文件夹中
    const publicPath = path.join(__dirname, '../src/public');
    app.use(express.static(publicPath));

    app.get('/index', (req, res) => {
        res.sendFile(path.join(__dirname, '../src/public/index.html'));
      });

    app.post(`${apiPrefix}/register`, async (req: Request, res: Response) => {
        try {
            const { serviceName, baseUrlString, clientImplementation, clientOptions } = req.body as {
                serviceName?: string;
                baseUrlString?: string;
                clientImplementation?: Implementation;
                clientOptions?: ClientOptions;
            };

            if (!serviceName || !baseUrlString) {
                const err = new Error("请求体中缺少必需字段: serviceName 和 baseUrlString。") as HttpError;
                err.statusCode = 400;
                throw err;
            }
            try {
                new URL(baseUrlString);
            } catch (urlError) {
                const err = new Error("baseUrlString 格式无效。") as HttpError;
                err.statusCode = 400;
                err.cause = urlError;
                throw err;
            }

            await mcpManager.registerService(serviceName, baseUrlString, clientImplementation, clientOptions);

            // 注册后，重新获取所有工具并重建 agent
            const newAgent = await initializeAgent(llm, mcpManager);
            agent = newAgent;

            res.status(201).json({ message: `服务 '${serviceName}' 已成功注册并更新 Agent 工具。` });
        } catch (err) {
            handleApiError(err as Error, res);
        }
    });

    app.delete(`${apiPrefix}/delete/:serviceName`, async (req: Request, res: Response) => {
        try {
            const { serviceName } = req.params;
            if (!serviceName) {
                const err = new Error("URL 中缺少 serviceName 参数。") as HttpError;
                err.statusCode = 400;
                throw err;
            }
            await mcpManager.unregisterService(serviceName);
            res.status(200).json({ message: `服务 '${serviceName}' 已成功注销。` });
        } catch (err) {
            handleApiError(err as Error, res);
        }
    });

    app.get(`${apiPrefix}/list`, (req: Request, res: Response) => {
        try {
            const services = mcpManager.listRegisteredServices();
            res.status(200).json({ services });
        } catch (err) {
            handleApiError(err as Error, res); 
        }
    });

    app.get(`${apiPrefix}/list_tools/:serviceName`, async (req: Request, res: Response) => {
        try {
            const { serviceName } = req.params;
            if (!serviceName) {
                const err = new Error("URL 中缺少 serviceName 参数。") as HttpError;
                err.statusCode = 400;
                throw err;
            }
            const queryParams = req.query as ActualListToolsParams;

            const toolsResult = await mcpManager.listToolsForService(serviceName, queryParams);
            res.status(200).json(toolsResult);
        } catch (err) {
            handleApiError(err as Error, res);
        }
    });

    // 5. List Tools from All Registered Services
    app.get(`${apiPrefix}/all_tools`, async (req: Request, res: Response) => {
        try {
            const result = await mcpManager.getAllTools();
            res.status(200).json(result);
        } catch (err) {
            handleApiError(err as Error, res);
        }
    });

    app.post(`${apiPrefix}/chat`, async (req: Request, res: Response) => {

        try {
            const { query, thread_id } = req.body;
            
            // 更严格的请求验证
            if (!query || typeof query !== 'string') {
                const err = new Error("请求体中缺少有效的 query 字段或格式不正确。") as HttpError;
                err.statusCode = 400;
                throw err;
            }

            // 验证 thread_id 格式（如果提供）
            if (thread_id && typeof thread_id !== 'string') {
                const err = new Error("thread_id 必须是字符串类型。") as HttpError;
                err.statusCode = 400;
                throw err;
            }

            // 设置 SSE 所需的响应头
            res.setHeader('Content-Type', 'text/event-stream');
            res.setHeader('Cache-Control', 'no-cache');
            res.setHeader('Connection', 'keep-alive');
            res.setHeader('X-Accel-Buffering', 'no'); // 禁用 Nginx 缓冲
            res.flushHeaders(); // 立即发送响应头

            // 构建输入消息
            const input = {
                messages: [new HumanMessage(query.trim())]
            };

            const stream = agent.streamEvents(
                input,
                { 
                    runName: 'chat_stream',
                    configurable: thread_id ? { thread_id } : {},
                    version: 'v2'
                }
            );

            let lastRunId: string | undefined;
            let hasError = false;
            let accumulatedContent = '';

            try {
                for await (const chunk of stream) {
                    if (res.writableEnded || hasError) break;
                    lastRunId = chunk.run_id;

                    // 从 chunk 中提取内容
                    const chunkData = chunk as any;
                    let content = '';

                    // 检查是否是聊天模型流事件
                    if (chunkData.event === 'on_chat_model_stream') {
                        content = chunkData.data?.chunk?.content || '';
                    }

                    // 如果内容不为空，添加到累积内容中
                    if (content) {
                        accumulatedContent += content;
                        const responseData = {
                            type: 'text_chunk',
                            content: content, // 保留原始内容，包括换行符
                            timestamp: Date.now(),
                            runId: chunk.run_id
                        };

                        // 使用 try-catch 包装写入操作
                        try {
                            // 移除自定义 replacer，让 JSON.stringify 默认处理转义
                            const jsonString = JSON.stringify(responseData);
                            res.write(`data: ${jsonString}\n\n`);
                        } catch (writeError) {
                            console.error('[Chat] Write error:', writeError);
                            hasError = true;
                            break;
                        }
                    }
                }

                if (!res.writableEnded && !hasError) {
                    const finalData = {
                        type: 'completion',
                        content: accumulatedContent, // 保留原始内容
                        metadata: {
                            runId: lastRunId,
                            timestamp: Date.now()
                        }
                    };
                    const jsonString = JSON.stringify(finalData);
                    res.write(`data: ${jsonString}\n\n`);
                    res.write(`data: ${JSON.stringify({ type: 'stream_end' })}\n\n`);
                    res.end();
                }
            } catch (streamError) {
                console.error('[Chat] Stream error:', streamError);
                hasError = true;
                if (!res.writableEnded) {
                    const errorData = {
                        type: 'error',
                        content: (streamError as Error).message || '处理请求时发生错误',
                        timestamp: Date.now(),
                        details: {
                            status: (streamError as any).status,
                            code: (streamError as any).code,
                            type: (streamError as any).type
                        }
                    };
                    const jsonString = JSON.stringify(errorData);
                    res.write(`data: ${jsonString}\n\n`);
                    res.write(`data: ${JSON.stringify({ type: 'stream_end' })}\n\n`);
                    res.end();
                }
            }
        } catch (err) {
            console.error('[Chat] Error:', err);
            if (!res.writableEnded) {
                const errorData = {
                    type: 'error',
                    content: (err as Error).message || '处理请求时发生错误',
                    timestamp: Date.now(),
                    details: {
                        status: (err as any).status,
                        code: (err as any).code,
                        type: (err as any).type
                    }
                };
                const jsonString = JSON.stringify(errorData);
                res.write(`data: ${jsonString}\n\n`);
                res.write(`data: ${JSON.stringify({ type: 'stream_end' })}\n\n`);
                res.end();
            } else {
                handleApiError(err as Error, res);
            }
        }
    });

    return app;
}