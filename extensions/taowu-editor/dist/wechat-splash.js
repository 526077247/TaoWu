"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.dedupeWechatSplash = dedupeWechatSplash;
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
const crypto_1 = require("crypto");
// 微信由 first-screen 绘制独立背景。仅处理已确认的 Creator 模板，模板变更时保留内嵌图。
function dedupeWechatSplash(dir, settingsPath) {
    if (!settingsPath || !fs.existsSync(settingsPath))
        return 0;
    const original = fs.readFileSync(settingsPath);
    const settings = JSON.parse(original.toString('utf8'));
    const splash = settings.splashScreen;
    const bg = splash?.background;
    const prefix = 'data:image/png;base64,';
    if (settings.engine?.platform !== 'wechatgame' || splash?.totalTime !== 0
        || bg?.type !== 'custom' || typeof bg.base64 !== 'string'
        || !bg.base64.startsWith(prefix))
        return 0;
    const image = path.join(dir, 'background.png');
    const script = path.join(dir, 'first-screen.js');
    if (!fs.existsSync(image) || !fs.existsSync(script))
        return 0;
    const source = fs.readFileSync(script, 'utf8');
    if (!/^\s*let useCustomBg = true;/m.test(source)
        || !/^\s*let bgName = 'background\.png';/m.test(source)
        || !/^\s*useCustomBg && loadBackground\(bgName\)/m.test(source))
        return 0;
    const png = fs.readFileSync(image);
    if (png.toString('hex', 0, 8) !== '89504e470d0a1a0a'
        || bg.base64 !== prefix + png.toString('base64'))
        return 0;
    delete bg.base64;
    const output = Buffer.from(JSON.stringify(settings));
    // 同目录写完再替换，避免写入失败留下截断的 settings.json。
    const tmp = settingsPath + '.' + (0, crypto_1.randomBytes)(8).toString('hex') + '.tmp';
    try {
        fs.writeFileSync(tmp, output);
        fs.renameSync(tmp, settingsPath);
    }
    finally {
        if (fs.existsSync(tmp))
            fs.unlinkSync(tmp);
    }
    return original.length - output.length;
}
