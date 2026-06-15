/* METADATA
{
    "name": "chem_skill",
    "version": "1.0.0",
    "icon": "🧪",
    "display_name": {
        "zh": "化学结构查询器",
        "en": "ChemStructure Query"
    },
    "description": {
        "zh": "通过 PubChem API 查询化合物的结构式、分子式、SMILES 等信息，自动下载结构式 PNG 图片。支持单查和批量查询，自带缓存。",
        "en": "Query chemical compound structures via PubChem API. Get molecular formula, SMILES, IUPAC name, and download structure images. Supports batch query with cache."
    },
    "category": "Science",
    "enabledByDefault": true,
    "tools": [
        {
            "name": "query",
            "description": { "zh": "查询一个或多个化合物的结构信息，自动下载结构图", "en": "Query one or more chemical compounds and download structure images." },
            "parameters": [
                {
                    "name": "compounds",
                    "description": { "zh": "化合物名称列表，用逗号或空格分隔。支持英文名、CAS号。例如 '1-bromonaphthalene,aspirin,caffeine' 或 '90-11-9,50-78-2'", "en": "Compound names separated by commas. Supports English names and CAS numbers. e.g. '1-bromonaphthalene,aspirin,caffeine'" },
                    "type": "string",
                    "required": true
                }
            ]
        },
        {
            "name": "list_cache",
            "description": { "zh": "查看已查询过的化合物列表及图片状态", "en": "List all queried compounds and their image status." },
            "parameters": []
        },
        {
            "name": "clear_cache",
            "description": { "zh": "清空所有缓存的化合物数据和结构图", "en": "Clear all cached compound data and structure images." },
            "parameters": []
        }
    ]
}*/
(function () {
    const OUT_DIR = '/sdcard/Download/chem_structures/';
    const CACHE_FILE = '/sdcard/Download/chem_structures/_cache.json';
    const PUBCHEM_BASE = 'https://pubchem.ncbi.nlm.nih.gov/rest/pug';
    const UA = 'ChemSkill/2.1 (Operit)';

    // ====== 工具函数 ======
    function ensureDir(path) {
        const parts = path.split('/').filter(p => p.length > 0);
        let current = '';
        for (const part of parts) {
            current += '/' + part;
            try { fileSystem.mkdir(current); } catch (e) { /* 已存在 */ }
        }
    }

    function readJSON(path) {
        try {
            const content = fileSystem.readTextFile(path);
            return JSON.parse(content);
        } catch (e) {
            return {};
        }
    }

    function writeJSON(path, data) {
        try {
            const content = JSON.stringify(data, null, 2);
            fileSystem.writeTextFile(path, content);
        } catch (e) {
            console.warn('缓存写入失败:', e.message);
        }
    }

    function safeFilename(name) {
        return String(name).replace(/[^a-zA-Z0-9\-_]/g, '_');
    }

    // ====== PubChem HTTP 请求 ======
    async function pubchemGet(urlPath, timeoutMs) {
        const client = OkHttp.newBuilder()
            .connectTimeout(timeoutMs || 20000)
            .readTimeout(timeoutMs || 20000)
            .build();
        try {
            const resp = await client.get(PUBCHEM_BASE + urlPath, {
                'User-Agent': UA
            });
            return resp;
        } catch (e) {
            return { error: '网络错误: ' + e.message };
        }
    }

    async function getCID(name) {
        const resp = await pubchemGet('/compound/name/' + encodeURIComponent(name) + '/cids/JSON');
        if (resp.error) return { cid: null, err: resp.error };
        if (!resp.isSuccessful || !resp.isSuccessful()) {
            if (resp.statusCode === 404) return { cid: null, err: 'PubChem中未找到该化合物' };
            return { cid: null, err: 'HTTP ' + (resp.statusCode || '?') };
        }
        try {
            const data = resp.json();
            const cid = data.IdentifierList.CID[0];
            return { cid, err: null };
        } catch (e) {
            return { cid: null, err: '解析返回数据失败: ' + e.message };
        }
    }

    async function getProps(cid) {
        const propsPath = '/compound/cid/' + cid + '/property/' +
            'MolecularFormula,MolecularWeight,IUPACName,SMILES,InChIKey,' +
            'XLogP,ExactMass,HBondDonorCount,HBondAcceptorCount,' +
            'RotatableBondCount,TPSA,Complexity/JSON';
        const resp = await pubchemGet(propsPath, 15000);
        if (resp.error) return { props: null, err: resp.error };
        if (!resp.isSuccessful || !resp.isSuccessful()) {
            return { props: null, err: 'HTTP ' + (resp.statusCode || '?') };
        }
        try {
            const data = resp.json();
            const props = data.PropertyTable.Properties[0];
            return { props, err: null };
        } catch (e) {
            return { props: null, err: '解析属性失败: ' + e.message };
        }
    }

    async function downloadStructurePNG(cid, savePath) {
        const resp = await pubchemGet('/compound/cid/' + cid + '/PNG', 20000);
        if (resp.error) return false;
        if (!resp.isSuccessful || !resp.isSuccessful()) return false;
        try {
            const bytes = resp.body;
            fileSystem.writeBinaryFile(savePath, bytes);
            return true;
        } catch (e) {
            console.warn('图片保存失败:', e.message);
            return false;
        }
    }

    // ====== 单化合物查询 ======
    async function querySingle(name) {
        let lines = [];
        lines.push('📌 ' + name);

        // 查缓存
        const cache = readJSON(CACHE_FILE);
        if (cache[name]) {
            const entry = cache[name];
            if (entry.filepath) {
                try {
                    const stat = fileSystem.stat(entry.filepath);
                    if (stat && stat.size > 0) {
                        lines.push('  📦 [缓存命中]');
                        if (entry.props) {
                            const p = entry.props;
                            lines.push('  🗿 CID: ' + entry.cid);
                            lines.push('  📋 分子式: ' + (p.MolecularFormula || '?') + '   ⚖️  MW: ' + (p.MolecularWeight || '?'));
                            if (p.IUPACName) lines.push('  🏷️ IUPAC: ' + p.IUPACName);
                            if (p.SMILES) lines.push('  🧬 SMILES: ' + p.SMILES);
                            if (p.InChIKey) lines.push('  🔑 InChIKey: ' + p.InChIKey);
                            lines.push('  📊 LogP:' + (p.XLogP || '?') + '  H-供体:' + (p.HBD || p.HBondDonorCount || '?') + '  H-受体:' + (p.HBA || p.HBondAcceptorCount || '?') + '  TPSA:' + (p.TPSA || '?') + 'Å²');
                            lines.push('  🖼️  图片: ' + entry.filepath.split('/').pop() + ' (' + stat.size + ' bytes)');
                        }
                        return lines.join('\n');
                    }
                } catch (e) { /* 文件不存在，重新查 */ }
            }
        }

        lines.push('  🔍 查询中...');

        const { cid, err: cidErr } = await getCID(name);
        if (cidErr) {
            lines.push('  ❌ ' + cidErr);
            return lines.join('\n');
        }
        lines.push('  🗿 CID: ' + cid);

        const { props, err: propsErr } = await getProps(cid);
        if (propsErr) {
            lines.push('  ❌ ' + propsErr);
            return lines.join('\n');
        }
        if (!props) {
            lines.push('  ❌ 返回数据为空');
            return lines.join('\n');
        }

        const mf = props.MolecularFormula || 'UNKNOWN';
        const safe = safeFilename(name);
        const fname = safe + '_' + mf + '.png';
        const fpath = OUT_DIR + fname;

        ensureDir(OUT_DIR);
        const ok = await downloadStructurePNG(cid, fpath);

        lines.push('  📋 分子式: ' + (mf) + '   ⚖️  MW: ' + (props.MolecularWeight || '?'));
        if (props.IUPACName) lines.push('  🏷️ IUPAC: ' + props.IUPACName);
        if (props.SMILES) lines.push('  🧬 SMILES: ' + props.SMILES);
        if (props.InChIKey) lines.push('  🔑 InChIKey: ' + props.InChIKey);
        lines.push('  📊 LogP:' + (props.XLogP || '?') + '  H-供体:' + (props.HBondDonorCount || '?') + '  H-受体:' + (props.HBondAcceptorCount || '?') + '  TPSA:' + (props.TPSA || '?') + 'Å²');

        if (ok) {
            try {
                const stat = fileSystem.stat(fpath);
                lines.push('  🖼️  图片: ' + fname + ' (' + stat.size + ' bytes)');
            } catch (e) {
                lines.push('  🖼️  图片: ' + fname);
            }
        } else {
            lines.push('  ⚠️ 图片下载失败(可能限速)');
        }

        // 写缓存
        const newCache = readJSON(CACHE_FILE);
        newCache[name] = {
            cid: cid,
            props: props,
            filepath: ok ? fpath : '',
            has_img: ok,
            time: new Date().toISOString().replace('T', ' ').slice(0, 19)
        };
        writeJSON(CACHE_FILE, newCache);

        return lines.join('\n');
    }

    // ====== 工具函数实现 ======
    async function tool_query(params) {
        const input = (params.compounds || '').trim();
        if (!input) {
            complete({ success: false, message: '请提供至少一个化合物名称' });
            return;
        }

        // 支持逗号或空格分隔
        const names = input.split(/[,，\s]+/).filter(n => n.length > 0);
        if (names.length === 0) {
            complete({ success: false, message: '未识别到有效的化合物名称' });
            return;
        }

        let results = [];
        let okCount = 0;

        for (let i = 0; i < names.length; i++) {
            const name = names[i];
            results.push('\n[' + (i + 1) + '/' + names.length + '] ' + '='.repeat(40));
            const result = await querySingle(name);
            results.push(result);
            if (!result.includes('❌')) okCount++;
        }

        const summary = '\n' + '='.repeat(50) +
            '\n✅ 成功 ' + okCount + '/' + names.length +
            '\n📁 图片目录: ' + OUT_DIR +
            '\n' + '='.repeat(50);

        complete({
            success: true,
            message: '查询完成',
            data: results.join('\n') + '\n' + summary
        });
    }

    async function tool_list_cache() {
        const cache = readJSON(CACHE_FILE);
        const entries = Object.entries(cache);
        if (entries.length === 0) {
            complete({ success: true, message: '📭 缓存为空' });
            return;
        }

        let withImg = 0;
        let lines = [];
        lines.push('📦 共 ' + entries.length + ' 个化合物:\n');
        lines.push('─'.repeat(60));
        lines.push('  化合物                     分子式          状态');
        lines.push('─'.repeat(60));

        for (const [name, entry] of entries.sort()) {
            const mf = (entry.props && entry.props.MolecularFormula) || '?';
            let status;
            if (entry.filepath) {
                try {
                    const stat = fileSystem.stat(entry.filepath);
                    if (stat && stat.size > 0) {
                        status = '✅ 有图';
                        withImg++;
                    } else {
                        status = '⚠️ 空文件';
                    }
                } catch (e) {
                    status = '❌ 文件丢失';
                }
            } else {
                status = '❌ 无图';
            }
            lines.push('  ' + name.padEnd(27) + (mf + '').padEnd(13) + status);
        }
        lines.push('─'.repeat(60));
        lines.push('\n🖼️  有图: ' + withImg + '/' + entries.length);
        lines.push('📁 ' + OUT_DIR);

        complete({ success: true, message: lines.join('\n') });
    }

    async function tool_clear_cache() {
        const cache = readJSON(CACHE_FILE);
        let deleted = 0;
        for (const entry of Object.values(cache)) {
            if (entry.filepath) {
                try {
                    fileSystem.delete(entry.filepath);
                    deleted++;
                } catch (e) { /* 文件可能已不存在 */ }
            }
        }
        try { fileSystem.delete(CACHE_FILE); } catch (e) { /* 可能不存在 */ }
        complete({ success: true, message: '🧹 已清空 ' + deleted + ' 张图片 + 缓存' });
    }

    // ====== 测试入口 ======
    async function main() {
        console.log('🧪 ChemSkill Test\n');
        const r1 = await querySingle('aspirin');
        console.log(r1);
        console.log('\n---\n');
        const r2 = await querySingle('caffeine');
        console.log(r2);
    }

    // ====== 导出 ======
    exports.query = tool_query;
    exports.list_cache = tool_list_cache;
    exports.clear_cache = tool_clear_cache;
    exports.main = main;
})();