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
exports.convertWebpToPng = convertWebpToPng;
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
const WEBP_FMT = '4';
const PNG_FMT = '0';
/**
 * 抖音/微信小游戏的文件白名单不含 .webp，运行时 fs.access 直接报
 * "file xxx.webp does not exist!"，即使文件确实在包里。
 *
 * 规避方式：把压缩纹理改名成 .png（内容仍是 WebP 编码，引擎按内容解码），
 * 同时把 import 描述里的 fmt 从 4（webp）改成 0（png）。
 * 只改文件名是不够的：引擎是按 fmt 决定请求哪个后缀的。
 */
function convertWebpToPng(buildDir) {
    const stats = { renamed: 0, patched: 0, missingImport: [], warnings: [] };
    if (!buildDir || !fs.existsSync(buildDir)) {
        stats.warnings.push(`构建目录不存在: ${buildDir}`);
        return stats;
    }
    // 递归收集所有 webp；Cocos 压缩纹理统一放在 bundle 的 native/ 目录下
    const webpFiles = [];
    const walk = (dir) => {
        let entries;
        try {
            entries = fs.readdirSync(dir, { withFileTypes: true });
        }
        catch (e) {
            stats.warnings.push(`无法读取目录 ${dir}: ${e?.message}`);
            return;
        }
        for (const entry of entries) {
            const full = path.join(dir, entry.name);
            if (entry.isDirectory()) {
                walk(full);
            }
            else if (entry.isFile() && entry.name.toLowerCase().endsWith('.webp')) {
                webpFiles.push(full);
            }
        }
    };
    walk(buildDir);
    for (const webpFile of webpFiles) {
        const rel = path.relative(buildDir, webpFile).replace(/\\/g, '/');
        // 只处理 bundle/native/ 下的压缩纹理，避免误伤其它 webp 资源。
        // native 下还有一层 uuid 前两位的分片目录，所以按路径段判断而不只看父目录名。
        if (!rel.split('/').includes('native')) {
            stats.warnings.push(`跳过非 native 目录的 webp: ${rel}`);
            continue;
        }
        const pngFile = webpFile.slice(0, -'.webp'.length) + '.png';
        if (fs.existsSync(pngFile)) {
            stats.warnings.push(`同名 png 已存在，跳过重命名: ${path.relative(buildDir, pngFile).replace(/\\/g, '/')}`);
            continue;
        }
        try {
            fs.renameSync(webpFile, pngFile);
            stats.renamed++;
        }
        catch (e) {
            stats.warnings.push(`重命名失败 ${rel}: ${e?.message}`);
            continue;
        }
        // import 描述：{bundle}/import/{uuid前2位}/{uuid}.{hash}.json
        // 文件名第一段就是原始 uuid；同目录还可能有 @{hash} 的 SpriteFrame 描述，它没有 fmt 字段。
        const uuid = path.basename(webpFile).split('.')[0];
        // {bundle}/native/{uuid前2位}/{uuid}.{md5}.webp -> {bundle}
        const bundleRoot = path.dirname(path.dirname(path.dirname(webpFile)));
        const importDir = path.join(bundleRoot, 'import', uuid.slice(0, 2));
        if (!fs.existsSync(importDir)) {
            stats.missingImport.push(rel);
            continue;
        }
        let found = false;
        for (const name of fs.readdirSync(importDir)) {
            if (!name.startsWith(uuid) || !name.endsWith('.json'))
                continue;
            const importFile = path.join(importDir, name);
            let text;
            try {
                text = fs.readFileSync(importFile, 'utf8');
            }
            catch (e) {
                stats.warnings.push(`读取 import 失败 ${path.relative(buildDir, importFile).replace(/\\/g, '/')}: ${e?.message}`);
                continue;
            }
            // 只改 "fmt":"4" -> "fmt":"0"。用函数替换而非 '$10$2'：
            // 后者会被 replace 解析成第 10 个捕获组，得到空字符串。
            const patched = text.replace(/("fmt"\s*:\s*")4(")/g, (_m, before, after) => before + PNG_FMT + after);
            if (patched === text)
                continue;
            try {
                fs.writeFileSync(importFile, patched, 'utf8');
                stats.patched++;
                found = true;
            }
            catch (e) {
                stats.warnings.push(`写入 import 失败 ${path.relative(buildDir, importFile).replace(/\\/g, '/')}: ${e?.message}`);
            }
        }
        if (!found) {
            stats.missingImport.push(rel);
        }
    }
    return stats;
}
