// ==UserScript==
// @name         升学e网通快速刷课脚本
// @namespace    https://github.com/ewt360-helper
// @version      1.0.1
// @description  快速完成升学e网通网课，支持50倍速播放和检测规避
// @author       EWT360 Helper
// @match        https://www.ewt360.com/*
// @match        https://ewt360.com/*
// @match        https://web.ewt360.com/*
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_addStyle
// @grant        GM_log
// @grant        GM_registerMenuCommand
// @grant        unsafeWindow
// @run-at       document-start
// @license      MIT
// ==/UserScript==

(function () {
    'use strict';

    // ========================================
    // 早期注入：在网站脚本加载前就伪装环境
    // 必须使用 unsafeWindow 才能影响真实页面
    // ========================================

    // 获取真实的window对象
    const realWindow = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;
    const realNavigator = realWindow.navigator || navigator;
    const realDocument = realWindow.document || document;

    // 1. 移除webdriver标记
    try {
        Object.defineProperty(realNavigator, 'webdriver', {
            get: () => false,
            configurable: true
        });
    } catch (e) {}

    // 2. 伪造plugins
    try {
        if (realNavigator.plugins.length < 3) {
            const fakePlugins = [
                { name: 'Chrome PDF Plugin', filename: 'internal-pdf-viewer', description: 'Portable Document Format', length: 1 },
                { name: 'Chrome PDF Viewer', filename: 'mhjfbmdgcfjbbpaeojofohoefgiehjai', description: '', length: 1 },
                { name: 'Native Client', filename: 'internal-nacl-plugin', description: '', length: 1 }
            ];
            fakePlugins.length = 3;
            Object.defineProperty(realNavigator, 'plugins', {
                get: () => fakePlugins,
                configurable: true
            });
        }
    } catch (e) {}

    // 3. 伪造languages
    try {
        if (!realNavigator.languages || realNavigator.languages.length === 0) {
            Object.defineProperty(realNavigator, 'languages', {
                get: () => ['zh-CN', 'zh', 'en-US', 'en'],
                configurable: true
            });
        }
    } catch (e) {}

    // 4. 注入假的QuickTracking SDK - 必须在网站脚本之前
    const createMockQT = () => {
        const listeners = {};
        const mockQT = {
            _version: '1.0.0',
            _initialized: true,
            _ready: true,
            _config: {},
            _queue: [],

            send: function (event, data) { return true; },
            set: function (key, value) { this._config[key] = value; return this; },
            get: function (key) { return this._config[key] || null; },
            on: function (event, callback) {
                if (!listeners[event]) listeners[event] = [];
                listeners[event].push(callback);
                return this;
            },
            off: function (event, callback) {
                if (listeners[event]) {
                    listeners[event] = listeners[event].filter(cb => cb !== callback);
                }
                return this;
            },
            emit: function (event, data) {
                if (listeners[event]) {
                    listeners[event].forEach(cb => {
                        try { cb(data); } catch (e) {}
                    });
                }
                return this;
            },
            ready: function (callback) {
                if (typeof callback === 'function') {
                    try { setTimeout(() => callback(this), 0); } catch (e) {}
                }
                return this;
            },
            init: function (config) {
                if (config) this._config = { ...this._config, ...config };
                this._initialized = true;
                this._ready = true;
                this.emit('ready', this);
                return this;
            },
            destroy: function () {
                this._initialized = false;
                this._ready = false;
                return this;
            },
            // 阿里云SDK常用的方法
            _sendPV: function () { return true; },
            _sendEvent: function () { return true; },
            _sendClick: function () { return true; },
            _sendExpose: function () { return true; },
            _sendGoldlog: function () { return true; },
            _reportError: function () { return true; }
        };

        // 使方法不可枚举，更像真实的SDK
        const result = {};
        Object.keys(mockQT).forEach(key => {
            if (typeof mockQT[key] === 'function') {
                result[key] = mockQT[key];
            } else {
                Object.defineProperty(result, key, {
                    value: mockQT[key],
                    writable: true,
                    configurable: true,
                    enumerable: false
                });
            }
        });
        return result;
    };

    // 注入到真实的window - 使用Object.defineProperty防止被覆盖
    try {
        if (!realWindow.QT) {
            const qt = createMockQT();
            Object.defineProperty(realWindow, 'QT', {
                get: () => qt,
                set: () => {}, // 忽略网站的赋值
                configurable: false
            });
        }
    } catch (e) {
        try { realWindow.QT = createMockQT(); } catch (e2) {}
    }

    try {
        if (!realWindow.quickaplus) {
            const qt = createMockQT();
            // quickaplus既可以是对象也可以是函数
            const quickaplusFn = function (...args) {
                if (args.length === 0) return qt;
                if (typeof args[0] === 'string') return qt.send(args[0], args[1]);
                if (typeof args[0] === 'object') return qt.init(args[0]);
                return qt;
            };
            // 复制方法到函数对象上
            Object.keys(qt).forEach(key => {
                quickaplusFn[key] = qt[key];
            });
            Object.defineProperty(realWindow, 'quickaplus', {
                get: () => quickaplusFn,
                set: () => {},
                configurable: false
            });
        }
    } catch (e) {
        try { realWindow.quickaplus = createMockQT(); } catch (e2) {}
    }

    // 5. 拦截追踪请求 - 在网站脚本加载前就设置
    try {
        const trackingDomains = [
            'quickaplus', 'quicktracking', 'sls-ewt', 'alicdn.com',
            'log.aliyuncs.com', 'beacon', 'collect', 'analytics'
        ];

        const isTrackingURL = (url) => {
            if (typeof url !== 'string') return false;
            const lower = url.toLowerCase();
            return trackingDomains.some(d => lower.includes(d));
        };

        // 创建模拟响应
        const mockResponse = (url) => {
            if (url.includes('.gif') || url.includes('beacon')) {
                // 1x1透明GIF
                const gif = new Uint8Array([0x47,0x49,0x46,0x38,0x39,0x61,0x01,0x00,0x01,0x00,0x80,0x00,0x00,0xff,0xff,0xff,0x00,0x00,0x00,0x21,0xf9,0x04,0x01,0x00,0x00,0x00,0x00,0x2c,0x00,0x00,0x00,0x00,0x01,0x00,0x01,0x00,0x00,0x02,0x02,0x44,0x01,0x00,0x3b]);
                return new Response(gif, { status: 200, headers: { 'Content-Type': 'image/gif' } });
            }
            return new Response('{"success":true}', { status: 200, headers: { 'Content-Type': 'application/json' } });
        };

        // 拦截fetch - 使用真实的window.fetch
        const origFetch = realWindow.fetch;
        realWindow.fetch = function (url, opts) {
            if (isTrackingURL(url)) return Promise.resolve(mockResponse(url));
            return origFetch.apply(this, arguments);
        };

        // 拦截XHR
        const origOpen = XMLHttpRequest.prototype.open;
        const origSend = XMLHttpRequest.prototype.send;
        XMLHttpRequest.prototype.open = function (method, url, ...args) {
            this._trackUrl = url;
            this._isTrack = isTrackingURL(url);
            return origOpen.apply(this, [method, url, ...args]);
        };
        XMLHttpRequest.prototype.send = function (...args) {
            if (this._isTrack) {
                const resp = mockResponse(this._trackUrl);
                resp.text().then(t => {
                    Object.defineProperty(this, 'status', { value: 200 });
                    Object.defineProperty(this, 'readyState', { value: 4 });
                    Object.defineProperty(this, 'responseText', { value: t });
                    Object.defineProperty(this, 'response', { value: t });
                    this.onload && this.onload();
                });
                return;
            }
            return origSend.apply(this, args);
        };

        // 拦截sendBeacon
        const origBeacon = realNavigator.sendBeacon;
        realNavigator.sendBeacon = function (url, data) {
            if (isTrackingURL(url)) return true;
            return origBeacon.apply(this, arguments);
        };
    } catch (e) {}

    console.log('[EWT360] 环境伪装完成 (document-start)');

    // ========================================
    // 常量定义
    // ========================================

    const SCRIPT_NAME = '升学e网通快速刷课脚本';
    const SCRIPT_VERSION = '1.0.1';
    const STORAGE_PREFIX = 'ewt360_';

    // 默认配置
    const DEFAULT_CONFIG = {
        // 速度设置
        speed: {
            min: 1,
            max: 50,
            default: 1,
            step: 0.5
        },
        // 模拟设置
        simulation: {
            mouse: {
                interval: 5000,
                enabled: true
            },
            keyboard: {
                interval: 10000,
                enabled: true
            },
            visibility: {
                enabled: true
            }
        },
        // UI设置
        ui: {
            position: 'top-right',
            opacity: 0.9,
            theme: 'dark',
            showPanel: true
        },
        // 快捷键设置
        shortcuts: {
            togglePanel: { ctrl: true, shift: true, key: 'S' },
            speedUp: { ctrl: true, shift: true, key: '+' },
            speedDown: { ctrl: true, shift: true, key: '-' },
            resetSpeed: { ctrl: true, shift: true, key: 'R' }
        }
    };

    // ========================================
    // 工具函数模块
    // ========================================

    const Utils = {
        /**
         * 生成存储键名
         */
        getStorageKey(key) {
            return `${STORAGE_PREFIX}${key}`;
        },

        /**
         * 安全获取存储的配置
         */
        getStoredConfig() {
            try {
                const stored = GM_getValue(this.getStorageKey('config'), null);
                if (stored) {
                    return JSON.parse(stored);
                }
            } catch (e) {
                Logger.error('读取存储配置失败', e);
            }
            return null;
        },

        /**
         * 安全保存配置到存储
         */
        saveConfig(config) {
            try {
                GM_setValue(this.getStorageKey('config'), JSON.stringify(config));
                Logger.info('配置已保存');
            } catch (e) {
                Logger.error('保存配置失败', e);
            }
        },

        /**
         * 合并配置对象
         */
        mergeConfig(target, source) {
            const result = { ...target };
            for (const key in source) {
                if (source[key] && typeof source[key] === 'object' && !Array.isArray(source[key])) {
                    result[key] = this.mergeConfig(target[key] || {}, source[key]);
                } else {
                    result[key] = source[key];
                }
            }
            return result;
        },

        /**
         * 延迟执行
         */
        delay(ms) {
            return new Promise(resolve => setTimeout(resolve, ms));
        },

        /**
         * 随机数生成
         */
        random(min, max) {
            return Math.floor(Math.random() * (max - min + 1)) + min;
        },

        /**
         * 随机浮点数
         */
        randomFloat(min, max) {
            return Math.random() * (max - min) + min;
        },

        /**
         * 节流函数
         */
        throttle(func, limit) {
            let inThrottle;
            return function (...args) {
                if (!inThrottle) {
                    func.apply(this, args);
                    inThrottle = true;
                    setTimeout(() => inThrottle = false, limit);
                }
            };
        },

        /**
         * 防抖函数
         */
        debounce(func, wait) {
            let timeout;
            return function (...args) {
                clearTimeout(timeout);
                timeout = setTimeout(() => func.apply(this, args), wait);
            };
        },

        /**
         * 检查是否在目标页面
         */
        isTargetPage() {
            const hostname = window.location.hostname;
            return hostname.includes('ewt360.com') || hostname.includes('web.ewt360.com');
        },

        /**
         * 检查是否是课程播放页面
         */
        isCoursePlayPage() {
            return window.location.href.includes('/course-play');
        },

        /**
         * 获取当前时间戳
         */
        getTimestamp() {
            return new Date().toLocaleTimeString('zh-CN', {
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit'
            });
        }
    };

    // ========================================
    // 日志模块
    // ========================================

    const Logger = {
        // 日志级别
        levels: {
            DEBUG: 0,
            INFO: 1,
            WARN: 2,
            ERROR: 3
        },

        // 当前日志级别
        currentLevel: 1,

        // 日志历史
        history: [],

        // 最大历史记录数
        maxHistory: 100,

        /**
         * 设置日志级别
         */
        setLevel(level) {
            if (this.levels[level] !== undefined) {
                this.currentLevel = this.levels[level];
            }
        },

        /**
         * 添加日志
         */
        addLog(level, message, data = null) {
            if (this.levels[level] < this.currentLevel) {
                return;
            }

            const logEntry = {
                timestamp: Utils.getTimestamp(),
                level: level,
                message: message,
                data: data
            };

            // 添加到历史记录
            this.history.push(logEntry);
            if (this.history.length > this.maxHistory) {
                this.history.shift();
            }

            // 输出到控制台
            const consoleMessage = `[${SCRIPT_NAME}] ${logEntry.timestamp} [${level}] ${message}`;

            switch (level) {
                case 'DEBUG':
                    console.debug(consoleMessage, data || '');
                    break;
                case 'INFO':
                    console.info(consoleMessage, data || '');
                    break;
                case 'WARN':
                    console.warn(consoleMessage, data || '');
                    break;
                case 'ERROR':
                    console.error(consoleMessage, data || '');
                    break;
            }

            // 使用GM_log记录
            GM_log(`${level}: ${message}`);

            // 触发日志更新事件
            if (typeof UI !== 'undefined' && UI.updateLog) {
                UI.updateLog(logEntry);
            }
        },

        /**
         * 调试日志
         */
        debug(message, data) {
            this.addLog('DEBUG', message, data);
        },

        /**
         * 信息日志
         */
        info(message, data) {
            this.addLog('INFO', message, data);
        },

        /**
         * 警告日志
         */
        warn(message, data) {
            this.addLog('WARN', message, data);
        },

        /**
         * 错误日志
         */
        error(message, data) {
            this.addLog('ERROR', message, data);
        },

        /**
         * 获取日志历史
         */
        getHistory(count = 10) {
            return this.history.slice(-count);
        },

        /**
         * 清空日志历史
         */
        clearHistory() {
            this.history = [];
        }
    };

    // ========================================
    // 配置管理模块
    // ========================================

    const Config = {
        // 当前配置
        current: null,

        /**
         * 初始化配置
         */
        init() {
            Logger.info('初始化配置管理模块');

            // 加载存储的配置
            const storedConfig = Utils.getStoredConfig();

            // 合并默认配置和存储配置
            if (storedConfig) {
                this.current = Utils.mergeConfig(DEFAULT_CONFIG, storedConfig);
                Logger.info('已加载存储的配置');
            } else {
                this.current = { ...DEFAULT_CONFIG };
                Logger.info('使用默认配置');
            }

            // 保存配置（确保存储中有最新配置）
            this.save();

            return this.current;
        },

        /**
         * 获取配置值
         */
        get(path) {
            const keys = path.split('.');
            let value = this.current;

            for (const key of keys) {
                if (value && typeof value === 'object' && key in value) {
                    value = value[key];
                } else {
                    return undefined;
                }
            }

            return value;
        },

        /**
         * 设置配置值
         */
        set(path, value) {
            const keys = path.split('.');
            let obj = this.current;

            for (let i = 0; i < keys.length - 1; i++) {
                const key = keys[i];
                if (!(key in obj) || typeof obj[key] !== 'object') {
                    obj[key] = {};
                }
                obj = obj[key];
            }

            obj[keys[keys.length - 1]] = value;
            this.save();

            Logger.debug(`配置已更新: ${path} = ${value}`);
        },

        /**
         * 重置配置为默认值
         */
        reset() {
            this.current = { ...DEFAULT_CONFIG };
            this.save();
            Logger.info('配置已重置为默认值');
        },

        /**
         * 保存配置到存储
         */
        save() {
            Utils.saveConfig(this.current);
        },

        /**
         * 获取速度配置
         */
        getSpeedConfig() {
            return this.current.speed;
        },

        /**
         * 获取模拟配置
         */
        getSimulationConfig() {
            return this.current.simulation;
        },

        /**
         * 获取UI配置
         */
        getUIConfig() {
            return this.current.ui;
        },

        /**
         * 获取快捷键配置
         */
        getShortcutsConfig() {
            return this.current.shortcuts;
        }
    };

    // ========================================
    // 状态管理模块
    // ========================================

    const State = {
        // 脚本运行状态
        isRunning: false,

        // 当前播放速度
        currentSpeed: 1,

        // 模拟状态
        simulationActive: false,

        // 视频元素引用
        videoElement: null,

        // 定时器引用
        timers: {
            mouse: null,
            keyboard: null,
            monitor: null
        },

        // 事件监听器引用
        listeners: [],

        /**
         * 初始化状态
         */
        init() {
            Logger.info('初始化状态管理模块');
            this.currentSpeed = Config.get('speed.default');
        },

        /**
         * 设置运行状态
         */
        setRunning(running) {
            this.isRunning = running;
            Logger.info(`脚本运行状态: ${running ? '运行中' : '已停止'}`);
        },

        /**
         * 设置当前速度
         */
        setSpeed(speed) {
            const speedConfig = Config.getSpeedConfig();
            const clampedSpeed = Math.max(speedConfig.min, Math.min(speedConfig.max, speed));
            this.currentSpeed = clampedSpeed;
            Logger.info(`播放速度已设置: ${clampedSpeed}x`);
            return clampedSpeed;
        },

        /**
         * 设置模拟状态
         */
        setSimulationActive(active) {
            this.simulationActive = active;
            Logger.info(`模拟状态: ${active ? '已启用' : '已禁用'}`);
        },

        /**
         * 设置视频元素
         */
        setVideoElement(element) {
            this.videoElement = element;
            if (element) {
                Logger.info('已找到视频元素');
            }
        },

        /**
         * 清理定时器
         */
        clearTimers() {
            if (this.timers.mouse) {
                clearInterval(this.timers.mouse);
                this.timers.mouse = null;
            }
            if (this.timers.keyboard) {
                clearInterval(this.timers.keyboard);
                this.timers.keyboard = null;
            }
            if (this.timers.monitor) {
                clearInterval(this.timers.monitor);
                this.timers.monitor = null;
            }
            Logger.debug('所有定时器已清理');
        },

        /**
         * 添加事件监听器引用
         */
        addListener(element, event, handler) {
            this.listeners.push({ element, event, handler });
        },

        /**
         * 清理所有事件监听器
         */
        clearListeners() {
            this.listeners.forEach(({ element, event, handler }) => {
                try {
                    element.removeEventListener(event, handler);
                } catch (e) {
                    // 忽略移除失败的情况
                }
            });
            this.listeners = [];
            Logger.debug('所有事件监听器已清理');
        },

        /**
         * 完全清理状态
         */
        cleanup() {
            this.clearTimers();
            this.clearListeners();
            this.isRunning = false;
            this.simulationActive = false;
            this.videoElement = null;
            Logger.info('状态已完全清理');
        }
    };

    // ========================================
    // 视频控制模块
    // ========================================

    const VideoController = {
        // 视频元素选择器
        selectors: [
            'video',
            '.video-player video',
            '#player video',
            '.prism-player video',
            'iframe video'
        ],

        // 原始播放速率
        originalRate: 1,

        // 是否已突破限制
        limitBroken: false,

        /**
         * 初始化视频控制模块
         */
        init() {
            Logger.info('初始化视频控制模块');
            this.findVideoElement();
            this.setupRateChangeListener();
        },

        /**
         * 查找视频元素
         */
        findVideoElement() {
            Logger.debug('开始查找视频元素');

            // 使用真实的document对象
            const doc = typeof unsafeWindow !== 'undefined' ? unsafeWindow.document : document;

            // 尝试所有选择器
            for (const selector of this.selectors) {
                const video = doc.querySelector(selector);
                if (video) {
                    State.setVideoElement(video);
                    Logger.info(`找到视频元素: ${selector}`);
                    return video;
                }
            }

            // 如果没找到，设置定时器持续查找
            Logger.warn('未找到视频元素，开始持续查找');
            this.startVideoSearch();

            return null;
        },

        /**
         * 开始持续查找视频元素
         */
        startVideoSearch() {
            const doc = typeof unsafeWindow !== 'undefined' ? unsafeWindow.document : document;

            const searchInterval = setInterval(() => {
                for (const selector of this.selectors) {
                    const video = doc.querySelector(selector);
                    if (video) {
                        State.setVideoElement(video);
                        Logger.info(`延迟找到视频元素: ${selector}`);
                        clearInterval(searchInterval);
                        return;
                    }
                }
            }, 1000);

            // 30秒后停止查找
            setTimeout(() => {
                clearInterval(searchInterval);
                if (!State.videoElement) {
                    Logger.error('30秒内未找到视频元素');
                }
            }, 30000);
        },

        /**
         * 设置播放速率变化监听
         */
        setupRateChangeListener() {
            const video = State.videoElement;
            if (!video) {
                Logger.warn('无法设置速率变化监听：视频元素不存在');
                return;
            }

            const handler = () => {
                Logger.debug(`播放速率变化: ${video.playbackRate}x`);
            };

            video.addEventListener('ratechange', handler);
            State.addListener(video, 'ratechange', handler);
        },

        /**
         * 突破速度限制
         */
        breakSpeedLimit() {
            const video = State.videoElement;
            if (!video) {
                Logger.error('无法突破速度限制：视频元素不存在');
                return false;
            }

            if (this.limitBroken) {
                Logger.debug('速度限制已突破');
                return true;
            }

            Logger.info('开始突破速度限制');

            try {
                // 获取真实的window和document
                const win = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;
                const doc = win.document;

                Logger.debug(`window对象: ${win === window ? 'window' : 'unsafeWindow'}`);

                // 获取真实的video元素
                const realVideo = doc.querySelector('video');
                Logger.debug(`video元素: ${realVideo ? '已找到' : '未找到'}`);

                if (!realVideo) {
                    Logger.error('未找到video元素');
                    return false;
                }

                // 获取Video.js播放器实例
                const playerDiv = doc.querySelector('[id^="vjs_video"]');
                Logger.debug(`播放器容器: ${playerDiv ? '已找到' : '未找到'}`);

                const player = playerDiv ? playerDiv.player : null;
                Logger.debug(`播放器实例: ${player ? '已找到' : '未找到'}`);

                if (player) {
                    Logger.info('找到Video.js播放器，开始绕过限制');

                    // 完全禁用trigger函数（和控制台测试一样的方法）
                    player.trigger = function () {};

                    // 保存引用
                    this._player = player;
                    this._realVideo = realVideo;
                    this.limitBroken = true;

                    Logger.info('Video.js速度限制绕过成功');
                    return true;
                }

                Logger.warn('未找到Video.js播放器');
                this._realVideo = realVideo;
                this.limitBroken = true;
                return true;

            } catch (e) {
                Logger.error('突破速度限制失败', e);
                return false;
            }
        },

        /**
         * 设置播放速度
         */
        setSpeed(speed) {
            // 确保已突破限制
            if (!this.limitBroken) {
                this.breakSpeedLimit();
            }

            // 限制速度范围
            const speedConfig = Config.getSpeedConfig();
            const clampedSpeed = Math.max(speedConfig.min, Math.min(speedConfig.max, speed));

            try {
                // 获取真实的video元素
                const win = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;
                const video = win.document.querySelector('video') || this._realVideo || State.videoElement;

                if (!video) {
                    Logger.error('无法设置速度：视频元素不存在');
                    return false;
                }

                Logger.debug(`设置速度: ${clampedSpeed}x`);
                Logger.debug(`video元素标签: ${video.tagName}, id: ${video.id}`);
                Logger.debug(`当前播放状态: paused=${video.paused}, readyState=${video.readyState}`);

                // 直接设置速度
                video.playbackRate = clampedSpeed;

                // 验证设置是否成功
                const actualRate = video.playbackRate;
                Logger.info(`播放速度已设置: ${actualRate}x`);

                // 启动速度监控，防止网站重置速度
                this.startSpeedMonitor(clampedSpeed);

                State.setSpeed(clampedSpeed);
                return true;
            } catch (e) {
                Logger.error('设置播放速度失败', e);
                return false;
            }
        },

        /**
         * 启动速度监控，防止网站重置速度
         */
        startSpeedMonitor(targetSpeed) {
            // 清除旧的监控
            if (this._speedMonitor) {
                clearInterval(this._speedMonitor);
            }

            // 每500ms检查一次速度，如果被重置就重新设置
            this._speedMonitor = setInterval(() => {
                try {
                    const win = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;
                    const video = win.document.querySelector('video') || this._realVideo || State.videoElement;

                    if (!video || video.paused || video.ended) {
                        return;
                    }

                    const currentRate = video.playbackRate;
                    if (Math.abs(currentRate - targetSpeed) > 0.1) {
                        Logger.debug(`速度被重置为 ${currentRate}x，重新设置为 ${targetSpeed}x`);
                        video.playbackRate = targetSpeed;
                    }
                } catch (e) {
                    // 忽略监控错误
                }
            }, 500);
        },

        /**
         * 增加播放速度
         */
        speedUp() {
            const speedConfig = Config.getSpeedConfig();
            const newSpeed = State.currentSpeed + speedConfig.step;
            return this.setSpeed(newSpeed);
        },

        /**
         * 减少播放速度
         */
        speedDown() {
            const speedConfig = Config.getSpeedConfig();
            const newSpeed = State.currentSpeed - speedConfig.step;
            return this.setSpeed(newSpeed);
        },

        /**
         * 重置为默认速度
         */
        resetSpeed() {
            const defaultSpeed = Config.get('speed.default');
            return this.setSpeed(defaultSpeed);
        },

        /**
         * 恢复原始状态
         */
        restore() {
            Logger.info('恢复视频控制原始状态');

            // 停止速度监控
            if (this._speedMonitor) {
                clearInterval(this._speedMonitor);
                this._speedMonitor = null;
            }

            // 恢复原始播放速度
            try {
                const video = this._realVideo || State.videoElement;
                if (video) {
                    video.playbackRate = 1;
                }
            } catch (e) {
                Logger.debug('恢复播放速度失败', e);
            }

            // 恢复原始trigger函数
            if (this._player && this._originalTrigger) {
                try {
                    this._player.trigger = this._originalTrigger;
                } catch (e) {
                    Logger.debug('恢复trigger函数失败', e);
                }
            }

            // 重置状态
            this.limitBroken = false;
            this._realVideo = null;
            this._player = null;
            this._originalTrigger = null;
        },

        /**
         * 获取当前播放速度
         */
        getCurrentSpeed() {
            return State.currentSpeed;
        },

        /**
         * 播放视频
         */
        play() {
            const video = State.videoElement;
            if (!video) {
                Logger.error('无法播放：视频元素不存在');
                return false;
            }

            try {
                video.play();
                Logger.info('视频开始播放');
                return true;
            } catch (e) {
                Logger.error('播放视频失败', e);
                return false;
            }
        },

        /**
         * 暂停视频
         */
        pause() {
            const video = State.videoElement;
            if (!video) {
                Logger.error('无法暂停：视频元素不存在');
                return false;
            }

            try {
                video.pause();
                Logger.info('视频已暂停');
                return true;
            } catch (e) {
                Logger.error('暂停视频失败', e);
                return false;
            }
        },

        /**
         * 获取视频播放进度
         */
        getProgress() {
            const video = State.videoElement;
            if (!video) {
                return { current: 0, duration: 0, percentage: 0 };
            }

            return {
                current: video.currentTime,
                duration: video.duration || 0,
                percentage: video.duration ? (video.currentTime / video.duration) * 100 : 0
            };
        },

        /**
         * 检查视频是否在播放
         */
        isPlaying() {
            const video = State.videoElement;
            if (!video) {
                return false;
            }

            return !video.paused && !video.ended;
        },

        /**
         * 恢复原始设置
         */
        restore() {
            const video = State.videoElement;
            if (!video) {
                return;
            }

            try {
                video.playbackRate = this.originalRate;
                this.limitBroken = false;
                Logger.info('已恢复原始设置');
            } catch (e) {
                Logger.error('恢复原始设置失败', e);
            }
        }
    };

    // ========================================
    // 检测规避模块
    // ========================================

    const DetectionBypass = {
        // 鼠标位置记录
        lastMouseX: 0,
        lastMouseY: 0,

        // 键盘按键记录
        lastKeyTime: 0,

        // 是否已绕过可见性检测
        visibilityBypassed: false,

        // 是否已绕过焦点检测
        focusBypassed: false,

        /**
         * 初始化检测规避模块
         */
        init() {
            Logger.info('初始化检测规避模块');
            this.hideScriptElements();
            this.bypassVisibilityCheck();
            this.bypassFocusCheck();
            this.bypassDebuggerDetection();
            this.interceptDetectionScripts();
            this.spoofNavigatorProperties();
            this.injectFakeTrackingSDK();
        },

        /**
         * 隐藏脚本相关元素和痕迹
         */
        hideScriptElements() {
            Logger.info('隐藏脚本元素');

            // 隐藏脚本面板的默认样式（避免被检测）
            const style = document.createElement('style');
            style.textContent = `
                /* 确保脚本面板不被轻易检测到 */
                #ewt360-helper-panel {
                    display: none !important;
                }
                #ewt360-helper-panel.ewt360-visible {
                    display: block !important;
                }
            `;
            document.head.appendChild(style);

            // 覆盖一些可能被检测的属性
            try {
                // 使脚本相关的全局变量不可枚举
                Object.defineProperty(window, 'ewt360Helper', {
                    value: undefined,
                    writable: false,
                    enumerable: false,
                    configurable: false
                });
            } catch (e) {
                // 忽略错误
            }
        },

        /**
         * 伪造Navigator属性，避免被检测为自动化工具
         */
        spoofNavigatorProperties() {
            Logger.info('伪造Navigator属性');

            try {
                // 移除webdriver标记
                Object.defineProperty(navigator, 'webdriver', {
                    get: () => false,
                    configurable: true
                });

                // 确保plugins存在
                if (navigator.plugins.length === 0) {
                    Object.defineProperty(navigator, 'plugins', {
                        get: () => {
                            const plugins = [
                                { name: 'Chrome PDF Plugin', filename: 'internal-pdf-viewer', description: 'Portable Document Format' },
                                { name: 'Chrome PDF Viewer', filename: 'mhjfbmdgcfjbbpaeojofohoefgiehjai', description: '' },
                                { name: 'Native Client', filename: 'internal-nacl-plugin', description: '' }
                            ];
                            plugins.length = 3;
                            return plugins;
                        },
                        configurable: true
                    });
                }

                // 确保languages存在
                if (!navigator.languages || navigator.languages.length === 0) {
                    Object.defineProperty(navigator, 'languages', {
                        get: () => ['zh-CN', 'zh', 'en-US', 'en'],
                        configurable: true
                    });
                }

                // 伪造hardwareConcurrency
                if (!navigator.hardwareConcurrency) {
                    Object.defineProperty(navigator, 'hardwareConcurrency', {
                        get: () => 8,
                        configurable: true
                    });
                }

                // 伪造deviceMemory
                if (!navigator.deviceMemory) {
                    Object.defineProperty(navigator, 'deviceMemory', {
                        get: () => 8,
                        configurable: true
                    });
                }

                Logger.info('Navigator属性伪造成功');
            } catch (e) {
                Logger.error('Navigator属性伪造失败', e);
            }
        },

        /**
         * 注入假的追踪SDK，让网站认为追踪正常工作
         */
        injectFakeTrackingSDK() {
            Logger.info('注入假的追踪SDK');

            try {
                // 创建QuickTracking SDK的模拟对象
                const createMockQT = () => {
                    const mockQT = {
                        _version: '1.0.0',
                        _initialized: true,
                        _ready: true,
                        _queue: [],
                        _listeners: {},

                        // 核心方法
                        send: function (event, data) {
                            Logger.debug(`[QT Mock] send: ${event}`, data);
                            return true;
                        },
                        set: function (key, value) {
                            Logger.debug(`[QT Mock] set: ${key}`, value);
                            return this;
                        },
                        get: function (key) {
                            Logger.debug(`[QT Mock] get: ${key}`);
                            return null;
                        },
                        on: function (event, callback) {
                            if (!this._listeners[event]) this._listeners[event] = [];
                            this._listeners[event].push(callback);
                            return this;
                        },
                        off: function (event, callback) {
                            if (this._listeners[event]) {
                                this._listeners[event] = this._listeners[event].filter(cb => cb !== callback);
                            }
                            return this;
                        },
                        emit: function (event, data) {
                            if (this._listeners[event]) {
                                this._listeners[event].forEach(cb => cb(data));
                            }
                            return this;
                        },
                        ready: function (callback) {
                            if (typeof callback === 'function') {
                                setTimeout(() => callback(this), 10);
                            }
                            return this;
                        },
                        init: function (config) {
                            Logger.debug('[QT Mock] init', config);
                            this._initialized = true;
                            this._ready = true;
                            return this;
                        },
                        destroy: function () {
                            this._initialized = false;
                            this._ready = false;
                            return this;
                        }
                    };

                    // 使属性不可枚举，更像真实的SDK
                    Object.keys(mockQT).forEach(key => {
                        if (typeof mockQT[key] !== 'function') {
                            Object.defineProperty(mockQT, key, {
                                value: mockQT[key],
                                writable: true,
                                configurable: true,
                                enumerable: false
                            });
                        }
                    });

                    return mockQT;
                };

                // 注入到window对象
                if (!window.QT) {
                    window.QT = createMockQT();
                }

                // 也注入到window.quickaplus（QuickTracking的另一个全局变量）
                if (!window.quickaplus) {
                    window.quickaplus = createMockQT();
                }

                // 确保quickaplus是一个函数（某些版本的SDK要求这样）
                if (typeof window.quickaplus !== 'function') {
                    const originalQT = window.quickaplus;
                    window.quickaplus = function (...args) {
                        Logger.debug('[quickaplus Mock] called with', args);
                        if (args.length === 0) return originalQT;
                        if (typeof args[0] === 'string') {
                            return originalQT.send(args[0], args[1]);
                        }
                        if (typeof args[0] === 'object') {
                            return originalQT.init(args[0]);
                        }
                        return originalQT;
                    };
                    // 复制属性
                    Object.keys(originalQT).forEach(key => {
                        window.quickaplus[key] = originalQT[key];
                    });
                }

                // 模拟SDK加载完成事件
                setTimeout(() => {
                    try {
                        window.dispatchEvent(new Event('qt_ready'));
                        window.dispatchEvent(new Event('quickaplus_ready'));
                        document.dispatchEvent(new Event('qt_sdk_loaded'));
                    } catch (e) {
                        // 忽略
                    }
                }, 100);

                Logger.info('追踪SDK注入成功');
            } catch (e) {
                Logger.error('追踪SDK注入失败', e);
            }
        },

        /**
         * 开始所有模拟
         */
        startAll() {
            Logger.info('开始所有检测规避模拟');
            this.startMouseSimulation();
            this.startKeyboardSimulation();
            State.setSimulationActive(true);
        },

        /**
         * 停止所有模拟
         */
        stopAll() {
            Logger.info('停止所有检测规避模拟');
            this.stopMouseSimulation();
            this.stopKeyboardSimulation();
            State.setSimulationActive(false);
        },

        /**
         * 开始鼠标移动模拟
         */
        startMouseSimulation() {
            if (State.timers.mouse) {
                Logger.debug('鼠标模拟已在运行');
                return;
            }

            const config = Config.getSimulationConfig();
            if (!config.mouse.enabled) {
                Logger.debug('鼠标模拟已禁用');
                return;
            }

            Logger.info(`开始鼠标移动模拟，间隔: ${config.mouse.interval}ms`);

            State.timers.mouse = setInterval(() => {
                this.simulateMouseMove();
            }, config.mouse.interval);
        },

        /**
         * 停止鼠标移动模拟
         */
        stopMouseSimulation() {
            if (State.timers.mouse) {
                clearInterval(State.timers.mouse);
                State.timers.mouse = null;
                Logger.info('鼠标移动模拟已停止');
            }
        },

        /**
         * 模拟鼠标移动
         */
        simulateMouseMove() {
            try {
                // 获取正确的window对象
                const win = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;
                const doc = win.document || document;

                // 生成随机位置（在视口范围内）
                const viewportWidth = win.innerWidth || 1920;
                const viewportHeight = win.innerHeight || 1080;

                // 随机移动距离（10-100像素）
                const deltaX = Utils.random(-100, 100);
                const deltaY = Utils.random(-100, 100);

                // 计算新位置（保持在视口内）
                const newX = Math.max(0, Math.min(viewportWidth, this.lastMouseX + deltaX));
                const newY = Math.max(0, Math.min(viewportHeight, this.lastMouseY + deltaY));

                // 创建鼠标移动事件 - 不使用view属性避免错误
                const mouseEvent = new MouseEvent('mousemove', {
                    bubbles: true,
                    cancelable: true,
                    clientX: newX,
                    clientY: newY,
                    screenX: newX + (win.screenX || 0),
                    screenY: newY + (win.screenY || 0),
                    movementX: deltaX,
                    movementY: deltaY
                });

                // 分发事件到document
                doc.dispatchEvent(mouseEvent);

                // 更新位置记录
                this.lastMouseX = newX;
                this.lastMouseY = newY;

                Logger.debug(`鼠标移动到: (${newX}, ${newY})`);
            } catch (e) {
                Logger.error('鼠标移动模拟失败', e);
            }
        },

        /**
         * 开始键盘事件模拟
         */
        startKeyboardSimulation() {
            if (State.timers.keyboard) {
                Logger.debug('键盘模拟已在运行');
                return;
            }

            const config = Config.getSimulationConfig();
            if (!config.keyboard.enabled) {
                Logger.debug('键盘模拟已禁用');
                return;
            }

            Logger.info(`开始键盘事件模拟，间隔: ${config.keyboard.interval}ms`);

            State.timers.keyboard = setInterval(() => {
                this.simulateKeyPress();
            }, config.keyboard.interval);
        },

        /**
         * 停止键盘事件模拟
         */
        stopKeyboardSimulation() {
            if (State.timers.keyboard) {
                clearInterval(State.timers.keyboard);
                State.timers.keyboard = null;
                Logger.info('键盘事件模拟已停止');
            }
        },

        /**
         * 模拟键盘按键
         */
        simulateKeyPress() {
            try {
                // 获取正确的document对象
                const doc = typeof unsafeWindow !== 'undefined' ? unsafeWindow.document : document;

                // 常见的无害按键
                const keys = [
                    'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown',
                    'Shift', 'Control', 'Alt', 'Meta'
                ];

                // 随机选择一个按键
                const key = keys[Utils.random(0, keys.length - 1)];

                // 创建键盘事件
                const keyDownEvent = new KeyboardEvent('keydown', {
                    bubbles: true,
                    cancelable: true,
                    key: key,
                    code: `Key${key}`,
                    keyCode: this.getKeyCode(key),
                    which: this.getKeyCode(key),
                    shiftKey: false,
                    ctrlKey: false,
                    altKey: false,
                    metaKey: false
                });

                const keyUpEvent = new KeyboardEvent('keyup', {
                    bubbles: true,
                    cancelable: true,
                    key: key,
                    code: `Key${key}`,
                    keyCode: this.getKeyCode(key),
                    which: this.getKeyCode(key),
                    shiftKey: false,
                    ctrlKey: false,
                    altKey: false,
                    metaKey: false
                });

                // 分发事件
                doc.dispatchEvent(keyDownEvent);
                setTimeout(() => {
                    doc.dispatchEvent(keyUpEvent);
                }, Utils.random(50, 150));

                // 更新记录
                this.lastKeyTime = Date.now();

                Logger.debug(`模拟键盘按键: ${key}`);
            } catch (e) {
                Logger.error('键盘事件模拟失败', e);
            }
        },

        /**
         * 获取按键keyCode
         */
        getKeyCode(key) {
            const keyCodes = {
                'ArrowLeft': 37,
                'ArrowUp': 38,
                'ArrowRight': 39,
                'ArrowDown': 40,
                'Shift': 16,
                'Control': 17,
                'Alt': 18,
                'Meta': 91
            };
            return keyCodes[key] || 0;
        },

        /**
         * 绕过可见性检测
         */
        bypassVisibilityCheck() {
            if (this.visibilityBypassed) {
                Logger.debug('可见性检测已绕过');
                return;
            }

            Logger.info('开始绕过可见性检测');

            try {
                // 覆盖document.hidden属性
                Object.defineProperty(document, 'hidden', {
                    get: function () {
                        return false;
                    },
                    configurable: true
                });

                // 覆盖document.visibilityState属性
                Object.defineProperty(document, 'visibilityState', {
                    get: function () {
                        return 'visible';
                    },
                    configurable: true
                });

                // 阻止visibilitychange事件
                const originalAddEventListener = document.addEventListener;
                document.addEventListener = function (type, listener, options) {
                    if (type === 'visibilitychange') {
                        Logger.debug('阻止visibilitychange事件监听器添加');
                        return;
                    }
                    return originalAddEventListener.call(this, type, listener, options);
                };

                // 分发可见性事件
                const visibilityEvent = new Event('visibilitychange');
                document.dispatchEvent(visibilityEvent);

                this.visibilityBypassed = true;
                Logger.info('可见性检测绕过成功');
            } catch (e) {
                Logger.error('绕过可见性检测失败', e);
            }
        },

        /**
         * 绕过焦点检测
         */
        bypassFocusCheck() {
            if (this.focusBypassed) {
                Logger.debug('焦点检测已绕过');
                return;
            }

            Logger.info('开始绕过焦点检测');

            try {
                // 覆盖document.hasFocus方法
                const originalHasFocus = document.hasFocus;
                document.hasFocus = function () {
                    return true;
                };

                // 阻止blur事件
                window.addEventListener('blur', (e) => {
                    e.stopImmediatePropagation();
                    Logger.debug('阻止窗口blur事件');
                }, true);

                // 阻止focus事件
                window.addEventListener('focus', (e) => {
                    e.stopImmediatePropagation();
                    Logger.debug('阻止窗口focus事件');
                }, true);

                this.focusBypassed = true;
                Logger.info('焦点检测绕过成功');
            } catch (e) {
                Logger.error('绕过焦点检测失败', e);
            }
        },

        /**
         * 绕过调试器检测
         */
        bypassDebuggerDetection() {
            Logger.info('绕过调试器检测');

            try {
                // 覆盖debugger语句
                const originalFunction = Function;
                Function = function (...args) {
                    if (args.length > 0 && args[args.length - 1].includes('debugger')) {
                        args[args.length - 1] = args[args.length - 1].replace(/debugger\s*;?/g, '');
                    }
                    return originalFunction.apply(this, args);
                };
                Function.prototype = originalFunction.prototype;

                // 阻止console.clear
                console.clear = function () {};

                // 保持console.log等方法正常，但添加延迟避免检测
                const originalLog = console.log;
                console.log = function (...args) {
                    setTimeout(() => originalLog.apply(console, args), 10);
                };

                Logger.info('调试器检测绕过成功');
            } catch (e) {
                Logger.error('绕过调试器检测失败', e);
            }
        },

        /**
         * 拦截检测脚本
         */
        interceptDetectionScripts() {
            Logger.info('拦截检测脚本');

            try {
                // 需要拦截的追踪/检测相关关键词
                const trackingKeywords = [
                    'quickaplus', 'quicktracking', 'sls-ewt', 'alicdn.com',
                    'detect', 'check', 'verify', 'monitor', 'analytics',
                    'beacon', 'log', 'track', 'collect', 'report'
                ];

                // 判断是否应该拦截的URL
                const shouldIntercept = (url) => {
                    if (typeof url !== 'string') return false;
                    const lowerUrl = url.toLowerCase();
                    return trackingKeywords.some(keyword => lowerUrl.includes(keyword));
                };

                // 创建模拟的成功响应
                const createMockResponse = (url) => {
                    // 根据URL类型返回不同的模拟响应
                    if (url.includes('.gif') || url.includes('v.gif') || url.includes('beacon')) {
                        // 图片追踪 - 返回1x1透明GIF
                        return new Response(
                            new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x01, 0x00, 0x01, 0x00, 0x80, 0x00, 0x00, 0xff, 0xff, 0xff, 0x00, 0x00, 0x00, 0x21, 0xf9, 0x04, 0x01, 0x00, 0x00, 0x00, 0x00, 0x2c, 0x00, 0x00, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00, 0x02, 0x02, 0x44, 0x01, 0x00, 0x3b]),
                            {
                                status: 200,
                                headers: { 'Content-Type': 'image/gif' }
                            }
                        );
                    }
                    if (url.includes('.js')) {
                        // JS脚本 - 返回空函数
                        return new Response('/* mock */', {
                            status: 200,
                            headers: { 'Content-Type': 'application/javascript' }
                        });
                    }
                    if (url.includes('log') || url.includes('track')) {
                        // 日志/追踪请求 - 返回成功JSON
                        return new Response('{"code":200,"success":true}', {
                            status: 200,
                            headers: { 'Content-Type': 'application/json' }
                        });
                    }
                    // 默认返回空JSON
                    return new Response('{}', {
                        status: 200,
                        headers: { 'Content-Type': 'application/json' }
                    });
                };

                // 拦截fetch请求
                const originalFetch = window.fetch;
                window.fetch = function (url, options) {
                    if (shouldIntercept(url)) {
                        Logger.debug(`拦截fetch请求: ${url}`);
                        return Promise.resolve(createMockResponse(url));
                    }
                    return originalFetch.apply(this, arguments);
                };

                // 拦截XMLHttpRequest
                const originalXHROpen = XMLHttpRequest.prototype.open;
                const originalXHRSend = XMLHttpRequest.prototype.send;
                const originalXHRSetHeader = XMLHttpRequest.prototype.setRequestHeader;

                XMLHttpRequest.prototype.open = function (method, url, ...args) {
                    this._url = url;
                    this._shouldIntercept = shouldIntercept(url);
                    if (this._shouldIntercept) {
                        Logger.debug(`拦截XHR请求: ${url}`);
                    }
                    return originalXHROpen.apply(this, [method, url, ...args]);
                };

                XMLHttpRequest.prototype.setRequestHeader = function (name, value) {
                    if (this._shouldIntercept) return; // 跳过设置请求头
                    return originalXHRSetHeader.apply(this, arguments);
                };

                XMLHttpRequest.prototype.send = function (...args) {
                    if (this._shouldIntercept) {
                        // 模拟成功响应
                        const mockResponse = createMockResponse(this._url);
                        mockResponse.text().then(text => {
                            Object.defineProperty(this, 'status', { value: 200, writable: false });
                            Object.defineProperty(this, 'readyState', { value: 4, writable: false });
                            Object.defineProperty(this, 'responseText', { value: text, writable: false });
                            Object.defineProperty(this, 'response', { value: text, writable: false });
                            if (this.onreadystatechange) this.onreadystatechange();
                            if (this.onload) this.onload();
                        });
                        return;
                    }
                    return originalXHRSend.apply(this, args);
                };

                // 拦截navigator.sendBeacon
                const originalSendBeacon = navigator.sendBeacon;
                navigator.sendBeacon = function (url, data) {
                    if (shouldIntercept(url)) {
                        Logger.debug(`拦截sendBeacon: ${url}`);
                        return true; // 返回成功
                    }
                    return originalSendBeacon.apply(this, arguments);
                };

                // 阻止CORB阻止的响应被检测到
                // 覆盖Response构造函数来处理被阻止的响应
                const originalResponse = window.Response;
                window.Response = function (body, init) {
                    // 如果body是空的且是追踪相关URL，提供模拟内容
                    if (!body && init && init.status === 200) {
                        return new originalResponse('{}', init);
                    }
                    return new originalResponse(body, init);
                };
                window.Response.prototype = originalResponse.prototype;

                // 确保QuickTracking SDK认为自己已初始化成功
                // 创建一个假的QT对象
                if (!window.QT) {
                    window.QT = {
                        _initialized: true,
                        _ready: true,
                        send: function () {},
                        set: function () {},
                        get: function () { return null; },
                        on: function () {},
                        off: function () {},
                        emit: function () {}
                    };
                }

                Logger.info('检测脚本拦截成功');
            } catch (e) {
                Logger.error('拦截检测脚本失败', e);
            }
        },

        /**
         * 模拟鼠标点击
         */
        simulateClick(element) {
            if (!element) {
                Logger.error('无法模拟点击：元素不存在');
                return false;
            }

            try {
                const rect = element.getBoundingClientRect();
                const x = rect.left + rect.width / 2;
                const y = rect.top + rect.height / 2;

                // 创建鼠标事件
                const mouseDown = new MouseEvent('mousedown', {
                    bubbles: true,
                    cancelable: true,
                    view: window,
                    clientX: x,
                    clientY: y
                });

                const mouseUp = new MouseEvent('mouseup', {
                    bubbles: true,
                    cancelable: true,
                    view: window,
                    clientX: x,
                    clientY: y
                });

                const click = new MouseEvent('click', {
                    bubbles: true,
                    cancelable: true,
                    view: window,
                    clientX: x,
                    clientY: y
                });

                // 分发事件
                element.dispatchEvent(mouseDown);
                element.dispatchEvent(mouseUp);
                element.dispatchEvent(click);

                Logger.debug(`模拟点击元素: ${element.tagName}`);
                return true;
            } catch (e) {
                Logger.error('模拟点击失败', e);
                return false;
            }
        },

        /**
         * 模拟鼠标悬停
         */
        simulateHover(element) {
            if (!element) {
                Logger.error('无法模拟悬停：元素不存在');
                return false;
            }

            try {
                const rect = element.getBoundingClientRect();
                const x = rect.left + rect.width / 2;
                const y = rect.top + rect.height / 2;

                // 创建鼠标事件
                const mouseOver = new MouseEvent('mouseover', {
                    bubbles: true,
                    cancelable: true,
                    view: window,
                    clientX: x,
                    clientY: y
                });

                const mouseEnter = new MouseEvent('mouseenter', {
                    bubbles: false,
                    cancelable: true,
                    view: window,
                    clientX: x,
                    clientY: y
                });

                const mouseMove = new MouseEvent('mousemove', {
                    bubbles: true,
                    cancelable: true,
                    view: window,
                    clientX: x,
                    clientY: y
                });

                // 分发事件
                element.dispatchEvent(mouseOver);
                element.dispatchEvent(mouseEnter);
                element.dispatchEvent(mouseMove);

                Logger.debug(`模拟悬停元素: ${element.tagName}`);
                return true;
            } catch (e) {
                Logger.error('模拟悬停失败', e);
                return false;
            }
        },

        /**
         * 获取模拟状态
         */
        getStatus() {
            return {
                mouseSimulating: !!State.timers.mouse,
                keyboardSimulating: !!State.timers.keyboard,
                visibilityBypassed: this.visibilityBypassed,
                focusBypassed: this.focusBypassed
            };
        },

        /**
         * 恢复所有检测
         */
        restore() {
            Logger.info('恢复所有检测规避');

            // 停止模拟
            this.stopAll();

            // 恢复可见性检测（部分恢复，因为完全恢复可能影响页面功能）
            this.visibilityBypassed = false;

            // 恢复焦点检测
            this.focusBypassed = false;

            Logger.info('检测规避已恢复');
        }
    };

    // ========================================
    // 页面监听模块
    // ========================================

    const PageObserver = {
        // MutationObserver实例
        mutationObserver: null,

        // 是否已初始化
        initialized: false,

        /**
         * 初始化页面监听模块
         */
        init() {
            Logger.info('初始化页面监听模块');
            this.setupMutationObserver();
            this.setupVideoElementListener();
            this.setupNavigationListener();
            this.initialized = true;
        },

        /**
         * 设置DOM变化监听
         */
        setupMutationObserver() {
            if (this.mutationObserver) {
                Logger.debug('MutationObserver已存在');
                return;
            }

            Logger.debug('设置DOM变化监听');

            this.mutationObserver = new MutationObserver((mutations) => {
                this.handleMutations(mutations);
            });

            // 开始观察document.body
            if (document.body) {
                this.mutationObserver.observe(document.body, {
                    childList: true,
                    subtree: true,
                    attributes: true,
                    attributeFilter: ['src', 'style', 'class']
                });
                Logger.debug('MutationObserver已启动');
            } else {
                // 如果body不存在，等待加载
                const bodyWaitInterval = setInterval(() => {
                    if (document.body) {
                        clearInterval(bodyWaitInterval);
                        this.mutationObserver.observe(document.body, {
                            childList: true,
                            subtree: true,
                            attributes: true,
                            attributeFilter: ['src', 'style', 'class']
                        });
                        Logger.debug('MutationObserver已延迟启动');
                    }
                }, 100);
            }
        },

        /**
         * 处理DOM变化
         */
        handleMutations(mutations) {
            let videoElementFound = false;

            for (const mutation of mutations) {
                // 检查新增的节点
                if (mutation.type === 'childList') {
                    for (const node of mutation.addedNodes) {
                        if (node.nodeType === Node.ELEMENT_NODE) {
                            // 检查是否是视频元素
                            if (node.tagName === 'VIDEO' || node.querySelector && node.querySelector('video')) {
                                videoElementFound = true;
                                Logger.debug('检测到新增视频元素');
                            }

                            // 检查是否是iframe
                            if (node.tagName === 'IFRAME') {
                                Logger.debug('检测到新增iframe');
                                this.handleIframe(node);
                            }
                        }
                    }
                }

                // 检查属性变化
                if (mutation.type === 'attributes') {
                    const target = mutation.target;
                    if (target.tagName === 'VIDEO') {
                        Logger.debug('视频元素属性变化');
                        this.handleVideoAttributeChange(target, mutation.attributeName);
                    }
                }
            }

            // 如果发现新的视频元素，重新初始化视频控制
            if (videoElementFound && State.videoElement === null) {
                Logger.info('发现新视频元素，重新初始化视频控制');
                VideoController.findVideoElement();
            }
        },

        /**
         * 处理iframe
         */
        handleIframe(iframe) {
            try {
                // 尝试访问iframe内容
                const iframeDoc = iframe.contentDocument || iframe.contentWindow.document;
                if (iframeDoc) {
                    // 在iframe中查找视频
                    const video = iframeDoc.querySelector('video');
                    if (video) {
                        Logger.info('在iframe中找到视频元素');
                        State.setVideoElement(video);
                    }
                }
            } catch (e) {
                // 跨域iframe无法访问，忽略错误
                Logger.debug('无法访问iframe内容（可能是跨域）');
            }
        },

        /**
         * 处理视频元素属性变化
         */
        handleVideoAttributeChange(video, attributeName) {
            if (attributeName === 'src') {
                Logger.debug('视频源变化');
                // 可能需要重新应用速度设置
                if (State.currentSpeed !== 1) {
                    setTimeout(() => {
                        VideoController.setSpeed(State.currentSpeed);
                    }, 500);
                }
            }
        },

        /**
         * 设置视频元素监听
         */
        setupVideoElementListener() {
            // 监听视频元素的play事件
            document.addEventListener('play', (e) => {
                if (e.target.tagName === 'VIDEO') {
                    Logger.debug('视频开始播放');
                    this.handleVideoPlay(e.target);
                }
            }, true);

            // 监听视频元素的pause事件
            document.addEventListener('pause', (e) => {
                if (e.target.tagName === 'VIDEO') {
                    Logger.debug('视频暂停');
                    this.handleVideoPause(e.target);
                }
            }, true);

            // 监听视频元素的ended事件
            document.addEventListener('ended', (e) => {
                if (e.target.tagName === 'VIDEO') {
                    Logger.debug('视频播放结束');
                    this.handleVideoEnd(e.target);
                }
            }, true);

            Logger.debug('视频元素事件监听已设置');
        },

        /**
         * 处理视频播放
         */
        handleVideoPlay(video) {
            // 确保视频元素已记录
            if (!State.videoElement) {
                State.setVideoElement(video);
            }

            // 应用当前速度设置
            if (State.currentSpeed !== 1) {
                VideoController.setSpeed(State.currentSpeed);
            }

            // 如果启用了检测规避，确保模拟在运行
            if (State.simulationActive) {
                DetectionBypass.startAll();
            }
        },

        /**
         * 处理视频暂停
         */
        handleVideoPause(video) {
            Logger.debug('视频暂停处理');
            // 可以在这里添加暂停时的处理逻辑
        },

        /**
         * 处理视频结束
         */
        handleVideoEnd(video) {
            Logger.info('视频播放结束');
            // 可以在这里添加视频结束后的处理逻辑
            // 例如自动播放下一个视频
        },

        /**
         * 设置页面导航监听
         */
        setupNavigationListener() {
            // 监听hashchange
            window.addEventListener('hashchange', () => {
                Logger.debug('页面hash变化');
                this.handleNavigation();
            });

            // 监听popstate
            window.addEventListener('popstate', () => {
                Logger.debug('页面状态变化');
                this.handleNavigation();
            });

            // 监听pushstate和replacestate
            const originalPushState = history.pushState;
            const originalReplaceState = history.replaceState;

            history.pushState = function (...args) {
                originalPushState.apply(this, args);
                Logger.debug('页面pushState');
                PageObserver.handleNavigation();
            };

            history.replaceState = function (...args) {
                originalReplaceState.apply(this, args);
                Logger.debug('页面replaceState');
                PageObserver.handleNavigation();
            };

            Logger.debug('页面导航监听已设置');
        },

        /**
         * 处理页面导航
         */
        handleNavigation() {
            Logger.info('检测到页面导航');

            // 清理当前状态
            State.cleanup();

            // 延迟重新初始化
            setTimeout(() => {
                Logger.info('重新初始化脚本');
                this.reinitialize();
            }, 1000);
        },

        /**
         * 重新初始化脚本
         */
        reinitialize() {
            Logger.info('开始重新初始化脚本');

            // 重新初始化视频控制
            VideoController.init();

            // 重新初始化检测规避
            DetectionBypass.init();

            // 重新应用设置
            if (State.currentSpeed !== 1) {
                VideoController.setSpeed(State.currentSpeed);
            }

            if (State.simulationActive) {
                DetectionBypass.startAll();
            }

            Logger.info('脚本重新初始化完成');
        },

        /**
         * 监听网络请求
         */
        setupNetworkListener() {
            // 监听fetch请求
            const originalFetch = window.fetch;
            window.fetch = function (...args) {
                Logger.debug('检测到fetch请求');
                return originalFetch.apply(this, args);
            };

            // 监听XMLHttpRequest
            const originalXHROpen = XMLHttpRequest.prototype.open;
            XMLHttpRequest.prototype.open = function (...args) {
                Logger.debug('检测到XHR请求');
                return originalXHROpen.apply(this, args);
            };

            Logger.debug('网络请求监听已设置');
        },

        /**
         * 获取监听状态
         */
        getStatus() {
            return {
                initialized: this.initialized,
                mutationObserverActive: !!this.mutationObserver,
                videoElementExists: !!State.videoElement
            };
        },

        /**
         * 停止所有监听
         */
        stop() {
            if (this.mutationObserver) {
                this.mutationObserver.disconnect();
                this.mutationObserver = null;
            }
            this.initialized = false;
            Logger.info('页面监听已停止');
        }
    };

    // ========================================
    // 用户界面模块
    // ========================================

    const UI = {
        // 面板元素
        panel: null,

        // 是否显示面板
        isVisible: true,

        // 是否正在拖拽
        isDragging: false,

        // 拖拽偏移
        dragOffset: { x: 0, y: 0 },

        // 状态更新定时器
        statusTimer: null,

        /**
         * 初始化用户界面
         */
        init() {
            Logger.info('初始化用户界面模块');
            this.createPanel();
            this.setupEventListeners();
            this.setupShortcuts();
            this.startStatusUpdate();
        },

        /**
         * 创建控制面板
         */
        createPanel() {
            Logger.debug('创建控制面板');

            // 创建面板容器
            this.panel = document.createElement('div');
            this.panel.id = 'ewt360-helper-panel';
            this.panel.className = 'ewt360-visible'; // 默认显示
            this.panel.innerHTML = this.getPanelHTML();

            // 添加样式
            this.addStyles();

            // 添加到页面
            document.body.appendChild(this.panel);

            // 设置面板位置
            this.setPanelPosition();

            Logger.info('控制面板已创建');
        },

        /**
         * 获取面板HTML
         */
        getPanelHTML() {
            const speedConfig = Config.getSpeedConfig();
            const currentSpeed = State.currentSpeed;
            const isRunning = State.isRunning;
            const simulationActive = State.simulationActive;

            return `
                <div class="ewt360-panel-header">
                    <span class="ewt360-panel-title">E网通助手</span>
                    <div class="ewt360-panel-controls">
                        <button class="ewt360-btn ewt360-btn-minimize" title="最小化">─</button>
                        <button class="ewt360-btn ewt360-btn-close" title="关闭">×</button>
                    </div>
                </div>
                <div class="ewt360-panel-body">
                    <!-- 速度控制区域 -->
                    <div class="ewt360-section">
                        <div class="ewt360-section-title">播放速度</div>
                        <div class="ewt360-speed-control">
                            <button class="ewt360-btn ewt360-btn-speed-down" title="减速">−</button>
                            <span class="ewt360-speed-display">${currentSpeed.toFixed(1)}x</span>
                            <button class="ewt360-btn ewt360-btn-speed-up" title="加速">+</button>
                        </div>
                        <div class="ewt360-speed-slider">
                            <input type="range" class="ewt360-slider"
                                   min="${speedConfig.min}" max="${speedConfig.max}"
                                   step="${speedConfig.step}" value="${currentSpeed}">
                        </div>
                        <div class="ewt360-speed-presets">
                            <button class="ewt360-btn ewt360-btn-preset" data-speed="1">1x</button>
                            <button class="ewt360-btn ewt360-btn-preset" data-speed="2">2x</button>
                            <button class="ewt360-btn ewt360-btn-preset" data-speed="5">5x</button>
                            <button class="ewt360-btn ewt360-btn-preset" data-speed="10">10x</button>
                            <button class="ewt360-btn ewt360-btn-preset" data-speed="50">50x</button>
                        </div>
                    </div>

                    <!-- 检测规避区域 -->
                    <div class="ewt360-section">
                        <div class="ewt360-section-title">检测规避</div>
                        <div class="ewt360-toggle-group">
                            <label class="ewt360-toggle">
                                <input type="checkbox" class="ewt360-toggle-input"
                                       id="ewt360-mouse-toggle" ${simulationActive ? 'checked' : ''}>
                                <span class="ewt360-toggle-label">鼠标模拟</span>
                            </label>
                            <label class="ewt360-toggle">
                                <input type="checkbox" class="ewt360-toggle-input"
                                       id="ewt360-keyboard-toggle" ${simulationActive ? 'checked' : ''}>
                                <span class="ewt360-toggle-label">键盘模拟</span>
                            </label>
                        </div>
                        <button class="ewt360-btn ewt360-btn-simulation-toggle">
                            ${simulationActive ? '停止所有模拟' : '开始所有模拟'}
                        </button>
                    </div>

                    <!-- 状态信息区域 -->
                    <div class="ewt360-section">
                        <div class="ewt360-section-title">状态信息</div>
                        <div class="ewt360-status-info">
                            <div class="ewt360-status-item">
                                <span class="ewt360-status-label">脚本状态:</span>
                                <span class="ewt360-status-value ewt360-status-running">${isRunning ? '运行中' : '已停止'}</span>
                            </div>
                            <div class="ewt360-status-item">
                                <span class="ewt360-status-label">视频状态:</span>
                                <span class="ewt360-status-value ewt360-status-video">${State.videoElement ? '已找到' : '未找到'}</span>
                            </div>
                            <div class="ewt360-status-item">
                                <span class="ewt360-status-label">播放进度:</span>
                                <span class="ewt360-status-value ewt360-status-progress">0%</span>
                            </div>
                        </div>
                    </div>

                    <!-- 操作按钮区域 -->
                    <div class="ewt360-section">
                        <div class="ewt360-btn-group">
                            <button class="ewt360-btn ewt360-btn-start">启动脚本</button>
                            <button class="ewt360-btn ewt360-btn-stop">停止脚本</button>
                            <button class="ewt360-btn ewt360-btn-reset">重置设置</button>
                        </div>
                    </div>

                    <!-- 日志区域 -->
                    <div class="ewt360-section">
                        <div class="ewt360-section-title">运行日志</div>
                        <div class="ewt360-log-container">
                            <div class="ewt360-log-content"></div>
                        </div>
                        <button class="ewt360-btn ewt360-btn-clear-log">清空日志</button>
                    </div>
                </div>
                <div class="ewt360-panel-footer">
                    <span class="ewt360-version">v${SCRIPT_VERSION}</span>
                </div>
            `;
        },

        /**
         * 添加样式
         */
        addStyles() {
            const styles = `
                #ewt360-helper-panel {
                    position: fixed;
                    top: 20px;
                    right: 20px;
                    width: 300px;
                    background: #1a1a2e;
                    border: 1px solid #16213e;
                    border-radius: 8px;
                    box-shadow: 0 4px 20px rgba(0, 0, 0, 0.3);
                    font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
                    font-size: 14px;
                    color: #eee;
                    z-index: 999999;
                    user-select: none;
                    transition: opacity 0.3s ease;
                    display: none;
                }

                #ewt360-helper-panel.ewt360-visible {
                    display: block !important;
                }

                #ewt360-helper-panel.minimized {
                    width: 40px;
                    height: 40px;
                    overflow: hidden;
                    border-radius: 50%;
                    cursor: pointer;
                }

                #ewt360-helper-panel.minimized .ewt360-panel-body,
                #ewt360-helper-panel.minimized .ewt360-panel-footer {
                    display: none;
                }

                #ewt360-helper-panel.minimized .ewt360-panel-header {
                    padding: 8px;
                    justify-content: center;
                }

                #ewt360-helper-panel.minimized .ewt360-panel-title {
                    display: none;
                }

                #ewt360-helper-panel.minimized .ewt360-panel-controls {
                    display: none;
                }

                .ewt360-panel-header {
                    display: flex;
                    justify-content: space-between;
                    align-items: center;
                    padding: 10px 15px;
                    background: #16213e;
                    border-radius: 8px 8px 0 0;
                    cursor: move;
                }

                .ewt360-panel-title {
                    font-weight: bold;
                    font-size: 16px;
                    color: #00d4ff;
                }

                .ewt360-panel-controls {
                    display: flex;
                    gap: 5px;
                }

                .ewt360-btn {
                    background: #0f3460;
                    color: #eee;
                    border: 1px solid #16213e;
                    border-radius: 4px;
                    padding: 5px 10px;
                    cursor: pointer;
                    font-size: 12px;
                    transition: all 0.2s ease;
                }

                .ewt360-btn:hover {
                    background: #1a5276;
                    border-color: #00d4ff;
                }

                .ewt360-btn:active {
                    transform: scale(0.95);
                }

                .ewt360-btn-minimize,
                .ewt360-btn-close {
                    width: 24px;
                    height: 24px;
                    padding: 0;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    font-size: 14px;
                }

                .ewt360-btn-close:hover {
                    background: #e74c3c;
                }

                .ewt360-panel-body {
                    padding: 15px;
                    max-height: 500px;
                    overflow-y: auto;
                }

                .ewt360-section {
                    margin-bottom: 15px;
                    padding-bottom: 15px;
                    border-bottom: 1px solid #16213e;
                }

                .ewt360-section:last-child {
                    margin-bottom: 0;
                    padding-bottom: 0;
                    border-bottom: none;
                }

                .ewt360-section-title {
                    font-weight: bold;
                    margin-bottom: 10px;
                    color: #00d4ff;
                    font-size: 13px;
                    text-transform: uppercase;
                    letter-spacing: 1px;
                }

                .ewt360-speed-control {
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    gap: 15px;
                    margin-bottom: 10px;
                }

                .ewt360-speed-display {
                    font-size: 24px;
                    font-weight: bold;
                    color: #00d4ff;
                    min-width: 80px;
                    text-align: center;
                }

                .ewt360-speed-slider {
                    margin-bottom: 10px;
                }

                .ewt360-slider {
                    width: 100%;
                    height: 6px;
                    -webkit-appearance: none;
                    appearance: none;
                    background: #0f3460;
                    border-radius: 3px;
                    outline: none;
                }

                .ewt360-slider::-webkit-slider-thumb {
                    -webkit-appearance: none;
                    appearance: none;
                    width: 18px;
                    height: 18px;
                    background: #00d4ff;
                    border-radius: 50%;
                    cursor: pointer;
                }

                .ewt360-speed-presets {
                    display: flex;
                    gap: 5px;
                    flex-wrap: wrap;
                }

                .ewt360-btn-preset {
                    flex: 1;
                    min-width: 40px;
                    padding: 5px;
                    font-size: 11px;
                }

                .ewt360-btn-preset.active {
                    background: #00d4ff;
                    color: #1a1a2e;
                }

                .ewt360-toggle-group {
                    display: flex;
                    flex-direction: column;
                    gap: 10px;
                    margin-bottom: 10px;
                }

                .ewt360-toggle {
                    display: flex;
                    align-items: center;
                    gap: 10px;
                    cursor: pointer;
                }

                .ewt360-toggle-input {
                    width: 18px;
                    height: 18px;
                    cursor: pointer;
                }

                .ewt360-toggle-label {
                    font-size: 13px;
                }

                .ewt360-btn-simulation-toggle {
                    width: 100%;
                    padding: 8px;
                }

                .ewt360-status-info {
                    display: flex;
                    flex-direction: column;
                    gap: 8px;
                }

                .ewt360-status-item {
                    display: flex;
                    justify-content: space-between;
                    align-items: center;
                    font-size: 12px;
                }

                .ewt360-status-label {
                    color: #aaa;
                }

                .ewt360-status-value {
                    font-weight: bold;
                }

                .ewt360-status-running {
                    color: #2ecc71;
                }

                .ewt360-status-video {
                    color: #2ecc71;
                }

                .ewt360-status-progress {
                    color: #00d4ff;
                }

                .ewt360-btn-group {
                    display: flex;
                    gap: 5px;
                }

                .ewt360-btn-group .ewt360-btn {
                    flex: 1;
                }

                .ewt360-btn-start {
                    background: #27ae60;
                }

                .ewt360-btn-start:hover {
                    background: #2ecc71;
                }

                .ewt360-btn-stop {
                    background: #e74c3c;
                }

                .ewt360-btn-stop:hover {
                    background: #c0392b;
                }

                .ewt360-log-container {
                    background: #0a0a1a;
                    border: 1px solid #16213e;
                    border-radius: 4px;
                    padding: 10px;
                    height: 120px;
                    overflow-y: auto;
                    font-family: 'Consolas', 'Courier New', monospace;
                    font-size: 11px;
                    line-height: 1.5;
                    margin-bottom: 10px;
                }

                .ewt360-log-entry {
                    padding: 2px 0;
                    border-bottom: 1px solid #16213e;
                }

                .ewt360-log-entry:last-child {
                    border-bottom: none;
                }

                .ewt360-log-time {
                    color: #666;
                    margin-right: 8px;
                }

                .ewt360-log-level {
                    font-weight: bold;
                    margin-right: 8px;
                }

                .ewt360-log-level-DEBUG {
                    color: #95a5a6;
                }

                .ewt360-log-level-INFO {
                    color: #3498db;
                }

                .ewt360-log-level-WARN {
                    color: #f39c12;
                }

                .ewt360-log-level-ERROR {
                    color: #e74c3c;
                }

                .ewt360-log-message {
                    color: #eee;
                }

                .ewt360-btn-clear-log {
                    width: 100%;
                    padding: 5px;
                    font-size: 11px;
                }

                .ewt360-panel-footer {
                    padding: 8px 15px;
                    background: #16213e;
                    border-radius: 0 0 8px 8px;
                    text-align: center;
                }

                .ewt360-version {
                    font-size: 11px;
                    color: #666;
                }
            `;

            GM_addStyle(styles);
        },

        /**
         * 设置面板位置
         */
        setPanelPosition() {
            const uiConfig = Config.getUIConfig();
            const panel = this.panel;

            switch (uiConfig.position) {
                case 'top-left':
                    panel.style.top = '20px';
                    panel.style.left = '20px';
                    panel.style.right = 'auto';
                    panel.style.bottom = 'auto';
                    break;
                case 'top-right':
                    panel.style.top = '20px';
                    panel.style.right = '20px';
                    panel.style.left = 'auto';
                    panel.style.bottom = 'auto';
                    break;
                case 'bottom-left':
                    panel.style.bottom = '20px';
                    panel.style.left = '20px';
                    panel.style.right = 'auto';
                    panel.style.top = 'auto';
                    break;
                case 'bottom-right':
                    panel.style.bottom = '20px';
                    panel.style.right = '20px';
                    panel.style.left = 'auto';
                    panel.style.top = 'auto';
                    break;
            }

            panel.style.opacity = uiConfig.opacity;
        },

        /**
         * 设置事件监听
         */
        setupEventListeners() {
            // 面板拖拽
            this.setupDrag();

            // 速度控制按钮
            this.setupSpeedControls();

            // 检测规避控制
            this.setupSimulationControls();

            // 操作按钮
            this.setupActionButtons();

            // 日志控制
            this.setupLogControls();
        },

        /**
         * 设置拖拽功能
         */
        setupDrag() {
            const header = this.panel.querySelector('.ewt360-panel-header');
            const panel = this.panel;

            header.addEventListener('mousedown', (e) => {
                if (e.target.closest('.ewt360-panel-controls')) {
                    return;
                }

                this.isDragging = true;
                const rect = panel.getBoundingClientRect();
                this.dragOffset.x = e.clientX - rect.left;
                this.dragOffset.y = e.clientY - rect.top;

                panel.style.transition = 'none';
            });

            document.addEventListener('mousemove', (e) => {
                if (!this.isDragging) return;

                const x = e.clientX - this.dragOffset.x;
                const y = e.clientY - this.dragOffset.y;

                panel.style.left = `${x}px`;
                panel.style.top = `${y}px`;
                panel.style.right = 'auto';
                panel.style.bottom = 'auto';
            });

            document.addEventListener('mouseup', () => {
                this.isDragging = false;
                panel.style.transition = 'opacity 0.3s ease';
            });
        },

        /**
         * 设置速度控制
         */
        setupSpeedControls() {
            // 减速按钮
            const speedDownBtn = this.panel.querySelector('.ewt360-btn-speed-down');
            speedDownBtn.addEventListener('click', () => {
                VideoController.speedDown();
                this.updateSpeedDisplay();
            });

            // 加速按钮
            const speedUpBtn = this.panel.querySelector('.ewt360-btn-speed-up');
            speedUpBtn.addEventListener('click', () => {
                VideoController.speedUp();
                this.updateSpeedDisplay();
            });

            // 速度滑块
            const slider = this.panel.querySelector('.ewt360-slider');
            slider.addEventListener('input', (e) => {
                const speed = parseFloat(e.target.value);
                VideoController.setSpeed(speed);
                this.updateSpeedDisplay();
            });

            // 预设按钮
            const presetBtns = this.panel.querySelectorAll('.ewt360-btn-preset');
            presetBtns.forEach(btn => {
                btn.addEventListener('click', () => {
                    const speed = parseFloat(btn.dataset.speed);
                    VideoController.setSpeed(speed);
                    this.updateSpeedDisplay();
                    this.updatePresetButtons(speed);
                });
            });

            // 最小化按钮
            const minimizeBtn = this.panel.querySelector('.ewt360-btn-minimize');
            minimizeBtn.addEventListener('click', () => {
                this.panel.classList.toggle('minimized');
            });

            // 关闭按钮
            const closeBtn = this.panel.querySelector('.ewt360-btn-close');
            closeBtn.addEventListener('click', () => {
                this.hide();
            });

            // 最小化状态点击恢复
            this.panel.addEventListener('click', (e) => {
                if (this.panel.classList.contains('minimized')) {
                    this.panel.classList.remove('minimized');
                }
            });
        },

        /**
         * 设置模拟控制
         */
        setupSimulationControls() {
            // 鼠标模拟开关
            const mouseToggle = this.panel.querySelector('#ewt360-mouse-toggle');
            mouseToggle.addEventListener('change', (e) => {
                if (e.target.checked) {
                    DetectionBypass.startMouseSimulation();
                } else {
                    DetectionBypass.stopMouseSimulation();
                }
            });

            // 键盘模拟开关
            const keyboardToggle = this.panel.querySelector('#ewt360-keyboard-toggle');
            keyboardToggle.addEventListener('change', (e) => {
                if (e.target.checked) {
                    DetectionBypass.startKeyboardSimulation();
                } else {
                    DetectionBypass.stopKeyboardSimulation();
                }
            });

            // 所有模拟开关
            const simulationToggle = this.panel.querySelector('.ewt360-btn-simulation-toggle');
            simulationToggle.addEventListener('click', () => {
                if (State.simulationActive) {
                    DetectionBypass.stopAll();
                    simulationToggle.textContent = '开始所有模拟';
                    mouseToggle.checked = false;
                    keyboardToggle.checked = false;
                } else {
                    DetectionBypass.startAll();
                    simulationToggle.textContent = '停止所有模拟';
                    mouseToggle.checked = true;
                    keyboardToggle.checked = true;
                }
            });
        },

        /**
         * 设置操作按钮
         */
        setupActionButtons() {
            // 启动脚本按钮
            const startBtn = this.panel.querySelector('.ewt360-btn-start');
            startBtn.addEventListener('click', () => {
                this.startScript();
            });

            // 停止脚本按钮
            const stopBtn = this.panel.querySelector('.ewt360-btn-stop');
            stopBtn.addEventListener('click', () => {
                this.stopScript();
            });

            // 重置设置按钮
            const resetBtn = this.panel.querySelector('.ewt360-btn-reset');
            resetBtn.addEventListener('click', () => {
                this.resetSettings();
            });
        },

        /**
         * 设置日志控制
         */
        setupLogControls() {
            // 清空日志按钮
            const clearLogBtn = this.panel.querySelector('.ewt360-btn-clear-log');
            clearLogBtn.addEventListener('click', () => {
                Logger.clearHistory();
                this.clearLogDisplay();
            });
        },

        /**
         * 设置快捷键
         */
        setupShortcuts() {
            const shortcutsConfig = Config.getShortcutsConfig();

            document.addEventListener('keydown', (e) => {
                // 检查快捷键
                for (const [action, shortcut] of Object.entries(shortcutsConfig)) {
                    if (this.matchShortcut(e, shortcut)) {
                        e.preventDefault();
                        this.handleShortcut(action);
                        break;
                    }
                }
            });
        },

        /**
         * 匹配快捷键
         */
        matchShortcut(event, shortcut) {
            return (
                event.ctrlKey === shortcut.ctrl &&
                event.shiftKey === shortcut.shift &&
                event.key === shortcut.key
            );
        },

        /**
         * 处理快捷键
         */
        handleShortcut(action) {
            switch (action) {
                case 'togglePanel':
                    this.toggle();
                    break;
                case 'speedUp':
                    VideoController.speedUp();
                    this.updateSpeedDisplay();
                    break;
                case 'speedDown':
                    VideoController.speedDown();
                    this.updateSpeedDisplay();
                    break;
                case 'resetSpeed':
                    VideoController.resetSpeed();
                    this.updateSpeedDisplay();
                    break;
            }
        },

        /**
         * 启动脚本
         */
        startScript() {
            Logger.info('启动脚本');

            // 初始化视频控制
            VideoController.init();

            // 突破速度限制
            const limitBroken = VideoController.breakSpeedLimit();
            Logger.debug(`速度限制突破结果: ${limitBroken}`);

            // 应用当前速度
            const speedSet = VideoController.setSpeed(State.currentSpeed);
            Logger.debug(`速度设置结果: ${speedSet}`);

            // 启动检测规避
            DetectionBypass.startAll();

            // 设置状态
            State.setRunning(true);

            // 更新UI
            this.updateStatus();
            this.updateSimulationControls(true);

            Logger.info('脚本已启动');
        },

        /**
         * 停止脚本
         */
        stopScript() {
            Logger.info('停止脚本');

            // 停止检测规避
            DetectionBypass.stopAll();

            // 恢复原始速度
            VideoController.restore();

            // 设置状态
            State.setRunning(false);

            // 更新UI
            this.updateStatus();
            this.updateSimulationControls(false);

            Logger.info('脚本已停止');
        },

        /**
         * 重置设置
         */
        resetSettings() {
            Logger.info('重置设置');

            // 停止脚本
            this.stopScript();

            // 重置配置
            Config.reset();

            // 重置速度显示
            this.updateSpeedDisplay();

            // 更新UI
            this.updateStatus();

            Logger.info('设置已重置');
        },

        /**
         * 更新速度显示
         */
        updateSpeedDisplay() {
            const speedDisplay = this.panel.querySelector('.ewt360-speed-display');
            const slider = this.panel.querySelector('.ewt360-slider');

            if (speedDisplay) {
                speedDisplay.textContent = `${State.currentSpeed.toFixed(1)}x`;
            }

            if (slider) {
                slider.value = State.currentSpeed;
            }

            this.updatePresetButtons(State.currentSpeed);
        },

        /**
         * 更新预设按钮状态
         */
        updatePresetButtons(currentSpeed) {
            const presetBtns = this.panel.querySelectorAll('.ewt360-btn-preset');
            presetBtns.forEach(btn => {
                const speed = parseFloat(btn.dataset.speed);
                btn.classList.toggle('active', Math.abs(speed - currentSpeed) < 0.1);
            });
        },

        /**
         * 更新状态显示
         */
        updateStatus() {
            const statusRunning = this.panel.querySelector('.ewt360-status-running');
            const statusVideo = this.panel.querySelector('.ewt360-status-video');
            const statusProgress = this.panel.querySelector('.ewt360-status-progress');

            if (statusRunning) {
                statusRunning.textContent = State.isRunning ? '运行中' : '已停止';
                statusRunning.style.color = State.isRunning ? '#2ecc71' : '#e74c3c';
            }

            if (statusVideo) {
                statusVideo.textContent = State.videoElement ? '已找到' : '未找到';
                statusVideo.style.color = State.videoElement ? '#2ecc71' : '#e74c3c';
            }

            if (statusProgress) {
                const progress = VideoController.getProgress();
                statusProgress.textContent = `${progress.percentage.toFixed(1)}%`;
            }
        },

        /**
         * 更新模拟控制状态
         */
        updateSimulationControls(active) {
            const mouseToggle = this.panel.querySelector('#ewt360-mouse-toggle');
            const keyboardToggle = this.panel.querySelector('#ewt360-keyboard-toggle');
            const simulationToggle = this.panel.querySelector('.ewt360-btn-simulation-toggle');

            if (mouseToggle) mouseToggle.checked = active;
            if (keyboardToggle) keyboardToggle.checked = active;
            if (simulationToggle) {
                simulationToggle.textContent = active ? '停止所有模拟' : '开始所有模拟';
            }
        },

        /**
         * 开始状态更新定时器
         */
        startStatusUpdate() {
            this.statusTimer = setInterval(() => {
                this.updateStatus();
            }, 1000);
        },

        /**
         * 更新日志显示
         */
        updateLog(logEntry) {
            if (!this.panel) return;
            const logContent = this.panel.querySelector('.ewt360-log-content');
            if (!logContent) return;

            const logElement = document.createElement('div');
            logElement.className = 'ewt360-log-entry';
            logElement.innerHTML = `
                <span class="ewt360-log-time">${logEntry.timestamp}</span>
                <span class="ewt360-log-level ewt360-log-level-${logEntry.level}">${logEntry.level}</span>
                <span class="ewt360-log-message">${logEntry.message}</span>
            `;

            logContent.appendChild(logElement);

            // 自动滚动到底部
            const logContainer = this.panel.querySelector('.ewt360-log-container');
            if (logContainer) {
                logContainer.scrollTop = logContainer.scrollHeight;
            }

            // 限制日志数量
            const logEntries = logContent.querySelectorAll('.ewt360-log-entry');
            if (logEntries.length > 50) {
                logEntries[0].remove();
            }
        },

        /**
         * 清空日志显示
         */
        clearLogDisplay() {
            const logContent = this.panel.querySelector('.ewt360-log-content');
            if (logContent) {
                logContent.innerHTML = '';
            }
        },

        /**
         * 显示面板
         */
        show() {
            if (this.panel) {
                this.panel.classList.add('ewt360-visible');
                this.isVisible = true;
                Logger.debug('面板已显示');
            }
        },

        /**
         * 隐藏面板
         */
        hide() {
            if (this.panel) {
                this.panel.classList.remove('ewt360-visible');
                this.isVisible = false;
                Logger.debug('面板已隐藏');
            }
        },

        /**
         * 切换面板显示
         */
        toggle() {
            if (this.isVisible) {
                this.hide();
            } else {
                this.show();
            }
        },

        /**
         * 销毁UI
         */
        destroy() {
            if (this.statusTimer) {
                clearInterval(this.statusTimer);
            }

            if (this.panel) {
                this.panel.remove();
            }

            Logger.info('用户界面已销毁');
        }
    };

    // ========================================
    // 脚本入口
    // ========================================

    /**
     * 脚本主入口
     */
    function main() {
        Logger.info(`${SCRIPT_NAME} v${SCRIPT_VERSION} 开始加载`);

        // 检查是否在目标页面
        if (!Utils.isTargetPage()) {
            Logger.info('不在目标页面，脚本不执行');
            return;
        }

        Logger.info('检测到升学e网通页面，开始初始化');

        // 初始化配置
        Config.init();

        // 初始化状态
        State.init();

        // 初始化视频控制模块
        VideoController.init();

        // 初始化检测规避模块
        DetectionBypass.init();

        // 初始化页面监听模块
        PageObserver.init();

        // 初始化用户界面模块
        UI.init();

        // 注册油猴菜单命令
        registerMenuCommands();

        // 设置页面卸载时的清理
        setupCleanup();

        Logger.info('所有模块初始化完成');
        Logger.info('脚本已准备就绪，等待用户操作');
    }

    /**
     * 注册油猴菜单命令
     */
    function registerMenuCommands() {
        GM_registerMenuCommand('显示/隐藏控制面板', () => {
            UI.toggle();
        });

        GM_registerMenuCommand('启动脚本', () => {
            UI.startScript();
        });

        GM_registerMenuCommand('停止脚本', () => {
            UI.stopScript();
        });

        GM_registerMenuCommand('重置配置', () => {
            UI.resetSettings();
        });

        GM_registerMenuCommand('查看日志', () => {
            const logs = Logger.getHistory(20);
            console.log('最近日志:', logs);
        });
    }

    /**
     * 设置页面卸载时的清理
     */
    function setupCleanup() {
        // 页面卸载时清理资源
        window.addEventListener('beforeunload', () => {
            Logger.info('页面卸载，清理资源');
            State.cleanup();
            DetectionBypass.restore();
            PageObserver.stop();
            UI.destroy();
        });

        // 页面隐藏时暂停模拟
        document.addEventListener('visibilitychange', () => {
            if (document.hidden) {
                Logger.debug('页面隐藏，暂停模拟');
                if (State.simulationActive) {
                    DetectionBypass.stopAll();
                }
            } else {
                Logger.debug('页面显示，恢复模拟');
                if (State.isRunning && State.simulationActive) {
                    DetectionBypass.startAll();
                }
            }
        });
    }

    // 启动脚本 - 等待DOM准备好
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => main());
    } else {
        main();
    }

})();
