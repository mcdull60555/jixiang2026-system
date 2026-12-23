/* 基翔學習通：冒險模式（目前只給老師試玩，學生看不到；試玩操作只留在畫面上，不寫進資料庫） */
(function () {
    // [解鎖等級, 代號, 名稱, 價格(P), 攻擊加成%]　要跟資料庫 private.game_gear_list 一致
    const GEAR = [[1, "shoes", "鞋子", 300, 2], [2, "weapon", "武器", 1300, 6], [3, "top", "上衣", 300, 2], [4, "pants", "下身", 300, 2], [5, "hat", "帽子", 300, 2], [6, "gloves", "手套", 600, 3], [7, "cape", "披風", 600, 3], [15, "face", "臉飾", 1000, 5]];
    const gearAtk = own => GEAR.filter(g => own.includes(g[1])).reduce((n, g) => n + g[4], 0);
    const JOBS = [["sword", "劍士", "近戰物理坦克與輸出，血高防厚。"],
        ["support", "服事", "團隊核心治療與輔助，提供補血與增益狀態。"],
        ["mage", "魔法師", "遠程屬性魔法輸出，擅長大範圍法術轟炸，群體刷怪效率極快。"],
        ["thief", "盜賊", "高攻速、高迴避的近戰刺客型角色，主打單體連擊與暴擊爆發。"],
        ["archer", "弓箭手", "遠程物理輸出，射程遠、攻速快。"]];
    const art = (n, cls) => `<img src="assets/game/${n}.png?v=3" alt="" class="${cls}">`;
    const MONSTERS = ["小青龍", "獨眼泡泡", "紅帽菇菇", "藍海章魚", "青苔石巨人", "火尾狐", "企鵝王", "魔法幽靈",
        "紅蟹騎士", "河豚球球", "珊瑚海龜", "圍巾雪人", "小白熊", "雪鴞博士", "紫翼蝙蝠", "南瓜怪"];
    // 主題：[名稱, 集滿稱號, 怪物編號]。打王順序照這裡排，一個主題約打 4 週
    const THEMES = [
        ["🌲 森林冒險", "森林守護者", [2, 4, 5, 0]],
        ["🌊 海洋祕境", "海洋探險家", [3, 8, 9, 10]],
        ["❄️ 冰雪王國", "冰雪勇士", [6, 11, 12, 13]],
        ["🌙 暗夜城堡", "暗夜獵人", [1, 14, 15, 7]]
    ];
    const ORDER = THEMES.flatMap(t => t[2]);
    const PRIZES = [[3, "prize-star", "見習勇者", "星星徽章"], [6, "prize-mask", "怪物獵人", "神祕面具"], [10, "prize-cape", "傳說英雄", "黃金披風"]];
    const chestCoins = n => (n >= 3 ? 200 : 0) + (n >= 6 ? 400 : 0) + (n >= 10 ? 800 : 0);   // 要跟資料庫 private.game_coins 一致
    const NEED = 20, WEEK_MAX = 10;   // 20 片開一隻；碎片按那週完成率給，全部完成 10 片
    const shardsOf = c => c && c.shards != null ? c.shards : c && c.total ? Math.round(WEEK_MAX * c.done / c.total) : 0;
    const MULTS = [[15, 1.3], [10, 1.2], [5, 1.1]];   // 要跟 sql/phase_s_balance.sql 的 game_mult 一致
    const monsterOf = week => ORDER[Math.floor(Date.parse(week) / 6048e5) % ORDER.length];
    let lastKey = "", lastAt = 0, busy = false, openSid = null, panel = "";   // panel＝角色視窗目前展開的區塊；openSid＝目前打開角色視窗的學生

    // 角色內容放在彈出視窗，點學生端頭像才打開
    function showPanel(box) {
        const on = !!openSid && openSid === loggedInStudentId;
        box.classList.toggle("hidden", !on);
        document.body.style.overflow = on ? "hidden" : "";
    }
    // 頭像只顯示等級；遊戲入口「每週討伐」放在上週 KPI 卡右邊
    function setAvatar(box, d) {
        const av = document.getElementById("studentAvatarContainer");
        const last = document.getElementById("studentKpiLastCard");
        let tag = document.getElementById("gameAvatarTag"), btn = document.getElementById("gameEntry");
        if (!d) {
            if (tag) tag.remove();
            if (btn) { btn.parentElement.style.gridTemplateColumns = ""; btn.remove(); }
            openSid = null; showPanel(box); return;
        }
        if (av) {
            if (!tag) {
                tag = document.createElement("div");
                tag.id = "gameAvatarTag";
                tag.className = "absolute -bottom-2 left-1/2 -translate-x-1/2 whitespace-nowrap bg-amber-400 text-slate-900 text-[10px] font-black rounded-full px-1.5 shadow";
                av.parentElement.appendChild(tag);
            }
            tag.textContent = `Lv.${d.level}`;
        }
        if (!last) return;
        if (!btn) {
            btn = document.createElement("button");
            btn.type = "button";
            btn.id = "gameEntry";
            btn.className = "relative w-16 sm:w-28 rounded-xl border-2 border-rose-300 bg-gradient-to-b from-rose-500 to-orange-500 text-white shadow-sm active:scale-95";
            last.after(btn);
        }
        btn.parentElement.style.gridTemplateColumns = "minmax(0,1fr) minmax(0,1fr) auto";
        btn.innerHTML = `<span class="block text-2xl leading-none">⚔️</span><span class="block mt-1 text-xs font-black leading-tight">每週<br class="sm:hidden">討伐</span>${d.weeks.some(w => w.canClaim) ? `<span class="absolute -top-1 -right-1 text-base">🎁</span>` : ""}`;
        btn.onclick = () => { panel = ""; openSid = loggedInStudentId; showPanel(box); window.renderGameCard_(true); };
    }
    // 登出或換人時把視窗收掉
    setInterval(() => {
        const top = document.getElementById("topupCard");
        if (top && !isTeacherLoggedIn) top.remove();
        const box = document.getElementById("gameCard");
        if (box && openSid && openSid !== loggedInStudentId) { openSid = null; showPanel(box); }
    }, 1000);

    window.renderGameCard_ = async function (force) {
        const box = document.getElementById("gameCard");
        const sid = loggedInStudentId;
        if (!box) return;
        if (!isTeacherLoggedIn) { setAvatar(box, null); return; }   // 學生端不顯示
        if (!sid || busy) return;
        const cls = currentViewClass_() || (window.appData.tasks.find(t => t.studentId === sid) || {}).classId;
        if (!cls) { setAvatar(box, null); return; }
        const key = sid + cls + window.appData.tasks.filter(t => t.studentId === sid).map(t => t.id + t.teacherStatus + t.studentChecked).join();
        if (!force && key === lastKey && Date.now() - lastAt < 60000) return;
        busy = true;
        const { data, error } = await sb.rpc("game_state", { p_student_id: sid, p_class: cls });
        busy = false;
        if (sid !== loggedInStudentId) return;
        if (error) { setAvatar(box, null); console.warn("game_state", error.message); return; }
        lastKey = key; lastAt = Date.now();
        draw(box, cls, data);
    };

    const trials = {};   // 老師試玩紀錄：重新整理就清掉

    function draw(box, cls, real) {
        const sid = loggedInStudentId;
        const t = trials[sid] || (trials[sid] = { look: null, job: null, cards: [], gear: [], wallet: { balance: 10000, look: 0, job: 0 } });
        const d = Object.assign({}, real, { wallet: isTeacherLoggedIn ? t.wallet : real.wallet, look: t.look || real.look, job: t.job || real.job, cards: (real.cards || []).concat(t.cards), trophies: real.trophies + t.cards.length });
        const need = l => 100 * (l - 1) + 25 * (l - 1) * (l - 2);
        if (isTeacherLoggedIn && (t.boost || (t.job && !real.job && real.level >= 10))) {   // 試玩：模擬 Lv.10 與轉職後用溢出經驗升級
            const xp = t.boost ? Math.max(real.xp || 0, 3400) : real.xp;
            const up = Math.floor((Math.sqrt(5625 + 100 * xp) - 75) / 50) + 1;
            d.level = d.job ? up : Math.min(up, 10);
            d.xpInto = xp - need(d.level); d.xpNeed = need(d.level + 1) - need(d.level);
        }
        const into = () => Math.min(Math.round(d.xpInto / d.xpNeed * 100), 100), locked = d.overdue.length > 0;
        const own = (real.gear || []).concat(isTeacherLoggedIn ? t.gear : []);
        // 試玩多給 3000 P；試開寶箱的碎片 × 10 也算進去
        const coins = isTeacherLoggedIn ? (real.coins || 0) + 3000 + chestCoins(d.trophies) - chestCoins(real.trophies) + t.cards.reduce((n, c) => n + shardsOf(c) * 10, 0) - GEAR.filter(g => t.gear.includes(g[1])).reduce((n, g) => n + g[3], 0) : (real.coins || 0);
        const gear = GEAR.map(([lv, key, name, price, atk]) => {
            const has = own.includes(key), open = d.level >= lv, can = !has && open && coins >= price;
            return `<div class="text-center rounded-lg border p-1 ${has ? "border-amber-400 bg-amber-50" : "border-slate-100"} ${open || has ? "" : "opacity-40 grayscale"}">${art("gear-" + key, "h-9 w-full object-contain")}<div class="text-[10px] font-bold text-slate-600">${name}</div><div class="text-[10px] text-rose-600">攻擊 +${atk}%</div>${has ? `<div class="text-[10px] font-bold text-emerald-600 py-0.5">✓ 已裝備</div>` : open ? `<button type="button" data-gear="${key}" data-name="${name}" data-price="${price}" ${can ? "" : "disabled"} class="gameGear w-full text-[10px] font-bold rounded-md py-0.5 ${can ? "bg-amber-500 text-white" : "bg-slate-100 text-slate-400"}">${price} P</button>` : `<div class="text-[10px] text-slate-500 py-0.5">Lv.${lv}・${price}P</div>`}</div>`;
        }).join("");
        if (!JOBS.some(j => j[0] === d.job)) d.job = null;
        const jobName = (JOBS.find(j => j[0] === d.job) || [0, "見習生"])[1];
        const look = d.look || "boy", mine = true;
        // 碎片依寶箱先後累加，滿 NEED 片開出當週的王；已經有了就開下一隻
        const got = {}; let shards = 0, open = 0;
        const themeOf = i => THEMES.findIndex(t => t[2].includes(i));
        const seen = new Set();   // 只公開打過王的主題，之後的主題不預告
        (d.cards || []).forEach(c => {
            shards += shardsOf(c);
            const boss = monsterOf(c.week);
            seen.add(themeOf(boss));
            while (shards >= NEED && open < MONSTERS.length) {
                const i = [boss, ...THEMES[themeOf(boss)][2], ...[...seen].flatMap(t => THEMES[t][2])].find(x => !got[x]);
                if (i === undefined) break;   // 已出現的主題都收齊了，碎片先存著
                got[i] = true; open++; shards -= NEED;
            }
        });
        const full = open >= MONSTERS.length;
        const shardBar = full ? `<p class="text-[11px] text-emerald-600 font-bold mb-1">圖鑑全部收集完成！</p>` : `
            <div class="h-2 bg-slate-100 rounded-full overflow-hidden"><div class="h-full bg-amber-500" style="width:${Math.min(shards / NEED, 1) * 100}%"></div></div>
            <p class="text-[10px] text-slate-500 mt-1 mb-1">碎片 ${shards}/${NEED}　碎片看貢獻和完成率</p>`;
        const title = PRIZES.filter(p => d.trophies >= p[0]).pop();
        const book = `<div><p class="text-[11px] font-bold text-slate-600 mb-1">怪物圖鑑　已收集 ${open} 隻</p>${shardBar}
            ${THEMES.map(([name, title, ids], t) => {
                const n = ids.filter(i => got[i]).length;
                const now = ids.includes(monsterOf((d.weeks || [])[0]?.weekStart || Date.now()));
                if (!now && !seen.has(t)) return "";
                return `<details class="rounded-lg border ${n === ids.length ? "border-amber-400 bg-amber-50" : "border-slate-200"} p-1.5 mb-1"${now ? " open" : ""}>
                    <summary class="text-[11px] font-bold text-slate-600 cursor-pointer">${name}　${n}/${ids.length}${n === ids.length ? `　🏅${title}` : ""}</summary>
                    <div class="grid grid-cols-4 gap-1 mt-1">${ids.map(i => `<div class="rounded-lg border border-slate-100 p-1 text-center">${art("mon-" + i, "h-10 mx-auto object-contain" + (got[i] ? "" : " brightness-0 opacity-20"))}<div class="text-[10px] text-slate-500">${got[i] ? MONSTERS[i] : "？？？"}</div></div>`).join("")}</div></details>`;
            }).join("")}</div>`;
        const rewards = `<div><p class="text-[11px] font-bold text-slate-600 mb-1">寶箱累積獎勵</p>
            <div class="grid grid-cols-3 gap-1">${PRIZES.map(([need, img, t, item]) => `<div class="rounded-lg border p-1 text-center ${d.trophies >= need ? "border-amber-400 bg-amber-50" : "border-slate-100 opacity-40 grayscale"}">${art(img, "h-8 mx-auto object-contain")}<div class="text-[10px] font-bold text-slate-600">${item}</div><div class="text-[10px] font-bold text-amber-600">+${chestCoins(need) - chestCoins(need - 1)} P</div><div class="text-[10px] text-slate-500">${d.trophies >= need ? "稱號：" + t : need + " 個寶箱"}</div></div>`).join("")}</div></div>`;
        let pick = "";
        if (!d.job) {
            const can = true;
            pick = `<div><p class="text-[11px] font-bold text-slate-600 mb-1">一轉：選一個職業（選了不能改）｜轉職後攻擊 +10%</p>
                <div class="space-y-1">${JOBS.map(([k, n, about]) => `<button type="button" data-job="${k}" data-name="${n}" ${can ? "" : "disabled"} class="gameJob w-full flex items-center gap-2 text-left rounded-lg border p-1.5 ${can ? "border-amber-400 bg-amber-50" : "border-slate-100 " + (d.level >= 10 ? "" : "opacity-60 grayscale")}">${art(`job-${k}-${look}`, "h-14 w-14 shrink-0 object-contain")}<span class="min-w-0"><span class="block text-xs font-bold text-slate-700">${n}</span><span class="block text-[10px] text-slate-500">${about}</span></span></button>`).join("")}</div></div>`;
        }
        const side = (k, icon, label, extra) => `<button type="button" data-panel="${k}" class="gameMenu relative w-full rounded-xl border-2 py-2 bg-white/90 border-white text-slate-700 shadow-sm ${extra || ""}"><span class="block text-xl leading-none">${icon}</span><span class="block text-[11px] font-bold mt-1">${label}</span></button>`;
        const dot = d.weeks.some(w => w.canClaim) ? `<span class="absolute -top-1 -right-1 w-3 h-3 rounded-full bg-rose-500"></span>` : "";
        const hero = `<div class="rounded-xl bg-gradient-to-b from-sky-100 to-lime-100 p-2">
            <div class="grid grid-cols-[4.5rem_1fr_4.5rem] gap-2 items-center">
                <div class="space-y-2">${side("gear", "🛡️", "裝備")}${side("book", "📖", "怪物圖鑑")}</div>
                <div class="text-center">${art(d.job ? `job-${d.job}-${look}` : "novice-" + look, "h-36 w-full object-contain")}
                    ${title ? `<p class="text-xs font-bold text-slate-700 mt-1">【${title[2]}】</p>` : ""}</div>
                <div class="space-y-2">${side("boss", "👹", "週王", "")}${side("shop", "🛒", "商城")}${d.level >= 10 && !d.job ? side("job", "✨", "一轉", "!bg-amber-300 !border-amber-500") : ""}</div>
            </div>
            <div class="mx-auto w-40 mt-2">${side("reward", "🎁" + dot, "寶箱累積獎勵")}</div></div>`;
        const wal = d.wallet || { balance: 0, look: 0, job: 0 };
        const shopRow = (item, name, about, price, ok, why, picker) => `<div class="rounded-lg border border-slate-200 p-2">
            <div class="flex items-center gap-2"><span class="min-w-0 flex-1"><span class="block text-xs font-bold text-slate-700">${name}${wal[item] ? `　持有 ${wal[item]}` : ""}</span><span class="block text-[10px] text-slate-500">${ok ? about : why}</span></span>
            <button type="button" data-buy="${item}" data-name="${name}" data-price="${price}" ${ok && wal.balance >= price ? "" : "disabled"} class="gameBuy shrink-0 text-xs font-bold px-3 py-1.5 rounded-lg ${ok && wal.balance >= price ? "bg-amber-500 text-white" : "bg-slate-100 text-slate-400"}">${price} 點</button></div>
            ${ok && wal[item] ? `<div class="flex flex-wrap gap-1 mt-2">${picker}</div>` : ""}</div>`;
        const useBtn = (item, v, label) => `<button type="button" data-item="${item}" data-v="${v}" data-name="${label}" class="gameUse text-[11px] font-bold px-2 py-1 rounded-md bg-indigo-600 text-white">改成${label}</button>`;
        const other = look === "boy" ? ["girl", "女生"] : ["boy", "男生"];
        const shop = `<div class="space-y-1"><p class="text-[11px] font-bold text-slate-600">🛒 商城　餘額 <b class="text-amber-600">${wal.balance}</b> 點<span class="font-normal text-slate-400">（把實體點數交給老師充值）</span></p>
            ${shopRow("look", "角色變換卡", "男女角互換，限 Lv.10 以前使用", 2000, d.level < 10, "Lv.10 之後不能換角色", useBtn("look", other[0], other[1]))}
            ${shopRow("job", "轉職變更卡", "更換一轉職業", 5000, d.level >= 10 && !!d.job, "Lv.10 一轉之後才能使用", JOBS.filter(j => j[0] !== d.job).map(j => useBtn("job", j[0], j[1])).join(""))}</div>`;
        const trialView = w => {
            const cut = isTeacherLoggedIn && (t.dmg || {})[w.weekStart];
            if (!cut || !w.hp) return w;
            const max = w.hpMax, now = Math.max(w.hpNow - cut, 0);
            return Object.assign({}, w, { swings: Math.max((t.list?.[w.weekStart]?.length || 0) - t.used[w.weekStart], 0), hpNow: now, damage: now ? Math.min(Math.floor(100 * (1 - now / max)), 99) : 100 });
        };
        const weeks = d.weeks.map((raw, i) => {
            const w = trialView(raw);
            if (i === 1 && !(w.open && w.hp)) return "";
            if (!w.hp) return `<p class="text-xs text-slate-500">本週的王還沒出現（老師還沒派發項目）</p>`;
            const left = Math.max(w.hp - w.damage, 0), boss = monsterOf(w.weekStart);
            let foot;
            if (w.claimed) foot = `<span class="text-emerald-600 font-bold">✅ 已領取 ${shardsOf((d.cards || []).find(c => c.week === w.weekStart))} 片碎片、${10 * shardsOf((d.cards || []).find(c => c.week === w.weekStart))} P</span>`;
            else if (w.canClaim && !w.win) foot = `<button type="button" data-week="${w.weekStart}" class="gameClaim bg-amber-500 text-white font-bold px-4 py-2 rounded-lg">🎁 領取寶箱</button>`;
            else if (w.canClaim) foot = `<button type="button" data-week="${w.weekStart}" class="gameClaim bg-amber-500 text-white font-bold px-4 py-2 rounded-lg">🎁 領取寶箱</button>`;
            else if (locked) foot = `<span class="text-rose-600 font-bold">🔒 寶箱鎖住了：先把拖欠的項目補完</span>`;
            else if (!w.mine) foot = `<span class="text-slate-500">至少攻擊 1 次，才能分寶箱</span>`;
            else if (left) foot = `<span class="text-slate-500">沒打倒也有寶箱，下週一、二領</span>`;
            else foot = `<span class="text-slate-500">王倒下了！</span>`;
            return `<div class="border border-slate-200 rounded-xl p-3 space-y-2">
                <div class="flex justify-between text-xs font-bold text-slate-700"><span>${i ? "上週" : "本週"}全班打王：${MONSTERS[boss]}</span><span class="gameHp">${left ? `HP ${w.hpNow ?? "?"} / ${w.hpMax ?? "?"}` : "已打倒"}</span></div>
                <div class="gameBoss relative h-24 flex items-end justify-center cursor-pointer" data-hits='${JSON.stringify(w.hits || [])}'>${art("mon-" + boss, "h-16 object-contain" + (left ? "" : " grayscale opacity-50"))}</div>
                <div class="h-2.5 bg-slate-100 rounded-full overflow-hidden"><div class="gameBar h-full bg-rose-500 transition-all duration-300" style="width:${left / w.hp * 100}%"></div></div>
                ${w.attackOpen || (isTeacherLoggedIn && !i) ? (left && (w.swings || isTeacherLoggedIn)
                    ? `<button type="button" data-week="${w.weekStart}" class="gameAttack w-full bg-rose-500 text-white font-black text-base py-3 rounded-xl active:scale-95">⚔️ 攻擊！（剩 ${w.swings ?? 0} 次${isTeacherLoggedIn ? "・試玩" : ""}）</button>`
                    : left ? `<p class="text-center text-xs text-slate-500">攻擊次數用完了</p>` : "")
                : !i && left ? `<p class="text-center text-xs text-slate-500">週六、日開放攻擊｜已累積 ${w.swings ?? 0} 次</p>` : ""}
                <div class="flex justify-between items-center gap-2 text-xs"><span class="text-slate-500">你的貢獻 ${w.share}%</span>${foot}</div></div>`;
        }).join("");
        const list = locked ? `<div class="bg-rose-50 border border-rose-200 rounded-xl p-3 text-xs text-rose-700"><p class="font-bold">拖欠中 ${d.overdue.length} 項</p>${d.overdue.slice(0, 5).map(t =>
            `<p>・${escHtml_(t.date.slice(5))} ${escHtml_(t.subject)} ${escHtml_(t.title)}${t.status === "待訂正" ? "（待訂正）" : ""}</p>`).join("")}${d.overdue.length > 5 ? "<p>…</p>" : ""}</div>` : "";
        if (box.parentElement !== document.body) document.body.appendChild(box);
        box.className = "fixed inset-0 z-[9000] bg-slate-900/60 overflow-y-auto p-3";
        box.innerHTML = `<div class="bg-white rounded-xl p-3 sm:p-4 shadow-xl space-y-3 max-w-md mx-auto">
            <div class="flex justify-between items-center gap-2"><h3 class="font-bold text-slate-800 text-sm sm:text-base"><span class="block text-[10px] text-rose-600 leading-none">每週討伐</span>⚔️ ${jobName} Lv.${d.level}</h3><span class="ml-auto text-xs font-bold text-amber-600 text-right">🎁 寶箱 ${d.trophies}<br>🪙 ${coins} P</span><button type="button" class="gameClose w-8 h-8 rounded-full bg-slate-100 text-slate-600 font-bold">✕</button></div>
            <div class="rounded-lg bg-indigo-50 border border-indigo-200 p-2 text-[11px] text-indigo-700">
                <p class="font-bold mb-1">老師試玩：不會存檔，學生看不到</p>
                <button type="button" class="trialClaim bg-amber-500 text-white font-bold px-3 py-1.5 rounded-lg mr-1">🎁 試開寶箱</button>
                <button type="button" class="trialBoost bg-white border border-indigo-200 font-bold px-3 py-1.5 rounded-lg mr-1">✨ 試升 Lv.10</button>
                <button type="button" class="trialReset bg-white border border-indigo-200 font-bold px-3 py-1.5 rounded-lg">重置</button></div>
            ${hero}
            <div><div class="h-2 bg-slate-100 rounded-full overflow-hidden"><div class="h-full bg-indigo-500" style="width:${into()}%"></div></div><p class="text-[10px] text-slate-500 mt-1">經驗值 ${d.xpInto} / ${d.xpNeed}${d.level >= 10 && !d.job ? `　<b class="text-rose-600">未轉職不升級，經驗只拿一半</b>` : ""}</p></div>
            <div data-sec="gear" class="space-y-2"><p class="text-[11px] font-bold text-slate-600">🪙 討伐幣 <b class="text-amber-600">${coins}</b> P　裝備攻擊 +${gearAtk(own)}%</p><div class="grid grid-cols-4 gap-1">${gear}</div><p class="text-[10px] text-slate-400">討伐幣從寶箱拿，1 片碎片＝10 P</p></div>
            ${d.level >= 10 && !d.job ? `<div data-sec="job">${pick}</div>` : ""}
            <div data-sec="boss" class="space-y-2">${list}${weeks}</div>
            <div data-sec="shop">${shop}</div>
            <div data-sec="book" class="space-y-3">${book}</div>
            <div data-sec="reward" class="space-y-2"><div class="rounded-lg bg-amber-50 border border-amber-200 px-2 py-1.5 text-[11px] text-amber-700">${(() => {
                const now = (MULTS.find(m => d.level >= m[0]) || [1, 1])[1], next = [...MULTS].reverse().find(m => d.level < m[0]);
                return `🎟️ 寶箱點數加乘 <b>×${now}</b>${next ? `（Lv.${next[0]} 變 ×${next[1]}）` : "（最高）"}<br>上週 KPI 100% 並開寶箱，500 點才會加乘`;
            })()}</div>
                ${rewards}</div></div>`;
        setAvatar(box, d);
        showPanel(box);
        const close = () => { openSid = null; showPanel(box); };
        const first = mine && !d.look && !d.job;   // 第一次進來：先選角色
        if (first) box.firstElementChild.innerHTML = `
            <div class="flex justify-between items-center"><h3 class="font-bold text-slate-800 text-base">選擇你的角色</h3><button type="button" class="gameClose w-8 h-8 rounded-full bg-slate-100 text-slate-600 font-bold">✕</button></div>
            <div class="grid grid-cols-2 gap-3">${[["boy", "男生"], ["girl", "女生"]].map(([k, n]) => `<button type="button" data-look="${k}" class="gameLook rounded-xl border-2 border-slate-200 bg-gradient-to-b from-sky-100 to-lime-100 p-3 hover:border-indigo-500">${art("novice-" + k, "h-40 mx-auto object-contain")}<span class="block mt-2 font-bold text-slate-700">${n}</span></button>`).join("")}</div>
            <p class="text-[11px] text-rose-600 text-center">選了就不能改，之後要換需用道具</p>`;
        box.querySelector(".gameClose").onclick = close;
        const bosses = box.querySelectorAll(".gameBoss");
        bosses.forEach(el => el.onclick = () => attack(el, JSON.parse(el.dataset.hits)));
        // 點按鈕才在下方顯示該區塊，再點一次收起
        const show = () => {
            box.querySelectorAll("[data-sec]").forEach(x => x.classList.toggle("hidden", x.dataset.sec !== panel));
            box.querySelectorAll(".gameMenu").forEach(x => {
                const on = x.dataset.panel === panel;
                x.classList.toggle("border-indigo-500", on); x.classList.toggle("border-white", !on);
            });
        };
        show();
        box.querySelectorAll(".gameMenu").forEach(x => x.onclick = () => {
            panel = panel === x.dataset.panel ? "" : x.dataset.panel;
            show();
            if (panel === "boss" && bosses[0]) attack(bosses[0], JSON.parse(bosses[0].dataset.hits));
            if (panel) box.querySelector(`[data-sec="${panel}"]`).scrollIntoView({ behavior: "smooth", block: "nearest" });
        });
        box.querySelectorAll(".gameAttack").forEach(b => b.onclick = async () => {
            const el = b.parentElement.querySelector(".gameBoss");
            if (isTeacherLoggedIn) {   // 老師試玩：照這位學生實際的每一下扣畫面上的血，不寫進資料庫
                const week = b.dataset.week, raw = d.weeks.find(w => w.weekStart === week);
                t.list = t.list || {}; t.used = t.used || {}; t.dmg = t.dmg || {};
                if (!t.list[week]) {
                    b.disabled = true;
                    const { data, error } = await sb.rpc("game_preview_swings", { p_student_id: sid, p_class: cls, p_week: week });
                    b.disabled = false;
                    if (error) return alert("讀取失敗：" + error.message);
                    t.list[week] = data;
                }
                const hit = t.list[week][t.used[week] || 0];
                if (!hit) return alert(t.list[week].length ? "這位學生的攻擊次數打完了" : "這位學生本週還沒有攻擊次數");
                t.used[week] = (t.used[week] || 0) + 1;
                const n = Math.round(Number(hit.n) * (1 + gearAtk(t.gear) / 100) * (t.job && !real.job ? 1.1 : 1));   // 試玩買的裝備、轉職加成也算進傷害
                t.dmg[week] = (t.dmg[week] || 0) + n;
                const max = raw.hpMax, now = Math.max(raw.hpNow - t.dmg[week], 0), card = el.parentElement;
                attack(el, [Object.assign({}, hit, { n })]);
                card.querySelector(".gameHp").textContent = now ? `HP ${now} / ${max}` : "已打倒";
                card.querySelector(".gameBar").style.width = `${now / max * 100}%`;
                b.textContent = `⚔️ 攻擊！（剩 ${t.list[week].length - t.used[week]} 次・試玩）`;
                if (!now) { el.querySelector("img").classList.add("grayscale", "opacity-50"); b.remove(); }
                return;
            }
            b.disabled = true;
            const { data, error } = await sb.rpc("game_attack", { p_class: cls, p_week: b.dataset.week });
            if (error) { alert(error.message); b.disabled = false; return; }
            draw(box, cls, data);
        });
        box.onclick = ev => { if (ev.target === box) close(); };
        const setHero = (look, job) => {
            if (!isTeacherLoggedIn) return sb.rpc("game_set_hero", { p_class: cls, p_look: look || real.look, p_job: job }).then(({ data, error }) => error ? alert(error.message) : draw(box, cls, data));
            if (look) t.look = look;
            if (job) { t.job = job; panel = ""; }
            draw(box, cls, real);
        };
        box.querySelectorAll(".gameLook").forEach(b => b.onclick = () => {
            if (confirm(`確定選「${b.dataset.look === "girl" ? "女生" : "男生"}」？選了就不能改，要換得用道具喔`)) setHero(b.dataset.look, null);
        });
        const shopCall = async (fn, args, btn) => {
            btn.disabled = true;
            const { data, error } = await sb.rpc(fn, args);
            if (error) { alert(error.message); btn.disabled = false; return; }
            draw(box, cls, data);
        };
        box.querySelectorAll(".gameBuy").forEach(b => b.onclick = () => {
            const item = b.dataset.buy;
            if (!confirm(`花 ${b.dataset.price} 點購買「${b.dataset.name}」？${item === "look" ? "\n到 Lv.10 之後就不能用了" : ""}`)) return;
            if (isTeacherLoggedIn) { t.wallet.balance -= +b.dataset.price; t.wallet[item]++; return draw(box, cls, real); }
            shopCall("game_shop_buy", { p_class: cls, p_item: item }, b);
        });
        box.querySelectorAll(".gameUse").forEach(b => b.onclick = () => {
            const item = b.dataset.item;
            if (!confirm(`使用道具改成「${b.dataset.name}」？`)) return;
            if (isTeacherLoggedIn) { t.wallet[item]--; t[item] = b.dataset.v; return draw(box, cls, real); }
            shopCall("game_use_item", { p_class: cls, p_item: item, p_value: b.dataset.v }, b);
        });
        box.querySelectorAll(".gameJob").forEach(b => b.onclick = () => {
            if (confirm(`確定轉職成「${b.dataset.name}」？選了就不能改，要換得用道具喔`)) setHero(null, b.dataset.job);
        });
        box.querySelectorAll(".gameGear").forEach(b => b.onclick = () => {
            if (!confirm(`花 ${b.dataset.price} P 購買「${b.dataset.name}」？`)) return;
            if (isTeacherLoggedIn) { t.gear.push(b.dataset.gear); return draw(box, cls, real); }
            shopCall("game_gear_buy", { p_class: cls, p_gear: b.dataset.gear }, b);
        });
        const tryClaim = () => {   // 試開：當作本週全部完成，拿滿片數
            t.cards.push({ week: (real.weeks[0] || {}).weekStart || new Date().toISOString().slice(0, 10), done: 1, total: 1 });
            draw(box, cls, real);
        };
        box.querySelectorAll(".gameClaim, .trialClaim").forEach(b => b.onclick = tryClaim);
        const boost = box.querySelector(".trialBoost");
        if (boost) boost.onclick = () => { t.boost = true; draw(box, cls, real); };
        const reset = box.querySelector(".trialReset");
        if (reset) reset.onclick = () => { delete trials[sid]; draw(box, cls, real); };
    }

    // 普攻動畫：傷害數字往上飄，王被打到會晃（hits 是新到舊，播放時從舊的開始）
    function attack(el, hits) {
        const img = el.querySelector("img");
        if (!img || !el.animate) return;
        [...hits].reverse().forEach((h, i) => setTimeout(() => {
            if (!el.isConnected) return;
            const n = document.createElement("span");
            n.textContent = h.kind === "miss" ? "MISS" : h.kind === "crit" ? `暴擊 ${h.n}!` : h.n;
            n.style.cssText = `position:absolute;bottom:40px;left:${35 + (i % 4) * 9}%;pointer-events:none;font-weight:900;white-space:nowrap;text-shadow:0 1px 2px rgba(0,0,0,.45);font-size:${h.kind === "crit" ? 20 : 16}px;color:${h.kind === "miss" ? "#94a3b8" : h.kind === "crit" ? "#f97316" : "#ef4444"}`;
            el.appendChild(n);
            n.animate([{ transform: "translateY(0)", opacity: 1 }, { transform: "translateY(-44px)", opacity: 0 }], { duration: 900, easing: "ease-out", fill: "forwards" }).onfinish = () => n.remove();
            if (h.kind !== "miss") img.animate([{ transform: "translateX(0)" }, { transform: "translateX(-6px)" }, { transform: "translateX(5px)" }, { transform: "translateX(0)" }], { duration: 180 });
        }, i * 320));
    }

    /* 老師端：冒險商城點數充值（收實體點數後記帳） */
    window.renderShopTab_ = function () {
        const tab = document.getElementById("teacherShopTab");
        if (!tab || !isTeacherLoggedIn) return;
        const old = document.getElementById("topupCard");
        if (old) return old.reload();
        const box = document.createElement("div");
        box.id = "topupCard";
        box.className = "bg-white rounded-xl border border-slate-200 p-3 sm:p-4 shadow-sm";
        box.innerHTML = `<h3 class="font-bold text-slate-800 text-sm">💰 點數充值</h3>
            <div class="mt-2 space-y-2">
                <div class="flex flex-wrap gap-2 items-center">
                    <select class="tuWho flex-1 min-w-[9rem] border border-slate-300 rounded-lg px-2 py-1.5 text-xs font-bold"></select>
                    <input type="number" inputmode="numeric" step="100" placeholder="點數" class="tuAmt w-24 border border-slate-300 rounded-lg px-2 py-1.5 text-xs font-bold">
                    <button type="button" class="tuGo bg-indigo-600 text-white text-xs font-bold px-3 py-1.5 rounded-lg">充值</button>
                </div>
                <p class="text-[10px] text-slate-400">打錯了可以輸入負數扣回</p><div class="tuLog text-[11px] text-slate-500"></div>
            </div>
            <div class="mt-3 border-t border-slate-200 pt-2 text-[11px] text-slate-600"><p class="font-bold mb-1">🛒 商品（學生在角色視窗購買）</p>
                <p>角色變換卡　2000 點　男女角互換，限 Lv.10 以前</p><p>轉職變更卡　5000 點　更換一轉職業</p></div>`;
        tab.appendChild(box);
        const who = box.querySelector(".tuWho"), amt = box.querySelector(".tuAmt"), go = box.querySelector(".tuGo");
        const fill = d => {
            const keep = who.value;
            // 順序和顯示名稱比照「進度審核」的學生下拉選單
            const byId = new Map(d.list.map(r => [r.id, r]));
            const known = sortStudentsByGradeSchool_(window.appData.students).filter(x => byId.has(x.id));
            const seen = new Set(known.map(x => x.id));
            const rows = known.map(x => [byId.get(x.id), studentOptionLabel_(x)]).concat(d.list.filter(r => !seen.has(r.id)).map(r => [r, r.name]));
            who.innerHTML = `<option value="">選擇學生</option>` + rows.map(([r, label]) => `<option value="${escHtml_(r.id)}" data-name="${escHtml_(r.name)}">${escHtml_(label)}（${r.balance} 點）</option>`).join("");
            who.value = keep;
            box.querySelector(".tuLog").innerHTML = d.log.map(l => `<p class="border-t border-slate-100 py-0.5">${escHtml_(l.at)}　${escHtml_(l.name)}　${l.amount > 0 ? "+" : ""}${l.amount}　${escHtml_(l.reason)}</p>`).join("");
        };
        const load = async () => {
            const { data, error } = await sb.rpc("game_wallet_list");
            if (error) console.warn("game_wallet_list", error.message); else fill(data);
        };
        box.reload = load;
        load();
        go.onclick = async () => {
            const n = Number(amt.value);
            if (!who.value || !Number.isInteger(n) || !n) return alert("請選學生並輸入點數");
            if (!confirm(`${who.selectedOptions[0].dataset.name}：${n > 0 ? "充值" : "扣回"} ${Math.abs(n)} 點？`)) return;
            go.disabled = true;
            const { data, error } = await sb.rpc("game_topup", { p_student_id: who.value, p_amount: n });
            go.disabled = false;
            if (error) return alert("儲存失敗：" + error.message);
            amt.value = ""; fill(data);
        };
    };

    /* 老師端：上週 KPI 發點名單 */
    let pBusy = false, pAt = 0;
    window.renderPointsCard_ = async function () {
        const box = document.getElementById("pointsCard");
        if (!box || !isTeacherLoggedIn) return;
        if (pBusy || Date.now() - pAt < 3000) return;
        pBusy = true;
        const { data, error } = await sb.rpc("game_points_list");
        pBusy = false; pAt = Date.now();
        if (error) { box.classList.add("hidden"); console.warn("game_points_list", error.message); return; }
        drawPoints(box, data);
    };

    let pOpen = false;   // 還有人沒發就攤開；發完收起，之後手動打開會記住
    function drawPoints(box, d) {
        const can = d.list.filter(r => r.base), rest = d.list.filter(r => !r.base);
        const todo = can.filter(r => !r.given);
        if (todo.length) pOpen = false;
        const rows = can.map(r => `
            <div class="flex items-center gap-2 border-t border-slate-100 py-1 text-xs">
                <span class="flex-1 min-w-0 truncate font-bold ${r.given ? "text-slate-400" : "text-slate-800"}">${["🥇", "🥈", "🥉"][r.rank - 1] || ""}${escHtml_(r.name)}${r.claimed ? " 🎁" : ""}</span>
                <span class="shrink-0 ${r.given ? "text-slate-400" : "text-emerald-700"}">${r.base}${r.mult > 1 ? `<span class="text-amber-600">(×${r.mult})</span>` : ""}${r.bonus ? ` ＋組${r.bonus}` : ""}</span>
                <button type="button" data-id="${escHtml_(r.id)}" data-given="${r.given ? 1 : ""}" class="givePts shrink-0 w-14 py-1 rounded-md font-bold ${r.given ? "bg-slate-100 text-slate-500" : "bg-indigo-600 text-white"}">${r.given ? "✓已發" : "發放"}</button>
            </div>`).join("");
        const others = rest.length ? `<details class="border-t border-slate-100 pt-1"><summary class="text-[11px] text-slate-500 cursor-pointer">不發點 ${rest.length} 人</summary><div class="grid gap-x-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            ${rest.map(r => `<p class="text-[11px] text-slate-500 py-0.5">${escHtml_(r.name)}${r.claimed ? " 🎁" : ""}　${r.done}/${r.total}${r.oldOverdue ? `<span class="text-rose-600">　舊欠 ${r.oldOverdue} 項</span>` : ""}</p>`).join("")}</div></details>` : "";
        box.classList.remove("hidden");
        box.innerHTML = `<details${todo.length || pOpen ? " open" : ""}><summary class="cursor-pointer font-bold text-slate-800 text-sm">🎟️ 上週發點（${escHtml_(d.weekStart.slice(5))} 起）
                <span class="font-normal text-xs ${todo.length ? "text-indigo-600" : "text-slate-500"}">${todo.length ? `待發 ${todo.length} 人` : can.length ? "✓ 已全數發放" : "無人可發"}</span></summary>
            <div class="mt-1"><div class="grid gap-x-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">${rows}</div>${others}${d.list.length ? `<p class="text-[10px] text-slate-400 pt-1">🎁＝已開寶箱　組＝分組點數</p>` : `<p class="text-xs text-slate-500">上週沒有派發項目</p>`}</div></details>`;
        box.querySelector("details").addEventListener("toggle", ev => { if (!todo.length) pOpen = ev.target.open; });
        if (todo.length) box.querySelector("summary").onclick = ev => ev.preventDefault();   // 待發放時不能收起
        box.querySelectorAll(".givePts").forEach(b => b.onclick = async () => {
            b.disabled = true;
            const { data, error } = await sb.rpc("game_points_give", { p_student_id: b.dataset.id, p_week: d.weekStart, p_given: !b.dataset.given });
            if (error) { alert("儲存失敗：" + error.message); b.disabled = false; return; }
            drawPoints(box, data);
        });
    }
})();
