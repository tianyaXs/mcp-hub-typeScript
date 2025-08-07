document.addEventListener('DOMContentLoaded', () => {
    // --- 配置 ---
    const API_PREFIX = '/api';

    // --- DOM 元素获取 ---
    const mainContainer = document.getElementById('main-container');
    const leftSidebar = document.getElementById('left-sidebar');
    const rightSidebar = document.getElementById('right-sidebar');
    const mainContent = document.getElementById('main-content');
    const initialStateWrapper = document.getElementById('initial-state-wrapper');
    const dynamicAvatar = document.getElementById('dynamic-avatar');
    const chatMessages = document.getElementById('chat-messages');
    const chatInput = document.getElementById('chat-input');
    const chatForm = document.getElementById('chat-form');
    const serverListBody = document.getElementById('server-list-body');
    const serverCountSpan = document.getElementById('server-count');
    const allToolsTitle = document.getElementById('all-tools-title');
    const toolsGrid = document.getElementById('tools-grid');
    const modal = document.getElementById('add-server-modal');
    const addServerForm = document.getElementById('add-server-form');
    const openModalBtns = [document.getElementById('add-server-btn-sidebar'), document.getElementById('add-server-header-btn')];
    const confirmModal = document.getElementById('confirm-modal');
    const confirmModalText = document.getElementById('confirm-modal-text');
    const confirmOkBtn = document.getElementById('confirm-ok-btn');
    const refreshBtn = document.getElementById('refresh-btn');
    const themeSwitcher = document.getElementById('theme-switcher');
    const clearChatBtn = document.getElementById('clear-chat-btn');
    const dragHandle = document.getElementById('drag-handle');
    const serverListEmpty = document.getElementById('server-list-empty');
    const tableWrapper = document.querySelector('.table-wrapper');
    const notificationContainer = document.getElementById('notification-container');

    // --- 状态 ---
    let threadId = `thread_${Date.now()}`;
    let sidebarsPinned = localStorage.getItem('sidebarsPinned') === 'true';

    // --- 动画状态 ---
    let orbitsState = [];
    let animationFrameId;
    let isAvatarHovered = false;

    // --- 函数定义 ---
    const setSidebarsExpanded = (isExpanded) => {
        if (isExpanded) {
            mainContainer.classList.remove('sidebars-collapsed');
        } else {
            mainContainer.classList.add('sidebars-collapsed');
        }
    };

    const showNotification = (message, type = 'error') => {
        const notif = document.createElement('div');
        notif.className = `notification ${type}`;
        notif.textContent = message;
        notificationContainer.appendChild(notif);
        setTimeout(() => { notif.classList.add('show'); }, 10);
        setTimeout(() => {
            notif.classList.remove('show');
            notif.addEventListener('transitionend', () => notif.remove());
        }, 5000);
    };

    const appendMessage = (messageConfig) => {
        const { type = 'bot', sender = 'bot', text, isLoading } = messageConfig;
        const messageWrapper = document.createElement('div');
        messageWrapper.className = `chat-message ${sender}`;
        const bubble = document.createElement('div');
        bubble.className = 'message-bubble';
        if (type === 'error') {
            bubble.classList.add('error');
            bubble.textContent = text;
        } else if (isLoading) {
            bubble.classList.add('loading-bubble');
            bubble.textContent = text;
        } else {
            if (text) {
                renderMessageContent(bubble, text);
            }
        }
        messageWrapper.appendChild(bubble);
        chatMessages.appendChild(messageWrapper);
        chatMessages.scrollTop = chatMessages.scrollHeight;
        return messageWrapper;
    };

    const handleChatMessage = async (event) => {
        event.preventDefault();
        const query = chatInput.value.trim();
        if (!query) return;
        chatInput.value = '';
        chatInput.style.height = 'auto';

        if (initialStateWrapper) {
            initialStateWrapper.style.opacity = '0';
            initialStateWrapper.style.pointerEvents = 'none';
        }

        appendMessage({ sender: 'user', text: query });

        dynamicAvatar.classList.add('avatar-thinking');
        const thinkingMessage = appendMessage({ isLoading: true, text: '...' });

        let messageWrapper = null, bubble = null, thinkBlockElement = null, thinkPreElement = null;
        let accumulatedResponseContent = '', accumulatedThinkContent = '', inThinkBlock = false, lineBuffer = '';

        try {
            const response = await fetch(`${API_PREFIX}/chat`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query, thread_id: threadId }), });
            if (!response.ok) { throw new Error((await response.json()).error || 'Chat API error'); }
            thinkingMessage.remove();
            const reader = response.body.getReader();
            const decoder = new TextDecoder();
            while (true) {
                const { done, value } = await reader.read();
                if (done) break;
                lineBuffer += decoder.decode(value, { stream: true });
                const lines = lineBuffer.split('\n');
                lineBuffer = lines.pop();
                for (const line of lines) {
                    if (!line.startsWith('data: ')) continue;
                    try {
                        const data = JSON.parse(line.slice(6));
                        if (data.type === 'text_chunk' && data.content) {
                            if (!messageWrapper) { messageWrapper = appendMessage({ sender: 'bot', text: '' }); bubble = messageWrapper.querySelector('.message-bubble'); }
                            let currentSegment = data.content;
                            while (currentSegment.length > 0) {
                                const thinkStartIndex = currentSegment.indexOf('<think>'), thinkEndIndex = currentSegment.indexOf('</think>');
                                if (inThinkBlock) {
                                    if (thinkEndIndex !== -1) {
                                        accumulatedThinkContent += currentSegment.substring(0, thinkEndIndex);
                                        if (thinkPreElement) thinkPreElement.textContent = accumulatedThinkContent;
                                        inThinkBlock = false;
                                        currentSegment = currentSegment.substring(thinkEndIndex + '</think>'.length);
                                    } else {
                                        accumulatedThinkContent += currentSegment;
                                        if (thinkPreElement) thinkPreElement.textContent = accumulatedThinkContent;
                                        currentSegment = '';
                                    }
                                } else {
                                    if (thinkStartIndex !== -1) {
                                        accumulatedResponseContent += currentSegment.substring(0, thinkStartIndex);
                                        if (!thinkBlockElement) {
                                            thinkBlockElement = document.createElement('div');
                                            thinkBlockElement.className = 'think-block';
                                            thinkBlockElement.innerHTML = `<button class="toggle-think expanded">隐藏过程</button><div class="think-content"><pre></pre></div>`;
                                            messageWrapper.insertBefore(thinkBlockElement, bubble);
                                            thinkPreElement = thinkBlockElement.querySelector('pre');
                                        }
                                        inThinkBlock = true;
                                        currentSegment = currentSegment.substring(thinkStartIndex + '<think>'.length);
                                    } else {
                                        accumulatedResponseContent += currentSegment;
                                        currentSegment = '';
                                    }
                                }
                            }
                            chatMessages.scrollTop = chatMessages.scrollHeight;
                        } else if (data.type === 'error') { throw new Error(data.content); }
                    } catch (e) { console.error('Error parsing chunk:', e, 'Raw line:', line); }
                }
            }
        } catch (error) {
            console.error('Chat error:', error);
            if (thinkingMessage) thinkingMessage.remove();
            if (messageWrapper) messageWrapper.remove();
            appendMessage({ type: 'error', text: error.message });
        } finally {
            dynamicAvatar.classList.remove('avatar-thinking');
            if (bubble && accumulatedResponseContent) { renderMessageContent(bubble, accumulatedResponseContent); }
            setTimeout(() => {
                if (thinkBlockElement) {
                    const thinkContentDiv = thinkBlockElement.querySelector('.think-content');
                    const toggleButton = thinkBlockElement.querySelector('.toggle-think');
                    if (thinkContentDiv && toggleButton && !thinkContentDiv.classList.contains('hidden')) {
                        thinkContentDiv.classList.add('hidden');
                        toggleButton.innerHTML = '思考过程';
                        toggleButton.classList.remove('expanded');
                    }
                }
                chatMessages.scrollTop = chatMessages.scrollHeight;
            }, 100);
        }
    };
    
    const fetchAndRenderServers = async () => {
        serverListBody.innerHTML = `<tr><td colspan="4" align="center">Loading...</td></tr>`;
        serverListEmpty.style.display = 'none';
        tableWrapper.style.display = 'block';
        try {
            const listResponse = await fetch(`${API_PREFIX}/list`);
            if (!listResponse.ok) throw new Error(`Failed to list services (status: ${listResponse.status})`);
            const { services } = await listResponse.json();
            if (!services || services.length === 0) {
                serverCountSpan.textContent = '0';
                tableWrapper.style.display = 'none';
                serverListEmpty.style.display = 'block';
                serverListEmpty.querySelector('p').textContent = 'No servers registered';
                serverListEmpty.querySelector('span').textContent = "Click '+' to add a new server.";
                return;
            }
            tableWrapper.style.display = 'block';
            serverListEmpty.style.display = 'none';
            const toolPromises = services.map(s => fetch(`${API_PREFIX}/list_tools/${s.name}`).then(res => res.ok ? res.json() : { tools: [] }).catch(() => ({ tools: [] })));
            const toolResults = await Promise.all(toolPromises);
            serverListBody.innerHTML = '';
            services.forEach((service, index) => {
                const row = document.createElement('tr');
                row.classList.add('fade-in-up');
                row.style.animationDelay = `${index * 0.05}s`;
                const tools = toolResults[index].tools || [];
                const toolsHtml = tools.length > 0 ? tools.map(t => `<span class="tool-tag" title="${t.name}">${t.name.substring(0, 15)}${t.name.length > 15 ? '...' : ''}</span>`).join('') : 'No tools';
                row.innerHTML = `<td title="${service.name}">${service.name}</td><td title="${service.urlString}">${service.urlString}</td><td>${toolsHtml}</td><td><button class="action-btn delete-btn" data-service-name="${service.name}" title="Delete">🗑️</button></td>`;
                serverListBody.appendChild(row);
            });
            serverCountSpan.textContent = `${services.length}`;
            document.querySelectorAll('.delete-btn').forEach(b => { b.addEventListener('click', handleDeleteService); });
        } catch (error) {
            console.error('Error fetching services:', error);
            tableWrapper.style.display = 'none';
            serverListEmpty.querySelector('p').textContent = 'Error Loading Servers';
            serverListEmpty.querySelector('span').textContent = error.message;
            serverListEmpty.style.display = 'block';
        }
    };

    const fetchAndRenderAllTools = async () => {
        try {
            const response = await fetch(`${API_PREFIX}/all_tools`);
            const { tools } = await response.json();
            toolsGrid.innerHTML = '';
            if (tools && tools.length > 0) {
                allToolsTitle.style.display = 'block';
                allToolsTitle.textContent = `All Available Tools (${tools.length})`;
                tools.forEach(tool => {
                    const item = document.createElement('div');
                    item.className = 'checkbox-item';
                    item.innerHTML = `<input type="checkbox" id="tool-${tool.name}" name="${tool.name}"><label for="tool-${tool.name}" title="${tool.description}">${tool.name}</label>`;
                    toolsGrid.appendChild(item);
                });
            } else { 
                allToolsTitle.style.display = 'none';
            }
        } catch (error) {
            console.error('Error fetching all tools:', error);
            allToolsTitle.textContent = 'Failed to load tools';
        }
    };
    
    const showModal = (modalElement) => modalElement.classList.add('show');
    const hideModal = (modalElement) => modalElement.classList.remove('show');
    const applyTheme = (themeName) => { document.documentElement.setAttribute('data-theme', themeName); localStorage.setItem('aios_theme', themeName); };
    
    const showConfirm = (text) => {
        return new Promise((resolve) => {
            confirmModalText.textContent = text;
            showModal(confirmModal);
            const okListener = () => cleanup(true);
            const cancelListener = () => cleanup(false);
            const cleanup = (result) => {
                hideModal(confirmModal);
                confirmOkBtn.removeEventListener('click', okListener);
                confirmModal.querySelector('.cancel-btn').removeEventListener('click', cancelListener);
                confirmModal.querySelector('.close-modal-btn').removeEventListener('click', cancelListener);
                resolve(result);
            };
            confirmOkBtn.addEventListener('click', okListener, { once: true });
            confirmModal.querySelector('.cancel-btn').addEventListener('click', cancelListener, { once: true });
            confirmModal.querySelector('.close-modal-btn').addEventListener('click', cancelListener, { once: true });
        });
    };
    
    const handleAddService = async (event) => {
        event.preventDefault();
        const serviceName = event.target.serviceName.value;
        const baseUrlString = event.target.baseUrlString.value;
        try {
            const response = await fetch(`${API_PREFIX}/register`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ serviceName, baseUrlString }), });
            const result = await response.json();
            if (!response.ok) throw new Error(result.error || 'Registration failed');
            hideModal(addServerForm.closest('.modal-overlay'));
            addServerForm.reset();
            await fetchAndRenderServers();
            await fetchAndRenderAllTools();
            showNotification('Service registered successfully!', 'success');
        } catch (error) { 
            showNotification(`Error: ${error.message}`); 
        }
    };

    const handleDeleteService = async (event) => {
        const serviceName = event.currentTarget.dataset.serviceName;
        const confirmed = await showConfirm(`Are you sure you want to delete "${serviceName}"?`);
        if (!confirmed) return;
        try {
            const response = await fetch(`${API_PREFIX}/delete/${serviceName}`, { method: 'DELETE' });
            const result = await response.json();
            if (!response.ok) throw new Error(result.error || 'Deletion failed');
            await fetchAndRenderServers();
            await fetchAndRenderAllTools();
            showNotification('Service deleted successfully!', 'success');
        } catch (error) { 
            showNotification(`Error: ${error.message}`);
        }
    };

    const clearConversation = async () => {
        const confirmed = await showConfirm('Are you sure you want to clear the entire conversation?');
        if (!confirmed) return;
        const messagesToRemove = chatMessages.querySelectorAll('.chat-message');
        messagesToRemove.forEach(msg => msg.remove());
        if (initialStateWrapper) {
            initialStateWrapper.style.opacity = '1';
            initialStateWrapper.style.pointerEvents = 'auto';
        }
        threadId = `thread_${Date.now()}`;
    };

    const draggableSidebar = () => {
        let isResizing = false;
        let startX = 0;
        let startWidth = 0;
        const handleMouseMove = (e) => {
            if (!isResizing) return;
            const dx = e.clientX - startX;
            let newWidth = startWidth - dx;
            newWidth = Math.max(320, Math.min(newWidth, 800));
            const newWidthPx = `${newWidth}px`;
            rightSidebar.style.setProperty('--sidebar-width', newWidthPx);
        };
        const handleMouseUp = () => {
            if (!isResizing) return;
            isResizing = false;
            document.body.style.cursor = 'default';
            document.body.style.userSelect = 'auto';
            const finalWidth = getComputedStyle(rightSidebar).getPropertyValue('--sidebar-width');
            if (finalWidth) {
                localStorage.setItem('sidebarWidth', finalWidth.trim());
            }
            document.removeEventListener('mousemove', handleMouseMove);
            document.removeEventListener('mouseup', handleMouseUp);
        };
        dragHandle.addEventListener('mousedown', (e) => {
            if (mainContainer.classList.contains('sidebars-collapsed')) return;
            isResizing = true;
            startX = e.clientX;
            startWidth = rightSidebar.getBoundingClientRect().width;
            document.body.style.cursor = 'col-resize';
            document.body.style.userSelect = 'none';
            document.addEventListener('mousemove', handleMouseMove);
            document.addEventListener('mouseup', handleMouseUp);
        });
    };

    const setupAvatarAnimation = () => {
        if (!dynamicAvatar) return;
        const orbits = dynamicAvatar.querySelectorAll('.avatar-orbit');
        cancelAnimationFrame(animationFrameId);
        orbitsState = [];
        function updateAnimation() {
            if (!dynamicAvatar) { cancelAnimationFrame(animationFrameId); return; }
            orbitsState.forEach(state => {
                if (!state) return;
                const thinkingMultiplier = dynamicAvatar.classList.contains('avatar-thinking') ? 3 : 1;
                const hoverMultiplier = isAvatarHovered ? 2.5 : 1;
                state.angle += state.speed * thinkingMultiplier * hoverMultiplier;
                state.element.style.transform = `translate(-50%, -50%) rotate(${state.angle}deg)`;
            });
            animationFrameId = requestAnimationFrame(updateAnimation);
        }
        function randomizeSingleOrbit(state) {
            state.speed = Math.random() * 0.06 + 0.02;
            state.size = Math.random() * 20 + 80;
            state.element.style.width = `${state.size}%`;
            state.element.style.height = `${state.size}%`;
            const nextChangeDelay = Math.random() * 7000 + 8000;
            setTimeout(() => randomizeSingleOrbit(state), nextChangeDelay);
        }
        orbits.forEach((orbit, index) => {
            const state = { element: orbit, angle: Math.random() * 360, speed: Math.random() * 0.06 + 0.02, size: Math.random() * 20 + 80, };
            orbitsState[index] = state;
            orbit.style.width = `${state.size}%`;
            orbit.style.height = `${state.size}%`;
            const initialDelay = Math.random() * 8000;
            setTimeout(() => randomizeSingleOrbit(state), initialDelay);
        });
        cancelAnimationFrame(animationFrameId);
        updateAnimation();
    };

    const handleInputGrow = () => {
        chatInput.style.height = 'auto';
        chatInput.style.height = `${chatInput.scrollHeight}px`;
    };

    const handleInputKeyDown = (event) => {
        if (event.key === 'Enter' && !event.shiftKey) {
            event.preventDefault();
            chatForm.requestSubmit();
        }
    };

    const renderMessageContent = (targetBubble, content) => {
        // 步骤 1: 初始化 markdown-it (不变)
        const md = window.markdownit({
            breaks: true,
            html: false,
            linkify: true
        });
    
        // 步骤 2: 自定义标题渲染规则 (不变)
        const defaultHeadingOpen = md.renderer.rules.heading_open || function(tokens, idx, options, env, self) {
            return self.renderToken(tokens, idx, options);
        };
        md.renderer.rules.heading_open = function(tokens, idx, options, env, self) {
            const token = tokens[idx];
            token.attrPush(['class', `heading-${token.markup.length}`]);
            return defaultHeadingOpen(tokens, idx, options, env, self);
        };
    
        // 步骤 3: 渲染 Markdown 为 HTML (不变)
        const rawHtml = md.render(content.trim());
    
        // ✨ 步骤 4: 配置 DOMPurify 并净化 HTML (这是关键的修改) ✨
        const cleanHtml = DOMPurify.sanitize(rawHtml, {
            // 白名单：允许这些由 Markdown 生成的常用标签
            ALLOWED_TAGS: [
                'p', 'b', 'i', 'em', 'strong', 'a', 'ul', 'ol', 'li',
                'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'pre', 'code', 'hr', 'br'
            ],
            // 白名单：允许这些标签上的属性 (比如 a 标签的 href, 以及我们为标题添加的 class)
            ALLOWED_ATTR: ['href', 'title', 'target', 'class']
        });
    
        // 步骤 5: 更新 DOM (不变)
        targetBubble.innerHTML = cleanHtml;
    };

    const setupSidebarInteractions = () => {
        [leftSidebar, rightSidebar].forEach(sidebar => {
            sidebar.addEventListener('mouseenter', () => {
                if (!sidebarsPinned && mainContainer.classList.contains('sidebars-collapsed')) {
                    setSidebarsExpanded(true);
                }
            });
            sidebar.addEventListener('click', (e) => {
                if (mainContainer.classList.contains('sidebars-collapsed')) {
                    setSidebarsExpanded(true);
                }
                if (!sidebarsPinned && !e.target.closest('.resizer')) {
                    sidebarsPinned = true;
                    localStorage.setItem('sidebarsPinned', 'true');
                }
            });
        });
        mainContainer.addEventListener('mouseleave', () => {
            if (!sidebarsPinned) {
                setSidebarsExpanded(false);
            }
        });
        mainContent.addEventListener('click', () => {
            if (sidebarsPinned) {
                sidebarsPinned = false;
                localStorage.removeItem('sidebarsPinned');
                setSidebarsExpanded(false);
            }
        });
    };
    
    const setupSidebarToggle = () => {
        mainContent.addEventListener('click', (event) => {
            if (event.target.closest('.chat-input-area') || event.target.closest('.chat-message') || event.target.closest('.resizer')) {
                return;
            }
            mainContainer.classList.toggle('sidebars-collapsed');
        });
    };

    // --- 事件绑定 ---
    openModalBtns.forEach(btn => btn.addEventListener('click', () => showModal(modal)));
    document.querySelectorAll('.modal-overlay .cancel-btn, .modal-overlay .close-modal-btn').forEach(btn => btn.addEventListener('click', () => hideModal(btn.closest('.modal-overlay'))));
    addServerForm.addEventListener('submit', handleAddService);
    chatForm.addEventListener('submit', handleChatMessage);
    refreshBtn.addEventListener('click', () => { fetchAndRenderServers(); fetchAndRenderAllTools(); });
    clearChatBtn.addEventListener('click', clearConversation);
    themeSwitcher.addEventListener('click', (event) => { if (event.target.classList.contains('theme-dot')) { applyTheme(event.target.dataset.theme); } });
    
    chatMessages.addEventListener('click', (event) => {
        const toggleButton = event.target.closest('.toggle-think');
        if (toggleButton) {
            const thinkContent = toggleButton.nextElementSibling;
            const isHidden = thinkContent.classList.toggle('hidden');
            toggleButton.classList.toggle('expanded');
            toggleButton.innerHTML = isHidden ? '思考过程' : '隐藏过程';
        }
    });
    
    dynamicAvatar.addEventListener('mouseenter', () => { isAvatarHovered = true; });
    dynamicAvatar.addEventListener('mouseleave', () => { isAvatarHovered = false; });
    
    chatInput.addEventListener('input', handleInputGrow);
    chatInput.addEventListener('keydown', handleInputKeyDown);

    // --- 初始加载 ---
    applyTheme(localStorage.getItem('aios_theme') || 'dark');
    rightSidebar.style.setProperty('--sidebar-width', localStorage.getItem('sidebarWidth') || '500px');
    
    mainContainer.classList.add('sidebars-collapsed'); // 默认收起
    
    fetchAndRenderServers();
    fetchAndRenderAllTools();
    draggableSidebar();
    setupAvatarAnimation();
    setupSidebarToggle();
});