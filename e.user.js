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
