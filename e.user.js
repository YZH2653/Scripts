// ==UserScript==
// @name         升学e网通快速刷课脚本
// @namespace    https://github.com/ewt360-helper
// @version      1.0.0
// @description  快速完成升学e网通网课，支持50倍速播放和检测规避
// @author       EWT360 Helper
// @match        https://www.ewt360.com/*
// @match        https://ewt360.com/*
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_addStyle
// @grant        GM_log
// @grant        GM_registerMenuCommand
// @run-at       document-end
// @license      MIT
// ==/UserScript==

(function () {
    'use strict';

    // ========================================
    // 常量定义
    // ========================================

    const SCRIPT_NAME = '升学e网通快速刷课脚本';
    const SCRIPT_VERSION = '1.0.0';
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
            return window.location.hostname.includes('ewt360.com');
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

            // 尝试所有选择器
            for (const selector of this.selectors) {
                const video = document.querySelector(selector);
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
            const searchInterval = setInterval(() => {
                for (const selector of this.selectors) {
                    const video = document.querySelector(selector);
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
                // 方法1: 直接修改playbackRate属性
                const originalDescriptor = Object.getOwnPropertyDescriptor(
                    HTMLMediaElement.prototype, 'playbackRate'
                );

                if (originalDescriptor) {
                    Object.defineProperty(video, 'playbackRate', {
                        get: function () {
                            return originalDescriptor.get.call(this);
                        },
                        set: function (value) {
                            // 移除速度限制
                            originalDescriptor.set.call(this, value);
                            Logger.debug(`设置播放速率: ${value}x`);
                        },
                        configurable: true
                    });
                }

                // 方法2: 覆盖网站的速度限制函数
                this.overrideSiteSpeedLimit();

                this.limitBroken = true;
                Logger.info('速度限制突破成功');
                return true;

            } catch (e) {
                Logger.error('突破速度限制失败', e);
                return false;
            }
        },

        /**
         * 覆盖网站的速度限制
         */
        overrideSiteSpeedLimit() {
            // 尝试覆盖常见的速度限制实现
            try {
                // 覆盖可能的速度限制函数
                if (window.player && typeof window.player.setSpeed === 'function') {
                    const originalSetSpeed = window.player.setSpeed;
                    window.player.setSpeed = function (speed) {
                        Logger.debug(`绕过速度限制: ${speed}x`);
                        return originalSetSpeed.call(this, speed);
                    };
                }

                // 覆盖可能的速率检查
                if (window.checkSpeed) {
                    window.checkSpeed = function () {
                        return true;
                    };
                }

                Logger.debug('网站速度限制函数已覆盖');
            } catch (e) {
                Logger.debug('覆盖网站速度限制时出错（可能是正常的）', e);
            }
        },

        /**
         * 设置播放速度
         */
        setSpeed(speed) {
            const video = State.videoElement;
            if (!video) {
                Logger.error('无法设置速度：视频元素不存在');
                return false;
            }

            // 确保已突破限制
            if (!this.limitBroken) {
                this.breakSpeedLimit();
            }

            // 限制速度范围
            const speedConfig = Config.getSpeedConfig();
            const clampedSpeed = Math.max(speedConfig.min, Math.min(speedConfig.max, speed));

            try {
                video.playbackRate = clampedSpeed;
                State.setSpeed(clampedSpeed);
                Logger.info(`播放速度已设置: ${clampedSpeed}x`);
                return true;
            } catch (e) {
                Logger.error('设置播放速度失败', e);
                return false;
            }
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
            this.bypassVisibilityCheck();
            this.bypassFocusCheck();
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
                // 生成随机位置（在视口范围内）
                const viewportWidth = window.innerWidth;
                const viewportHeight = window.innerHeight;

                // 随机移动距离（10-100像素）
                const deltaX = Utils.random(-100, 100);
                const deltaY = Utils.random(-100, 100);

                // 计算新位置（保持在视口内）
                const newX = Math.max(0, Math.min(viewportWidth, this.lastMouseX + deltaX));
                const newY = Math.max(0, Math.min(viewportHeight, this.lastMouseY + deltaY));

                // 创建鼠标移动事件
                const mouseEvent = new MouseEvent('mousemove', {
                    bubbles: true,
                    cancelable: true,
                    view: window,
                    clientX: newX,
                    clientY: newY,
                    screenX: newX + window.screenX,
                    screenY: newY + window.screenY,
                    movementX: deltaX,
                    movementY: deltaY
                });

                // 分发事件到document
                document.dispatchEvent(mouseEvent);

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
                document.dispatchEvent(keyDownEvent);
                setTimeout(() => {
                    document.dispatchEvent(keyUpEvent);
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

        // 注册油猴菜单命令
        registerMenuCommands();

        Logger.info('脚本基础模块初始化完成');
        Logger.info('等待页面完全加载后开始执行功能');
    }

    /**
     * 注册油猴菜单命令
     */
    function registerMenuCommands() {
        GM_registerMenuCommand('显示/隐藏控制面板', () => {
            if (typeof UI !== 'undefined' && UI.toggle) {
                UI.toggle();
            }
        });

        GM_registerMenuCommand('重置配置', () => {
            Config.reset();
            Logger.info('配置已重置');
        });

        GM_registerMenuCommand('查看日志', () => {
            const logs = Logger.getHistory(20);
            console.log('最近日志:', logs);
        });
    }

    // 启动脚本
    main();

})();
