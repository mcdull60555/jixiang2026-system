/* 基翔學習通：冒險模式（2026-12-24 開放給學生；老師切到學生畫面是試玩，操作只留在畫面上，不寫進資料庫） */
(function () {
    // [解鎖等級, 代號, 名稱, 價格(P), 攻擊加成%]　要跟資料庫 private.game_gear_list 一致
    const GEAR = [[1, "shoes", "鞋子", 300, 2], [2, "weapon", "武器", 1300, 6], [3, "top", "上衣", 300, 2], [4, "pants", "下身", 300, 2], [5, "hat", "帽子", 300, 2], [6, "gloves", "手套", 600, 3], [7, "cape", "披風", 600, 3], [15, "face", "臉飾", 1000, 5]];
    const gearAtk = own => GEAR.filter(g => own.includes(g[1])).reduce((n, g) => n + g[4], 0);
    const JOBS = [["sword", "劍士", "近戰物理坦克與輸出，血高防厚。"],
        ["support", "服事", "團隊核心治療與輔助，提供補血與增益狀態。"],
        ["mage", "魔法師", "遠程屬性魔法輸出，擅長大範圍法術轟炸，群體刷怪效率極快。"],
        ["thief", "盜賊", "高攻速、高迴避的近戰刺客型角色，主打單體連擊與暴擊爆發。"],
        ["archer", "弓箭手", "遠程物理輸出，射程遠、攻速快。"]];
    // 造型（整套換裝，只改外觀、不加攻擊）：圖放 assets/game/skin-代號-boy／girl.png。圖檔加進來後，資料庫 game_shop_settings 也要加一列（kind=skin）
    const SKINS = [["xmas", "聖誕造型", 500]];   // [代號, 名稱, 價格(討伐幣 P)]
    const SWAP_RATE = 10, SWAP_CAP = 100;   // 點數換討伐幣：10 點 = 1 P，每週最多換 100 P，單向
    // 商城商品 [代號, 名稱, 預設價格, 單位]。價格與上下架以資料庫 game_shop_settings 為準（全校共用，只有指定帳號能改）
    const SHOP_ITEMS = [["look", "角色變換卡", 2000, "點"], ["job", "轉職變更卡", 5000, "點"], ["converter", "萬用碎片轉換器", 200, "點"]].concat(SKINS.map(x => [x[0], x[1], x[2], "P"]));
    const shopCfg = (shop, key) => Object.assign({ price: SHOP_ITEMS.find(x => x[0] === key)[2], on: true }, (shop || {})[key]);
    // 造型分男女版，是兩件商品（持有代號「造型-boy／girl」）：都能買，但只能穿目前性別的版本
    const SKIN_SEX = [["boy", "男生版"], ["girl", "女生版"]];
    const skinPair = (k, size) => `<span class="flex shrink-0 gap-1">${SKIN_SEX.map(([g, n]) => `<span class="block rounded-lg border border-slate-100 p-0.5 text-center">${art(`skin-${k}-${g}`, size + " object-contain")}<span class="block text-[10px] text-slate-500">${n}</span></span>`).join("")}</span>`;
    const art = (n, cls) => `<img src="assets/game/${n}.png?v=3" alt="" class="${cls}">`;
    // 0～15 原有圖；16～47 各月新王；48～53 隱藏王
    const MONSTERS = ["小青龍", "獨眼泡泡", "紅帽菇菇", "藍海章魚", "青苔石巨人", "火尾狐", "企鵝王", "魔法幽靈",
        "紅蟹騎士", "河豚球球", "珊瑚海龜", "圍巾雪人", "小白熊", "雪鴞博士", "紫翼蝙蝠", "南瓜怪",
        "舞獅獸", "鞭炮小鬼", "元寶史萊姆", "紅包精靈", "燈籠幽靈", "湯圓糰子", "煙火狐", "燈謎貓頭鷹",
        "櫻花兔", "蜜蜂騎士", "花園蝸牛", "鬱金香蛙", "棉雲羊", "小雷鳥", "氣球鯨", "彩虹小飛馬",
        "龍舟小蛇", "粽子武士", "河童船長", "大鬍鯰魚", "熔岩小石人", "火焰蠑螈", "火山龜", "小火鳳",
        "搗藥玉兔", "月餅魔像", "柚帽貓靈", "彎月精靈", "鐵皮機器人", "齒輪甲蟲", "蒸氣鬥牛犬", "發條鴞",
        "黃金王龍", "九尾白狐", "星空巨鯨", "水晶獨角獸", "玄金麒麟", "七彩鳳凰"];
    // 還沒畫好圖的先用表情符號；圖放進 assets/game/mon-N.png 後把編號加進 HAS_ART
    const EMOJI = "🦁🧨🪙🧧🏮🍡🎆🦉🐰🐝🐌🐸🐑🐦🐳🦄🐉🍙🐢🐟🪨🦎🌋🐤🐇🥮🐱🌙🤖🪲🐶⏰🐲🦊🐋🦄🦌🦚";
    const emoji = [...new Intl.Segmenter().segment(EMOJI)].map(x => x.segment);
    const HAS_ART = i => i < 54;
    // 商城商品圖示：角色變換卡＝男女角互換；轉職變更卡＝職業互換
    const itemIcon = (item, size) => {
        if (item === "converter") return `<span class="flex shrink-0 items-center justify-center rounded-xl border-2 border-violet-200 bg-gradient-to-br from-violet-100 to-amber-100 text-2xl leading-none whitespace-nowrap overflow-hidden ${size}">🧩✨</span>`;
        const [a, b, bg] = item === "look" ? ["novice-boy", "novice-girl", "from-sky-100 to-pink-100 border-sky-200"] : ["job-sword-boy", "job-mage-girl", "from-amber-100 to-violet-100 border-amber-200"];
        const pic = n => `<img src="assets/game/${n}.png" alt="" class="h-full w-1/2 object-contain">`;
        return `<span class="relative flex shrink-0 items-center rounded-xl border-2 bg-gradient-to-br p-1 ${bg} ${size}">${pic(a)}${pic(b)}<span class="absolute -bottom-1 -right-1 rounded-full bg-white px-0.5 text-sm leading-tight shadow">🔄</span></span>`;
    };
    const monArt = (i, cls, box) => HAS_ART(i)
        ? `<img src="assets/game/mon-${i}.png?v=3" alt="" class="mon ${cls}">`
        : `<span class="mon inline-block leading-none ${box || "text-3xl"} ${cls.replace(/h-\d+|object-contain/g, "")}">${emoji[i - 16]}</span>`;
    // 一個月一個主題（照 1～12 月排）：[名稱, 集滿稱號, 4 隻王]
    const THEMES = [
        ["🧧 新年慶典", "新春勇者", [16, 17, 18, 19]],
        ["🏮 元宵燈會", "燈會達人", [20, 21, 22, 23]],
        ["🌸 春日花園", "花園守護者", [24, 25, 26, 27]],
        ["🌲 森林冒險", "森林守護者", [2, 4, 5, 0]],
        ["☁️ 雲端天空", "天空飛行家", [28, 29, 30, 31]],
        ["🐲 端午水鄉", "龍舟健將", [32, 33, 34, 35]],
        ["🌊 海洋祕境", "海洋探險家", [3, 8, 9, 10]],
        ["🌋 火山熔岩", "熔岩征服者", [36, 37, 38, 39]],
        ["🌕 中秋月宮", "月宮旅人", [40, 41, 42, 43]],
        ["🌙 暗夜城堡", "暗夜獵人", [1, 14, 15, 7]],
        ["⚙️ 機械工坊", "機械大師", [44, 45, 46, 47]],
        ["❄️ 冰雪王國", "冰雪勇士", [6, 11, 12, 13]]
    ];
    const HIDDEN = [48, 49, 50, 51, 52, 53];
    // weekStart＝週一。當月第 1～4 個週一是主題王；第 5 個週一是隱藏王（6 隻隨機，同一週大家看到同一隻）
    // 當月 4 隻隨機排到 4 週、不重複（同年同月大家一樣）。要跟資料庫 private.game_month_order 一致
    const monthOrder = (year, month) => {
        let p = (Math.imul(year * 12 + month, 2654435761) >>> 16) % 24;
        const left = THEMES[month][2].slice();
        return [6, 2, 1, 1].map(f => { const i = Math.floor(p / f); p %= f; return left.splice(i, 1)[0]; });
    };
    const bossWeek = week => {
        const d = new Date(week), month = d.getUTCMonth(), n = Math.floor((d.getUTCDate() - 1) / 7);
        const h = (Math.imul(Math.floor(d.getTime() / 6048e5), 2654435761) >>> 16) % HIDDEN.length;
        return { month, hidden: n >= 4, boss: n >= 4 ? HIDDEN[h] : monthOrder(d.getUTCFullYear(), month)[n] };
    };
    const monsterOf = week => bossWeek(week).boss;
    // 每週週王隨機一個一轉職業攻擊 +3～8%（依前一週 KPI，資料庫 private.game_job_pct）（要跟資料庫 private.game_week_job 一致）
    const weekJob = week => ["sword", "support", "mage", "thief", "archer"][(Math.imul(Math.floor(new Date(week).getTime() / 6048e5) + 7, 2654435761) >>> 16) % 5];
    const PRIZES = [[3, "prize-star", "見習勇者", "星星徽章"], [6, "prize-mask", "怪物獵人", "神祕面具"], [10, "prize-cape", "傳說英雄", "黃金披風"]];
    const chestCoins = n => (n >= 3 ? 200 : 0) + (n >= 6 ? 400 : 0) + (n >= 10 ? 800 : 0);   // 要跟資料庫 private.game_coins 一致
    // 成就（要跟資料庫 private.game_badge_list 一致）：[key, 名稱, 稱號攻擊%, P, 條件]
    const TIERS = [["稀有", 1, "border-sky-300 bg-sky-50 text-sky-700", [
            ["week4", "守時達人", 50, "連續 4 週完成率 100%"], ["chest3", "見習勇者", 0, "累積 3 個寶箱（另有寶箱獎勵 200 P）"]]],
        ["史詩", 2, "border-violet-300 bg-violet-50 text-violet-700", [
            ["week8", "鐵人意志", 100, "連續 8 週完成率 100%"], ["sheet95", "全科制霸", 100, "同一期成績單全部 95 分以上"], ["chest6", "怪物獵人", 0, "累積 6 個寶箱（另有寶箱獎勵 400 P）"],
            ...THEMES.map((th, m) => ["m" + m, th[1], 100, `集滿 ${m + 1}月圖鑑 4 隻`])]],
        ["傳說", 4, "border-amber-400 bg-amber-50 text-amber-700", [
            ["week16", "不敗傳說", 200, "連續 16 週 100%、沒有拖欠"], ["sheet95x3", "學霸之王", 200, "連續 3 期成績單全部 95 分以上"], ["chest10", "傳說英雄", 0, "累積 10 個寶箱（另有寶箱獎勵 800 P）"]]]];
    const ACHIEVEMENTS = [["a_day", "今日全清", 5, "某一天派發的項目當天全部完成"], ["a_gear", "整裝出發", 5, "買第一件裝備"],
        ["a_50", "勤奮冒險者", 10, "累積完成 50 項"], ["a_win", "討伐成功", 10, "第一次打倒週王並領寶箱"],
        ["a_pass", "全部達標", 15, "一期成績單全部達標（90 分以上）"], ["a_job", "踏上職業之路", 20, "完成一轉"]];
    const TITLES = TIERS.flatMap(([, atk, , list]) => list.map(([key, name]) => ({ key, name, atk })));
    // 每週任務（條件在資料庫 private.game_quests，以老師審核通過時間為準）
    const QUESTS = {
        ontime: ["⏰", "準時達人", "本週有 5 項在 2 個上課日內審核通過"],
        sameday: ["📅", "今日事今日畢", "本週有 2 天，當天派的當天全部送出（被退回可隔天補完）"],
        clear: ["🧹", "清空欠帳", "本週項目全部完成且沒有拖欠（週六起可領，下週二截止）"]
    };
    const NEED = 8, HIDDEN_NEED = 20, WEEK_MAX = 10;   // 8 片開一隻，隱藏王要 20 片
    const shardsOf = c => c && c.shards != null ? c.shards : c && c.total ? Math.round(WEEK_MAX * c.done / c.total) : 0;
    const MULTS = [[15, 1.3], [10, 1.2], [5, 1.1]];   // 要跟 sql/phase_s_balance.sql 的 game_mult 一致
    const GM = "__gm";
    const GIFT_ZERO = "請多努力完成進度";   // 上週完成度 0% 拿到 0 時的備註
    const GIFT_OPEN = true;   // 老師禮包：2027-01-01 開放給學生（改回 false＝只有 GM 看得到、不能發給全班）
    let justGift = null;   // 剛打開的禮包，提示幾秒就收掉
    let launchShow = null;   // 正在提示開服禮寶箱的人（每台裝置只提示一次）
    let lastKey = "", lastAt = 0, busy = false, openSid = null, panel = "";   // panel＝角色視窗目前展開的區塊；openSid＝目前打開角色視窗的學生

    // 冒險日誌：給學生看的說明書。改遊戲規則時這裡要一起改
    const guideHtml = () => {
        const page = (icon, title, lines, open) => `<details class="rounded-lg border border-amber-200 bg-amber-50 p-2"${open ? " open" : ""}><summary class="cursor-pointer text-xs font-black text-amber-800">${icon} ${title}</summary>
            <ul class="mt-1 list-disc space-y-1 pl-4 text-[11px] leading-relaxed text-slate-700">${lines.map(x => `<li>${x}</li>`).join("")}</ul></details>`;
        return `<p class="text-sm font-black text-amber-800">📔 冒險日誌</p>` +
            page("🗓️", "一週怎麼玩", ["<b>這週</b>：認真完成作業和考卷，老師審核通過才算數。", "<b>下週二以前</b>：要完成並通過審核，才能變成攻擊次數。", "<b>下週六、日</b>：打開「週王」按一次「攻擊」，一次打完。沒按就作廢。", "<b>打完以後</b>：王倒下，週六到下週二可以領寶箱；王沒倒，下週一、二領。"], true) +
            page("⚔️", "怎麼打得更痛", ["上週作業完成越多，攻擊次數越多。", "上週完成率越高，越容易打中、越容易出現暴擊；太低會一直 MISS。", "等級、轉職、裝備、稱號、解鎖隱藏王，都會讓攻擊力變高。", "每週有一個「加成職業」，跟你一樣的話會打得更痛。", "全班完成率太低時，王的血量會變多，要大家一起加油！"]) +
            page("⭐", "升級和轉職", ["老師審核「已完成」就有經驗值，2 個上課日內完成還有加分。", "Lv.10 可以一轉，五個職業選一個，攻擊 +10%。", "到了 Lv.10 還沒轉職，不會升級，經驗只拿一半。"]) +
            page("🔒", "拖欠會怎樣", ["超過 2 個上課日還沒交，就算拖欠（待訂正從老師退回那天算）。", "有拖欠還是可以打王，但是<b>寶箱會鎖住</b>，補完才能領。", "已經送出、等老師審核的不算拖欠。"]) +
            page("🎁", "寶箱", ["至少攻擊 1 次才能領。", "第一次建立角色送開服禮寶箱：1～2 片碎片＋5 或 10 P（不算在累積寶箱裡）。", "你打的傷害越多、上週完成率越高，碎片越多（最多 10 片，王沒倒最多 8 片）。", "每 1 片碎片同時拿到 10 P 討伐幣。", `累積寶箱 ${PRIZES.map(x => `${x[0]} 個得「${x[2]}」`).join("、")}，還有額外的 P。`, "週末打王傷害前三名，週一、二多領一個加碼寶箱：第 1 名 3 片＋15 P、第 2 名 2 片＋10 P、第 3 名 1 片＋5 P。要先領一般寶箱。", "上週 KPI 100% 又開了寶箱，實體點數會依等級加乘（Lv.5、Lv.10、Lv.15 越來越高）。"]) +
            page("🛡️", "裝備（用討伐幣 P 買）", [...GEAR.map(([lv, , name, price, atk]) => `${name}：Lv.${lv} 開放，${price} P，攻擊 +${atk}%`)]) +
            page("📖", "怪物圖鑑", ["每個月有 4 隻週王，寶箱會給當月的怪物碎片。", `湊滿 ${NEED} 片，按「解鎖」就能收進圖鑑；集滿一個月的 4 隻有稱號可以領。`, "多出來的碎片，可以用轉換器變成萬用碎片，補以前月份不夠的部分。"]) +
            page("✨", "隱藏王", ["每領到一個稀有、史詩或傳說稱號，可以單人挑戰 1 次。", "按攻擊會一次打完；王會回擊，你的血歸零就結束。王的血量會保留到下次。", `打倒才掉 1～3 片碎片，湊滿 ${HIDDEN_NEED} 片解鎖，得 200 P、攻擊 +3%。`, "每打倒一次，下一隻的血量會變多。", "每個月第 5 週是全班一起打隱藏王，打倒後開寶箱可多拿 1～5 片。"]) +
            (GIFT_OPEN ? page("💝", "老師禮包", ["老師有時會發禮包，打開角色畫面就看得到，按「打開」領取。", "裡面是討伐幣或當月怪物碎片，上週作業完成越好，通常拿得越多；完成度 0% 拿不到。"]) : "") +
            page("📋", "每週任務", [...Object.values(QUESTS).map(([, name, about]) => `${name}：${about}`), "每個任務 5 P，完成後要自己按「領」。", "每週二早上換新任務（週一還是上週的）；週二當天，上週完成沒領的還可以補領。", "「準時達人」看老師審核通過的時間；「今日事今日畢」看你送出審核的時間。", "被退回待訂正的，隔一個上課日內補完重新送出，一樣算。", "還沒寫完就送出、被老師改成「未完成」的，那次送出不算，每項再扣 5 P（最多扣到 0）。"]) +
            page("🏆", "成就和稱號", ["達成成就後，要自己按「領取」才拿得到 P、稱號和攻擊加成。", "稱號的攻擊加成會累加，掛哪一個都一樣。"]) +
            page("🛒", "商城和實體點數", ["上週 KPI 100% 可以拿 500 點；最早完成的前三名另外加 300／200／100 點。", "有以前的作業沒補完，就不發點數。", "想在商城買東西，先把實體點數交給老師充值。", "角色第一次選好後，要換角色或職業需要用道具。", `點數可以換討伐幣：${SWAP_RATE} 點換 1 P，每週最多換 ${SWAP_CAP} P，換了不能換回。`]) +
            page("👕", "造型", ["用討伐幣 P 在商城購買，只改外觀，不加攻擊力。", "男生版和女生版要分開買，兩種都可以買。", "只能穿跟目前角色性別一樣的版本，在「換造型」更換。"]);
    };

    const giftText = g => g.coins || g.shards ? [g.coins ? `${g.coins} P` : "", g.shards ? `${g.shards} 片碎片` : ""].filter(Boolean).join("、") : `0　${GIFT_ZERO}`;
    const giftLog = (list, launch) => {
        const got = (list || []).filter(g => g.opened).concat(launch ? [Object.assign({ name: "開服禮寶箱" }, launch)] : []);
        return `<p class="text-[11px] font-bold text-slate-600">💝 禮包紀錄<span class="font-normal text-slate-400">　打開過 ${got.length} 個</span></p>` + (got.length
            ? got.map(g => `<div class="flex items-center gap-2 rounded-lg border border-slate-200 p-2 text-[11px]"><span class="min-w-0 flex-1"><span class="block font-bold text-slate-700">${escHtml_(g.name)}</span><span class="block text-[10px] text-slate-400">${g.date ? `${escHtml_(g.date.slice(5))} 領取` : ""}</span></span><span class="shrink-0 font-bold ${g.coins || g.shards ? "text-amber-700" : "text-rose-600"}">${giftText(g)}</span></div>`).join("")
            : `<p class="text-center text-[11px] text-slate-500">還沒有打開過禮包</p>`);
    };

    // 角色內容放在彈出視窗，點學生端頭像才打開
    function showPanel(box) {
        const on = !!openSid && (openSid === GM ? isTeacherLoggedIn : openSid === loggedInStudentId);
        box.classList.toggle("hidden", !on);
        document.body.style.overflow = on ? "hidden" : "";
    }
    // 頭像只顯示等級；遊戲入口「每週討伐」放在兩張 KPI 卡下面（整排）
    // 碎片分月份，學生自己按「解鎖」；多的用轉換器＋50 P 轉成萬用碎片，只能補以前月份。規則要跟資料庫 private.game_bucket 一致
    const thisMonth = () => new Date(Date.now() + 3 * 36e5).toISOString().slice(0, 7) + "-01";   // 台灣時間、凌晨 5 點換日
    const dexState = (cards, unlocks, converts, now = thisMonth()) => {
        const got = {}, seen = new Set(), months = {};
        unlocks.forEach(u => got[u.monster] = true);
        cards.forEach(c => {
            const m = c.week.slice(0, 7) + "-01", b = bossWeek(c.week);
            const k = months[m] || (months[m] = { m, month: b.month, have: 0, latest: undefined });
            seen.add(b.month);
            k.have += shardsOf(c);
            if (!b.hidden && !c.gift) k.latest = b.boss;   // 禮包碎片只加片數，不影響當月下一隻是誰
        });
        const uni = Math.max(converts.length - unlocks.reduce((n, u) => n + u.uni, 0), 0);
        const buckets = Object.values(months).sort((a, b) => b.m.localeCompare(a.m)).map(k => {
            const have = Math.max(k.have - unlocks.filter(u => u.bucket === k.m).reduce((n, u) => n + u.cost - u.uni, 0) - converts.filter(x => x === k.m).length, 0);
            const next = [k.latest, ...THEMES[k.month][2]].find(x => x !== undefined && !got[x]);
            const targets = [[next, NEED]].filter(x => x[0] !== undefined).map(([monster, cost]) => {
                const fromUni = Math.max(cost - have, 0);
                return { monster, cost, fromUni, ok: !fromUni || (k.m < now && uni >= fromUni) };
            });
            return { m: k.m, month: k.month, have, targets, surplus: have > 0 && (k.m < now || !targets.length) };
        });
        return { got, seen, uni, buckets, ready: buckets.some(b => b.targets.some(x => x.ok)) };
    };
    // 稱號挑戰隱藏王：規則要跟資料庫 game_hidden_start／attack 一致（血量 2000＋每打倒一次 200、回擊 35%、每次 15～30）
    const HID_HP = 2000, BACK_RATE = 0.35;
    const titleTickets = (badges, used) => TITLES.map(x => x.key).filter(k => badges.includes(k) && !used.includes(k));
    const hidReady = (shards, got) => HIDDEN.filter(i => !got[i] && (shards[i] || 0) >= HIDDEN_NEED);   // 打倒才掉 1～3 片，滿 20 解鎖
    const hidDrop = () => 1 + Math.floor(Math.random() * 3);
    function makeEntry(last) {
        let btn = document.getElementById("gameEntry");
        if (btn) return btn;
        btn = document.createElement("button");
        btn.type = "button";
        btn.id = "gameEntry";
        btn.className = "relative col-span-2 flex items-center justify-center gap-3 py-4 rounded-xl border-2 border-rose-300 bg-gradient-to-b from-rose-500 to-orange-500 text-white shadow-sm active:scale-95";
        last.after(btn);
        return btn;
    }
    const entryLabel = `<span class="text-4xl leading-none">⚔️</span><span class="text-xl font-black tracking-widest">每週討伐</span>`;
    // 資料還沒回來就先放按鈕；這時點開顯示讀取中，資料到了自動換成角色畫面
    function showEntry(box, sid) {
        const last = document.getElementById("studentKpiLastCard");
        if (!last) return;
        const old = document.getElementById("gameEntry");
        if (old && old.dataset.sid === sid) return;
        const btn = makeEntry(last);
        btn.dataset.sid = sid;
        btn.innerHTML = entryLabel;
        btn.onclick = () => {
            panel = ""; openSid = sid;
            if (box.parentElement !== document.body) document.body.appendChild(box);
            box.className = "fixed inset-0 z-[9000] bg-slate-900/60 overflow-y-auto p-3";
            box.innerHTML = `<div class="bg-white rounded-xl p-6 shadow-xl max-w-md mx-auto text-center space-y-3"><p class="text-sm font-bold text-slate-600">⚔️ 角色資料讀取中…</p><button type="button" class="gameClose rounded-lg bg-slate-100 px-4 py-2 text-xs font-bold text-slate-600">關閉</button></div>`;
            box.querySelector(".gameClose").onclick = box.onclick = ev => { if (ev.target === box || ev.target.classList.contains("gameClose")) { openSid = null; showPanel(box); } };
            showPanel(box);
            window.renderGameCard_(true);
        };
    }
    function setAvatar(box, d) {
        const av = document.getElementById("studentAvatarContainer");
        const last = document.getElementById("studentKpiLastCard");
        let tag = document.getElementById("gameAvatarTag"), btn = document.getElementById("gameEntry");
        if (!d) {
            if (tag) tag.remove();
            if (btn) btn.remove();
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
        btn = makeEntry(last);
        btn.dataset.sid = loggedInStudentId;
        const newGift = (d.gifts || []).some(g => !g.opened);
        btn.innerHTML = `${entryLabel}${newGift ? `<span class="rounded-full bg-white px-2 py-0.5 text-xs font-black text-rose-600">有禮包！</span>` : ""}${newGift || d.weeks.some(w => w.canClaim) || (d.ranks || []).some(r => r.canClaim) || (d.quests || []).some(q => q.canClaim) || (d.unclaimed || []).length || dexState(d.cards || [], d.unlocks || [], d.converts || []).ready || hidReady((d.hidden || {}).shards || {}, dexState([], d.unlocks || [], []).got).length || (d.hidden && titleTickets(d.badges || [], d.hidden.usedBadges).length) ? `<span class="absolute -top-2 -right-1 text-2xl">🎁</span>` : ""}`;
        btn.onclick = () => { panel = ""; openSid = loggedInStudentId; showPanel(box); window.renderGameCard_(true); };
    }
    // 登出或換人時把視窗收掉
    setInterval(() => {
        const top = document.getElementById("topupCard");
        if (top && !isTeacherLoggedIn) top.remove();
        const box = document.getElementById("gameCard");
        if (box && openSid && (openSid === GM ? !isTeacherLoggedIn : openSid !== loggedInStudentId)) { openSid = null; showPanel(box); }
    }, 1000);

    window.renderGameCard_ = async function (force) {
        const box = document.getElementById("gameCard");
        const sid = loggedInStudentId;
        if (!box) return;
        if (!sid || busy || openSid === GM) return;
        const cls = currentViewClass_() || (window.appData.tasks.find(t => t.studentId === sid) || {}).classId;
        if (!cls) { setAvatar(box, null); return; }
        const key = sid + cls + window.appData.tasks.filter(t => t.studentId === sid).map(t => t.id + t.teacherStatus + t.studentChecked).join();
        if (!force && key === lastKey && Date.now() - lastAt < 60000) return;
        showEntry(box, sid);
        busy = true;
        const { data, error } = await sb.rpc("game_state", { p_student_id: sid, p_class: cls });
        busy = false;
        if (sid !== loggedInStudentId) return;
        if (error) { setAvatar(box, null); console.warn("game_state", error.message); return; }
        lastKey = key; lastAt = Date.now();
        draw(box, cls, data);
    };

    const trials = {};   // 老師試玩紀錄：重新整理就清掉（GM 角色另外存在這台裝置）

    /* GM 測試角色（老師端「討伐」）：依老師帳號存在 game_gm，換裝置可接續；不碰學生資料。
       新功能先用 real.gm 判斷，只讓 GM 看到；使用者確認後才拿掉判斷開放給學生 */
    const gmFresh = () => ({ gifts: [], lv: 1, late: false, look: null, job: null, cards: [], gear: [], skins: [], swapped: 0, swapWeek: "", swapUsed: 0, wallet: { balance: 100000, look: 0, job: 0, converter: 0, converterWeek: 0 } });
    let gmQueue = Promise.resolve();   // 照順序存，避免舊資料蓋掉新的
    const gmSave = () => {
        const state = JSON.parse(JSON.stringify(trials[GM]));
        gmQueue = gmQueue.then(async () => {
            const { error } = await sb.rpc("game_gm_save", { p_state: state });
            if (error) console.warn("game_gm_save", error.message);
        }).catch(e => console.warn("game_gm_save", e));
    };
    let gmShop = {};
    const gmState = t => {
        const now = new Date(Date.now() + 3 * 36e5);   // 台灣時間、凌晨 5 點換日
        now.setUTCDate(now.getUTCDate() - (now.getUTCDay() + 6) % 7);
        const week = now.toISOString().slice(0, 10), lv = t.job ? t.lv : Math.min(t.lv, 10);
        const need = l => 100 * (l - 1) + 25 * (l - 1) * (l - 2);
        return { gm: true, shop: gmShop, level: lv, xp: need(t.lv), xpRaw: need(t.lv), xpInto: 0, xpNeed: need(lv + 1) - need(lv), trophies: 0, coins: 20000,
            overdue: t.late ? [{ subject: "國語", title: "測試用欠項", date: week, status: "" }] : [],
            weeks: [{ weekStart: week, hp: 100, damage: 0, hpMax: 3000, hpNow: 3000, share: 0, mine: 0, swings: 12, hits: [], attackOpen: true, claimed: false, open: false, win: false, canClaim: false, jobPct: 8 }],
            quests: Object.keys(QUESTS).map(key => ({ weekStart: week, key, have: 1, need: 1, claimed: false, canClaim: true })),
            gift: { shards: 2, coins: 10 }, ranks: [], penalties: [], badges: [], unclaimed: [], unlocks: [], converts: [], cards: (t.gifts || []).filter(g => g.opened && g.shards).map(g => ({ week: g.date, shards: g.shards, gift: true })), gear: [], hidden: { shards: {}, fight: null, run: null, usedBadges: [] },
            gifts: t.gifts || [] };
    };
    // GM 的出手是範例數字（實際傷害由資料庫計算）
    const gmSwings = lv => Array.from({ length: 12 }, (_, i) => {
        const kind = i % 7 === 6 ? "miss" : i % 4 === 3 ? "crit" : "hit";
        return { kind, n: kind === "miss" ? 0 : Math.round(50 * (1 + Math.min(lv * 0.02, 0.5)) * (kind === "crit" ? 1.8 : 1) * (0.85 + Math.random() * 0.3)) };
    });
    async function openGm(ev) {
        const box = document.getElementById("gameCard"), btn = ev.currentTarget;
        if (!box || !isTeacherLoggedIn) return;
        btn.disabled = true;
        await gmQueue;   // 剛才的進度先存完再讀
        const { data, error } = await sb.rpc("game_gm_load");
        gmShop = ((await sb.rpc("game_shop_settings_get")).data || {}).items || {};
        btn.disabled = false;
        if (error) return alert("GM 角色讀取失敗：" + error.message);
        trials[GM] = Object.assign(gmFresh(), data || {});
        delete trials[GM].hidMsg;   // 上次的戰鬥結果不留到下次打開
        panel = ""; openSid = GM;
        draw(box, "", gmState(trials[GM]));
    }

    function draw(box, cls, real) {
        if (real.gm) { real = gmState(trials[GM] || (trials[GM] = gmFresh())); gmSave(); }
        const sid = real.gm ? GM : loggedInStudentId;
        const t = trials[sid] || (trials[sid] = { look: null, job: null, cards: [], gear: [], wallet: { balance: 10000, look: 0, job: 0, converter: 0, converterWeek: 0 } });
        const d = Object.assign({}, real, { wallet: isTeacherLoggedIn ? t.wallet : real.wallet, look: t.look || real.look, job: t.job || real.job, cards: (real.cards || []).concat(t.cards), trophies: real.trophies + t.cards.length });
        const need = l => 100 * (l - 1) + 25 * (l - 1) * (l - 2);
        if (isTeacherLoggedIn && !real.gm && (t.boost || (t.job && !real.job && real.level >= 10))) {   // 試玩：模擬 Lv.10 與轉職後用溢出經驗升級
            const xp = t.boost ? Math.max(real.xp || 0, 3400) : real.xp;
            const up = Math.floor((Math.sqrt(5625 + 100 * xp) - 75) / 50) + 1;
            d.level = d.job ? up : Math.min(up, 10);
            d.xpInto = xp - need(d.level); d.xpNeed = need(d.level + 1) - need(d.level);
        }
        const into = () => Math.min(Math.round(d.xpInto / d.xpNeed * 100), 100), locked = d.overdue.length > 0;
        const own = (real.gear || []).concat(isTeacherLoggedIn ? t.gear : []);
        // 試玩多給 3000 P；試開寶箱的碎片 × 10 也算進去
        const trialQuests = isTeacherLoggedIn ? t.quests || [] : [];
        const quests = (real.quests || []).map(q => trialQuests.includes(q.weekStart + q.key) ? Object.assign({}, q, { claimed: true, canClaim: false }) : q);
        const coins = isTeacherLoggedIn ? (real.coins || 0) + 5 * trialQuests.length + 3000 + chestCoins(d.trophies) - chestCoins(real.trophies) + t.cards.reduce((n, c) => n + shardsOf(c) * 10, 0) - GEAR.filter(g => t.gear.includes(g[1])).reduce((n, g) => n + g[3], 0) + TIERS.flatMap(x => x[3]).concat(ACHIEVEMENTS).filter(x => (t.claimed || []).includes(x[0])).reduce((n, x) => n + x[2], 0) + 200 * (t.unlocked || []).filter(u => HIDDEN.includes(u.monster)).length - 50 * (t.converts || []).length - SKINS.flatMap(x => SKIN_SEX.map(([g]) => [`${x[0]}-${g}`, x[2]])).filter(([id]) => (t.skins || []).includes(id)).reduce((n, [id, price]) => n + ((t.skinPaid || {})[id] ?? price), 0) + (t.swapped || 0) + (real.gm ? (real.gifts || []).filter(g => g.opened).reduce((n, g) => n + g.coins, 0) : 0) : (real.coins || 0);
        const gear = GEAR.map(([lv, key, name, price, atk]) => {
            const has = own.includes(key), open = d.level >= lv, can = !has && open && coins >= price;
            return `<div class="text-center rounded-lg border p-1 ${has ? "border-amber-400 bg-amber-50" : "border-slate-100"} ${open || has ? "" : "opacity-40 grayscale"}">${art("gear-" + key, "h-9 w-full object-contain")}<div class="text-[10px] font-bold text-slate-600">${name}</div><div class="text-[10px] text-rose-600">攻擊 +${atk}%</div>${has ? `<div class="text-[10px] font-bold text-emerald-600 py-0.5">✓ 已裝備</div>` : open ? `<button type="button" data-gear="${key}" data-name="${name}" data-price="${price}" ${can ? "" : "disabled"} class="gameGear w-full text-[10px] font-bold rounded-md py-0.5 ${can ? "bg-amber-500 text-white" : "bg-slate-100 text-slate-400"}">${price} P</button>` : `<div class="text-[10px] text-slate-500 py-0.5">Lv.${lv}・${price}P</div>`}</div>`;
        }).join("");
        if (!JOBS.some(j => j[0] === d.job)) d.job = null;
        const jobName = (JOBS.find(j => j[0] === d.job) || [0, "見習生"])[1];
        const look = d.look || "boy", mine = true;
        const trialUnlocks = isTeacherLoggedIn ? t.unlocked || [] : [], trialConverts = isTeacherLoggedIn ? t.converts || [] : [];
        const unlocks = (real.unlocks || []).concat(trialUnlocks), converts = (real.converts || []).concat(trialConverts);
        const dex = dexState(d.cards || [], unlocks, converts), { got, seen, buckets, uni } = dex, canUnlock = dex.ready;
        const open = Object.keys(got).length;
        const hid = (isTeacherLoggedIn && t.hidden) || real.hidden || { fight: null, run: null, usedBadges: [] };
        const hidMap = hid.shards || {};
        const nConv = (isTeacherLoggedIn ? t.wallet.converter : (real.wallet || {}).converter) || 0;
        const bucketRows = buckets.filter(b => b.targets.length || b.have).map(b => {
            const btns = b.targets.map(x => x.ok
                ? `<button type="button" data-month="${b.m}" data-monster="${x.monster}" data-cost="${x.cost}" data-uni="${x.fromUni}" class="gameUnlock w-full rounded-lg bg-amber-500 py-2 text-xs font-black text-white">🔓 解鎖 ${MONSTERS[x.monster]}（${x.cost} 片${x.fromUni ? `，含萬用 ${x.fromUni}` : ""}）</button>`
                : `<div><p class="text-[10px] text-slate-500 mb-0.5">${HIDDEN.includes(x.monster) ? "✨隱藏王" : "下一隻"}　${b.have}/${x.cost}${b.m < thisMonth() ? "（不夠的可用萬用碎片補）" : ""}</p><div class="h-1.5 bg-slate-100 rounded-full overflow-hidden"><div class="h-full bg-amber-500" style="width:${Math.min(b.have / x.cost, 1) * 100}%"></div></div></div>`).join("");
            const conv = b.surplus && !b.targets.some(x => x.ok) ? `<button type="button" data-month="${b.m}" class="gameConvert w-full rounded-lg border py-1.5 text-[11px] font-bold ${nConv && coins >= 50 ? "border-violet-400 bg-violet-50 text-violet-700" : "border-slate-200 text-slate-400"}" ${nConv && coins >= 50 ? "" : "disabled"}>✨ 多的碎片轉 1 片萬用（轉換器 1 個＋50 P，持有 ${nConv} 個）</button>` : "";
            return `<div class="rounded-lg border border-slate-200 p-2 space-y-1"><p class="text-[11px] font-bold text-slate-600">${b.month + 1}月碎片　${b.have} 片</p>${btns}${conv}</div>`;
        }).join("");
        const shardBar = `<div class="space-y-1 mb-1"><p class="text-[11px] font-bold text-violet-700">✨ 萬用碎片 ${uni} 片<span class="font-normal text-slate-400">　只能補以前月份的怪</span></p>${bucketRows}${HIDDEN.filter(i => !got[i] && hidMap[i]).map(i => hidMap[i] >= HIDDEN_NEED ? `<button type="button" data-monster="${i}" class="hidUnlock w-full rounded-lg bg-amber-500 py-2 text-xs font-black text-white">🔓 解鎖 ${MONSTERS[i]}（+200 P、攻擊 +3%）</button>` : `<p class="text-[11px] font-bold text-violet-700">✨ 隱藏王碎片　${hidMap[i]}/20</p>`).join("")}<p class="text-[10px] text-slate-500">碎片看貢獻和完成率；當月碎片開當月的怪，多的可到商城買轉換器轉成萬用碎片</p></div>`;
        // 稱號由資料庫結算（real.badges）；拿到的攻擊加成全部累加（上限 30%），掛哪個不影響。老師試玩時稱號全部開放預覽
        // 成就要學生自己點「領取」才算拿到（P、稱號、攻擊）
        const mineNow = isTeacherLoggedIn ? t.claimed || [] : [];
        const badges = (real.badges || []).concat(mineNow);
        const waiting = (real.unclaimed || []).concat(isTeacherLoggedIn ? (t.trial || []).filter(k => !(real.badges || []).includes(k) && !(real.unclaimed || []).includes(k)) : []).filter(k => !mineNow.includes(k));
        const earned = TITLES.filter(x => badges.includes(x.key)).map(x => x.name);
        const titles = isTeacherLoggedIn ? TITLES.map(x => x.name) : earned;
        const chosen = isTeacherLoggedIn && t.title !== undefined ? t.title : real.title;
        const title = chosen === "" ? "" : titles.includes(chosen) ? chosen : (PRIZES.filter(p => d.trophies >= p[0]).pop() || [])[2] || "";
        const titleAtk = Math.min(TITLES.filter(x => badges.includes(x.key)).reduce((n, x) => n + x.atk, 0), 30);
        const tickets = titleTickets(badges, hid.usedBadges), fight = hid.fight && !got[hid.fight.monster] ? hid.fight : null;
        const run = hid.run && !hid.run.ended ? hid.run : null, won = fight && fight.dmg >= fight.hp, live = fight && !won;
        const ready = hidReady(hidMap, got), hidAtk = 3 * HIDDEN.filter(i => got[i]).length;
        const showHidden = tickets.length || run || ready.length || (hid.run && t.hidMsg);
        const bar = (v, max, color) => `<div class="h-2.5 bg-slate-100 rounded-full overflow-hidden"><div class="h-full ${color}" style="width:${Math.max(v / max * 100, 0)}%"></div></div>`;
        const hidBoss = hid.fight ? hid.fight.monster : null;
        const hidSec = `<div class="rounded-xl border-2 border-violet-300 bg-violet-50 p-3 space-y-2">
            <p class="text-xs font-black text-violet-700">✨ 隱藏王挑戰<span class="font-normal text-slate-500">　剩 ${tickets.length} 次挑戰機會</span><button type="button" class="hidClose float-right rounded-lg bg-white border border-violet-300 px-2 py-0.5 text-[11px] font-bold text-violet-700">✕ 關閉</button></p>
            ${hidBoss !== null ? `<div class="flex justify-between text-[11px] font-bold text-slate-700"><span>${MONSTERS[hidBoss]}</span><span class="hidHp">HP ${Math.max(hid.fight.hp - hid.fight.dmg, 0)} / ${hid.fight.hp}</span></div>
                <div class="gameHidden relative h-28 flex items-end justify-center">${monArt(hidBoss, "h-24 object-contain" + (won ? " grayscale opacity-50" : ""), "text-6xl")}</div>
                ${bar(hid.fight.hp - hid.fight.dmg, hid.fight.hp, "bg-violet-600")}
                <p class="text-[11px] text-slate-600">隱藏王碎片 <b class="text-violet-700">${hidMap[hidBoss] || 0} / 20</b><span class="text-slate-400">　打倒才掉 1～3 片</span></p>` : `<p class="text-center text-4xl">❓</p>`}
            ${run ? `<div><p class="meHp text-[11px] font-bold text-emerald-700 mb-0.5">❤️ 你的血量 ${run.myHp} / ${run.maxHp}</p>${bar(run.myHp, run.maxHp, "bg-emerald-500")}</div>` : ""}
            ${t.hidMsg ? `<p class="text-center text-xs font-bold text-slate-700">${t.hidMsg}</p>` : ""}
            ${ready.map(i => `<button type="button" data-monster="${i}" class="hidUnlock w-full rounded-xl bg-amber-500 py-3 text-sm font-black text-white">🔓 解鎖 ${MONSTERS[i]}（+200 P、攻擊 +3%）</button>`).join("")}
            ${run ? `<button type="button" class="hidAttack w-full rounded-xl bg-violet-600 py-3 text-base font-black text-white active:scale-95">⚔️ 攻擊！</button>`
                : tickets.length ? `<button type="button" data-badge="${tickets[0]}" class="hidStart w-full rounded-xl bg-violet-600 py-3 text-sm font-black text-white">✨ 開戰（${live ? "接續上次" : "出現一隻隱藏王"}）</button>
                    <p class="text-[10px] text-slate-500">攻擊次數看上週完成的項目；王會回擊，血歸零就結束，王的血量會保留到下次。</p>`
                : `<p class="text-center text-[11px] text-slate-500">再領一個稱號就能繼續挑戰</p>`}</div>`;
        const badgeRow = (key, name, about, gain, style, has = badges.includes(key), can = waiting.includes(key)) => `<div class="flex items-center gap-2 rounded-lg border p-1.5 ${has ? style : can ? "border-amber-400 bg-amber-100" : "border-slate-100 bg-white"}"><span class="text-base leading-none">${has ? "✅" : can ? "🎉" : "🔒"}</span><span class="min-w-0 flex-1"><span class="block text-[11px] font-bold ${has ? "" : "text-slate-600"}">${name}</span><span class="block text-[10px] text-slate-500">${about}</span></span><span class="shrink-0 text-right text-[10px] font-bold text-slate-500">${gain}</span>${can ? `<button type="button" data-badge="${key}" class="gameBadge shrink-0 rounded-lg bg-amber-500 px-3 py-1.5 text-[11px] font-bold text-white">領取</button>` : ""}</div>`;
        const feats = `<p class="text-[11px] font-bold text-slate-600">🏆 成就　稱號攻擊 <b class="text-rose-600">+${titleAtk}%</b><span class="font-normal text-slate-400">（拿到就累加，上限 30%）</span>${hidAtk ? `　隱藏王圖鑑 <b class="text-rose-600">+${hidAtk}%</b>` : ""}</p>
            ${TIERS.map(([tier, atk, style, list]) => `<details class="rounded-lg border p-1.5 ${style}" ${tier !== "史詩" || list.some(x => waiting.includes(x[0])) ? "open" : ""}><summary class="cursor-pointer text-[11px] font-bold">${tier}稱號　攻擊 +${atk}%　${list.filter(x => badges.includes(x[0])).length}/${list.length}</summary>
                <div class="mt-1 space-y-1">${list.map(([key, name, p, about]) => badgeRow(key, name, about, `+${atk}%${p ? `<br><span class="text-amber-600">${p} P</span>` : ""}`, style)).join("")}</div></details>`).join("")}
            <div class="space-y-1"><p class="text-[11px] font-bold text-slate-600">一般成就　${ACHIEVEMENTS.filter(x => badges.includes(x[0])).length}/${ACHIEVEMENTS.length}</p>
                ${ACHIEVEMENTS.map(([key, name, p, about]) => badgeRow(key, name, about, `<span class="text-amber-600">${p} P</span>`, "border-emerald-300 bg-emerald-50 text-emerald-700")).join("")}</div>`;
        const titleBtn = (v, label) => `<button type="button" data-title="${v}" class="gameTitle rounded-lg border px-2 py-1.5 text-[11px] font-bold ${title === v ? "border-amber-400 bg-amber-100 text-amber-700" : "border-slate-200 bg-white text-slate-600"}">${label}</button>`;
        const titlePick = `<p class="text-[11px] font-bold text-slate-600">🏅 選擇稱號${isTeacherLoggedIn ? `<span class="font-normal text-slate-400">　老師試玩：全部開放預覽</span>` : ""}</p>
            <div class="flex flex-wrap gap-1">${titleBtn("", "不掛稱號")}${titles.map(n => titleBtn(n, n)).join("")}</div>`;
        const cell = i => `<div class="rounded-lg border border-slate-100 p-1 text-center">${monArt(i, "h-10 mx-auto object-contain" + (got[i] ? "" : " brightness-0 opacity-20"))}<div class="text-[10px] text-slate-500">${got[i] ? MONSTERS[i] : "？？？"}</div></div>`;
        const thisWeek = bossWeek((d.weeks || [])[0]?.weekStart || new Date().toISOString().slice(0, 10));
        const secret = HIDDEN;
        const book = `<div><p class="text-[11px] font-bold text-slate-600 mb-1">怪物圖鑑　已收集 ${open} 隻</p>${shardBar}
            ${THEMES.map(([name, award, ids], m) => {
                const n = ids.filter(i => got[i]).length, now = m === thisWeek.month;
                return `<details class="rounded-lg border ${n === ids.length ? "border-amber-400 bg-amber-50" : "border-slate-200"} p-1.5 mb-1"${now ? " open" : ""}>
                    <summary class="text-[11px] font-bold text-slate-600 cursor-pointer">${m + 1}月 ${name}　${n}/${ids.length}${n === ids.length ? `　🏅${award}` : ""}</summary>
                    <div class="grid grid-cols-4 gap-1 mt-1">${ids.map(cell).join("")}</div></details>`;
            }).join("")}
            ${secret.length ? `<div class="rounded-lg border border-violet-300 bg-violet-50 p-1.5"><p class="text-[11px] font-bold text-violet-700">✨ 隱藏王<span class="font-normal text-slate-500">　打倒才掉碎片：稱號挑戰 1～3、第 5 週全班王 1～5，滿 20 解鎖；每隻 +200 P、攻擊 +3%</span></p><div class="grid grid-cols-4 gap-1 mt-1">${secret.map(cell).join("")}</div></div>` : ""}</div>`;
        const rewards = `<div><p class="text-[11px] font-bold text-slate-600 mb-1">寶箱累積獎勵</p>
            <div class="grid grid-cols-3 gap-1">${PRIZES.map(([need, img, t, item]) => `<div class="rounded-lg border p-1 text-center ${d.trophies >= need ? "border-amber-400 bg-amber-50" : "border-slate-100 opacity-40 grayscale"}">${art(img, "h-8 mx-auto object-contain")}<div class="text-[10px] font-bold text-slate-600">${item}</div><div class="text-[10px] font-bold text-amber-600">+${chestCoins(need) - chestCoins(need - 1)} P</div><div class="text-[10px] text-slate-500">${d.trophies >= need ? "稱號：" + t : need + " 個寶箱"}</div></div>`).join("")}</div></div>`;
        let pick = "";
        if (!d.job) {
            const can = true;
            pick = `<div><p class="text-[11px] font-bold text-slate-600 mb-1">一轉：選一個職業（選了不能改）｜轉職後攻擊 +10%</p>
                <div class="space-y-1">${JOBS.map(([k, n, about]) => `<button type="button" data-job="${k}" data-name="${n}" ${can ? "" : "disabled"} class="gameJob w-full flex items-center gap-2 text-left rounded-lg border p-1.5 ${can ? "border-amber-400 bg-amber-50" : "border-slate-100 " + (d.level >= 10 ? "" : "opacity-60 grayscale")}">${art(`job-${k}-${look}`, "h-14 w-14 shrink-0 object-contain")}<span class="min-w-0"><span class="block text-xs font-bold text-slate-700">${n}</span><span class="block text-[10px] text-slate-500">${about}</span></span></button>`).join("")}</div></div>`;
        }
        const side = (k, icon, label, extra) => `<button type="button" data-panel="${k}" class="gameMenu relative w-full rounded-xl border-2 py-2 bg-white/90 border-white text-slate-700 shadow-sm ${extra || ""}"><span class="block text-xl leading-none">${icon}</span><span class="block text-[11px] font-bold mt-1">${label}</span></button>`;
        const questDot = quests.some(q => q.canClaim) ? `<span class="absolute -top-1 -right-1 w-3 h-3 rounded-full bg-rose-500"></span>` : "";
        const dot = d.weeks.some(w => w.canClaim) || (d.ranks || []).some(r => r.canClaim) ? `<span class="absolute -top-1 -right-1 w-3 h-3 rounded-full bg-rose-500"></span>` : "";
        const ownSkins = (real.skins || []).concat(isTeacherLoggedIn ? t.skins || [] : []);
        const mySkins = SKINS.filter(x => ownSkins.includes(`${x[0]}-${look}`)).map(x => x[0]);   // 目前性別穿得到的
        const wearing = isTeacherLoggedIn && t.skin !== undefined ? t.skin : real.skin;
        const skin = mySkins.includes(wearing) ? wearing : "";
        const jobArt = d.job ? `job-${d.job}-${look}` : "novice-" + look;
        const skinPick = `<p class="text-[11px] font-bold text-slate-600">👕 換造型<span class="font-normal text-slate-400">　只改外觀，不影響攻擊力</span></p>
            <div class="grid grid-cols-3 gap-1">${[["", "原本造型"]].concat(SKINS.filter(x => mySkins.includes(x[0]))).map(([k, n]) => `<button type="button" data-skin="${k}" class="gameSkin rounded-lg border-2 p-1 ${skin === k ? "border-indigo-500 bg-indigo-50" : "border-slate-100"}">${art(k ? `skin-${k}-${look}` : jobArt, "h-24 w-full object-contain")}<span class="block text-[11px] font-bold text-slate-600">${n}</span></button>`).join("")}</div>${mySkins.length < SKINS.length ? `<p class="text-[10px] text-slate-500">還沒有的造型請到 🛒 商城購買</p>` : ""}`;
        const hero = `<div class="rounded-xl bg-gradient-to-b from-sky-100 to-lime-100 p-2">
            <div class="grid grid-cols-[4.5rem_1fr_4.5rem] gap-2 items-center">
                <div class="space-y-2">${side("gear", "🛡️", "裝備")}${side("book", "📖" + (canUnlock ? `<span class="absolute -top-1 -right-1 w-3 h-3 rounded-full bg-rose-500"></span>` : ""), "怪物圖鑑")}${side("reward", "🎁" + dot, "寶箱獎勵")}${side("skin", "👕", "換造型")}</div>
                <div class="text-center">${art(skin ? `skin-${skin}-${look}` : jobArt, "h-36 w-full object-contain")}
                    ${title ? `<p class="text-xs font-bold text-slate-700 mt-1">【${title}】</p>` : ""}
                    ${titles.length ? `<button type="button" data-panel="title" class="gameMenu mt-1 rounded-full border border-white bg-white/90 px-2 py-0.5 text-[10px] font-bold text-slate-600">🏅 換稱號</button>` : ""}</div>
                <div class="space-y-2">${side("boss", "👹", "週王", "")}${side("quest", "📋" + questDot, "週任務")}${side("feat", "🏆" + (waiting.length ? `<span class="absolute -top-1 -right-1 min-w-[1.1rem] rounded-full bg-rose-500 px-1 text-[11px] leading-[1.1rem] text-white">${waiting.length}</span>` : ""), "成就")}${GIFT_OPEN || real.gm ? side("gifts", "💝", "禮包紀錄") : ""}${d.level >= 10 && !d.job ? side("job", "✨", "一轉", "!bg-amber-300 !border-amber-500") : ""}</div>
            </div></div>`;
        const questRow = q => {
            const [icon, name, about] = QUESTS[q.key], done = q.have >= q.need;
            return `<div class="flex items-center gap-2 rounded-lg border p-2 ${q.canClaim ? "border-amber-400 bg-amber-100" : q.claimed ? "border-emerald-300 bg-emerald-50" : "border-slate-200"}">
                <span class="text-xl">${icon}</span><span class="min-w-0 flex-1"><span class="block text-xs font-bold text-slate-700">${name}<span class="font-normal text-slate-400">　${q.have} / ${q.need}</span></span><span class="block text-[10px] text-slate-500">${about}</span></span>
                ${q.claimed ? `<span class="shrink-0 text-[11px] font-bold text-emerald-600">✅ 已領</span>`
                    : q.canClaim ? `<button type="button" data-week="${q.weekStart}" data-key="${q.key}" class="gameQuest shrink-0 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-black text-white">領 5 P</button>`
                    : `<span class="shrink-0 text-[11px] font-bold text-slate-400">${done ? "✔" : "5 P"}</span>`}</div>`;
        };
        const questWeek = quests.map(q => q.weekStart).sort().pop();   // 週二才換新，週一拿到的最新一週是上週
        const questSec = `<p class="text-[11px] font-bold text-slate-600">📋 本週任務<span class="font-normal text-slate-400">　老師審核通過才算完成；每週二重置</span></p>
            ${quests.filter(q => q.weekStart === questWeek).map(questRow).join("")}
            ${quests.some(q => q.weekStart !== questWeek) ? `<p class="pt-1 text-[11px] font-bold text-rose-600">上週還沒領（週二以前）</p>${quests.filter(q => q.weekStart !== questWeek).map(questRow).join("")}` : ""}`;
        const wal = d.wallet || { balance: 0, look: 0, job: 0 };
        // 可一次買 1～99 個；上限同時看餘額與本週剩餘次數
        const shopRow = (item, name, about, price, ok, why, picker, left = 99) => {
            const cfg = shopCfg(real.shop, item);
            price = cfg.price;
            if (!cfg.on && !wal[item]) return "";   // 下架：手上還有道具的仍可使用
            const max = Math.min(99, left, Math.floor(wal.balance / price)), can = cfg.on && ok && max >= 1;
            const step = (v, label) => `<button type="button" data-step="${v}" class="gameStep h-8 w-8 rounded-lg border border-slate-200 bg-white text-base font-bold text-slate-600">${label}</button>`;
            return `<div class="rounded-lg border border-slate-200 p-2">
            <div class="flex items-center gap-2">${itemIcon(item, "h-14 w-16")}<span class="min-w-0 flex-1"><span class="block text-xs font-bold text-slate-700">${name}${wal[item] ? `　持有 ${wal[item]}` : ""}</span><span class="block text-[10px] text-slate-500">${ok ? about : why}</span><span class="block text-[11px] font-bold text-amber-600">${cfg.on ? `${price} 點／個` : "已下架"}</span></span>
            ${can || !cfg.on ? "" : `<button type="button" disabled class="shrink-0 text-xs font-bold px-3 py-1.5 rounded-lg bg-slate-100 text-slate-400">${price} 點</button>`}</div>
            ${can ? `<div class="mt-2 flex items-center justify-end gap-1">${step(-1, "−")}<input type="number" inputmode="numeric" min="1" max="${max}" value="1" aria-label="${name}數量" class="gameQty h-8 w-14 rounded-lg border border-slate-200 text-center text-sm font-bold">${step(1, "＋")}
                <button type="button" data-buy="${item}" data-name="${name}" data-price="${price}" class="gameBuy ml-1 h-8 min-w-[7rem] rounded-lg bg-amber-500 px-3 text-xs font-bold text-white">購買 ${price} 點</button></div>` : ""}
            ${ok && wal[item] ? `<div class="flex flex-wrap gap-1 mt-2">${picker}</div>` : ""}</div>`;
        };
        const useBtn = (item, v, label) => `<button type="button" data-item="${item}" data-v="${v}" data-name="${label}" class="gameUse text-[11px] font-bold px-2 py-1 rounded-md bg-indigo-600 text-white">改成${label}</button>`;
        const other = look === "boy" ? ["girl", "女生"] : ["boy", "男生"];
        const shop = `<div class="space-y-1"><p class="text-[11px] font-bold text-slate-600">🛒 商城　餘額 <b class="text-amber-600">${wal.balance}</b> 點<span class="font-normal text-slate-400">（把實體點數交給老師充值）</span></p>
            ${shopRow("look", "角色變換卡", "男女角互換，限 Lv.10 以前使用", 2000, d.level < 10, "Lv.10 之後不能換角色", useBtn("look", other[0], other[1]))}
            ${shopRow("job", "轉職變更卡", "更換一轉職業", 5000, d.level >= 10 && !!d.job, "Lv.10 一轉之後才能使用", JOBS.filter(j => j[0] !== d.job).map(j => useBtn("job", j[0], j[1])).join(""))}
            ${shopRow("converter", "萬用碎片轉換器", "多的碎片＋50 P 轉成萬用碎片，每週限買 5 個", 200, (wal.converterWeek || 0) < 5, "本週已買滿 5 個", "", 5 - (wal.converterWeek || 0))}
            ${(() => {
                const used = ((real.wallet || {}).swapWeek || 0) + (isTeacherLoggedIn && t.swapWeek === (real.weeks[0] || {}).weekStart ? t.swapUsed : 0);
                const max = Math.floor(Math.min(SWAP_CAP - used, wal.balance / SWAP_RATE) / 10) * 10;
                return `<div class="rounded-lg border border-slate-200 p-2 space-y-1"><p class="text-xs font-bold text-slate-700">🔄 點數換討伐幣<span class="font-normal text-slate-400">　${SWAP_RATE} 點＝1 P，換了不能換回</span></p>
                <p class="text-[11px] text-slate-500">本週已換 ${used} / ${SWAP_CAP} P</p>
                ${max > 0 ? `<div class="flex items-center gap-2"><select class="gameSwapQty h-8 flex-1 rounded-lg border border-slate-200 text-sm" aria-label="兌換數量">${Array.from({ length: max / 10 }, (_, i) => (i + 1) * 10).map(n => `<option value="${n}">${n * SWAP_RATE} 點 → ${n} P</option>`).join("")}</select><button type="button" class="gameSwap shrink-0 rounded-lg bg-amber-500 px-4 py-1.5 text-xs font-bold text-white">兌換</button></div>` : `<p class="text-[11px] font-bold text-slate-400">${used >= SWAP_CAP ? "本週已換滿" : "點數不足"}</p>`}</div>`;
            })()}
            <p class="pt-1 text-[11px] font-bold text-slate-600">👕 造型　討伐幣 <b class="text-amber-600">${coins}</b> P<span class="font-normal text-slate-400">　只改外觀，不加攻擊</span></p>
            ${SKINS.map(([k, n]) => {
                const { price, on } = shopCfg(real.shop, k), owned = SKIN_SEX.map(([g]) => ownSkins.includes(`${k}-${g}`));
                if (!on && !owned.includes(true)) return "";
                return `<div class="rounded-lg border border-slate-200 p-2"><p class="text-xs font-bold text-slate-700">${n}<span class="font-normal text-slate-400">　男女版分開買，只能穿目前性別的</span></p><div class="mt-1 grid grid-cols-2 gap-2">${SKIN_SEX.map(([g, label], i) => !on && !owned[i] ? "" : `<div class="rounded-lg border p-1 text-center ${g === look ? "border-amber-400 bg-amber-50" : "border-slate-100"}">${art(`skin-${k}-${g}`, "h-24 w-full object-contain")}<p class="text-[11px] font-bold text-slate-600">${label}</p>${owned[i] ? `<p class="py-1 text-[11px] font-bold text-emerald-600">✓ 已擁有${g === look ? "" : "（換性別才能穿）"}</p>` : `<button type="button" data-skinbuy="${k}-${g}" data-name="${n}（${label}）" data-price="${price}" ${coins >= price ? "" : "disabled"} class="gameSkinBuy w-full rounded-lg py-1.5 text-xs font-bold ${coins >= price ? "bg-amber-500 text-white" : "bg-slate-100 text-slate-400"}">購買 ${price} P</button>`}</div>`).join("")}</div></div>`; }).join("")}</div>`;
        // 老師試玩的貢獻％：這位學生（原本＋試玩）傷害 ÷ 全班目前總傷害，只顯示、不存檔
        const trialShare = (raw, cut) => {
            const all = raw.hpMax - raw.hpNow;
            return Math.round(100 * (all * raw.share / 100 + cut) / (all + cut));
        };
        const trialView = w => {
            const cut = isTeacherLoggedIn && (t.dmg || {})[w.weekStart];
            if (!cut || !w.hp) return w;
            const max = w.hpMax, now = Math.max(w.hpNow - cut, 0);
            return Object.assign({}, w, { share: trialShare(w, cut), mine: Math.max(w.mine, 1), swings: Math.max((t.list?.[w.weekStart]?.length || 0) - t.used[w.weekStart], 0), hpNow: now, damage: now ? Math.min(Math.floor(100 * (1 - now / max)), 99) : 100 });
        };
        const weeks = d.weeks.map((raw, i) => {
            const w = trialView(raw);
            if (i === 1 && !(w.open && w.hp)) return "";
            if (!w.hp) return `<p class="text-xs text-slate-500">本週的王不會出現（上週沒有派發項目）</p>`;
            const left = Math.max(w.hp - w.damage, 0), boss = monsterOf(w.weekStart);
            let foot;
            if (w.claimed) { const c = (d.cards || []).find(c => c.week === w.weekStart) || {}, base = shardsOf(c) - (c.bonus || 0);   // 加碼碎片另外顯示在下面
                foot = `<span class="text-emerald-600 font-bold">✅ 已領取 ${base} 片碎片、${10 * base} P${c.hidden ? `、✨隱藏王碎片 ${c.hidden} 片` : ""}</span>`; }
            else if (w.canClaim && !w.win) foot = `<button type="button" data-week="${w.weekStart}" class="gameClaim bg-amber-500 text-white font-bold px-4 py-2 rounded-lg">🎁 領取寶箱</button>`;
            else if (w.canClaim) foot = `<button type="button" data-week="${w.weekStart}" class="gameClaim bg-amber-500 text-white font-bold px-4 py-2 rounded-lg">🎁 領取寶箱</button>`;
            else if (locked) foot = `<span class="text-rose-600 font-bold">🔒 寶箱鎖住了：先把拖欠的項目補完</span>`;
            else if (!w.mine) foot = `<span class="text-slate-500">至少攻擊 1 次，才能分寶箱</span>`;
            else if (left) foot = `<span class="text-slate-500">沒打倒也有寶箱，下週一、二領</span>`;
            else foot = `<span class="text-slate-500">王倒下了！</span>`;
            const rk = (real.ranks || []).find(r => r.weekStart === w.weekStart);
            const rankLine = !rk ? "" : !rk.final ? `🏅 目前第 ${rk.rank} 名（週末結束才確定名次）`
                : !rk.shards ? `🏅 第 ${rk.rank} 名`
                : rk.claimed ? `✅ 第 ${rk.rank} 名加碼寶箱已領：${rk.shards} 片碎片、${5 * rk.shards} P`
                : locked ? `🔒 第 ${rk.rank} 名！補完拖欠項目才能領加碼寶箱`
                : rk.canClaim ? `<button type="button" data-week="${w.weekStart}" class="gameRank w-full rounded-lg bg-amber-500 py-2 text-xs font-black text-white">🏅 第 ${rk.rank} 名：領取加碼寶箱（${rk.shards} 片、${5 * rk.shards} P）</button>`
                : !w.claimed ? `🏅 第 ${rk.rank} 名！先領一般寶箱，再領加碼寶箱` : "";
            return `<div class="border border-slate-200 rounded-xl p-3 space-y-2">
                <div class="flex justify-between text-xs font-bold text-slate-700"><span>${i ? "上週" : "本週"}${bossWeek(w.weekStart).hidden ? "✨隱藏王" : "全班打王"}：${MONSTERS[boss]}</span><span class="gameHp">${left ? `HP ${w.hpNow ?? "?"} / ${w.hpMax ?? "?"}` : "已打倒"}</span></div>
                <p class="rounded-lg bg-amber-100 px-2 py-1 text-center text-[11px] font-bold text-amber-700">🔥 ${i ? "上週" : "本週"}加成職業：${JOBS.find(j => j[0] === weekJob(w.weekStart))[1]}　${d.job === weekJob(w.weekStart) ? `　你的攻擊 +${w.jobPct || 3}%` : "　攻擊 +3～8%"}<span class="block font-normal">依前一週 KPI：100% +8%、90% +6%、80% +4%、其他 +3%${d.job ? "" : "（一轉後才有）"}</span></p>
                <div class="gameBoss relative h-24 flex items-end justify-center cursor-pointer" data-hits='${JSON.stringify(w.hits || [])}'>${monArt(boss, "h-16 object-contain" + (left ? "" : " grayscale opacity-50"), "text-6xl")}</div>
                <div class="h-2.5 bg-slate-100 rounded-full overflow-hidden"><div class="gameBar h-full bg-rose-500 transition-all duration-300" style="width:${left / w.hp * 100}%"></div></div>
                ${w.attackOpen || (isTeacherLoggedIn && !i) ? (left && (w.swings || (isTeacherLoggedIn && !(t.used || {})[w.weekStart]))
                    ? `<button type="button" data-week="${w.weekStart}" class="gameAttack w-full bg-rose-500 text-white font-black text-base py-3 rounded-xl active:scale-95">⚔️ 攻擊！${isTeacherLoggedIn ? "（試玩）" : ""}</button>`
                    : left ? `<p class="text-center text-xs text-slate-500">${w.mine ? "本週已經攻擊過了" : "上週沒有完成項目，不能攻擊"}</p>` : "")
                : !i && left ? `<p class="text-center text-xs text-slate-500">週六、日開放攻擊</p>` : ""}
                <div class="flex justify-between items-center gap-2 text-xs"><span class="gameShare text-slate-500">你的貢獻 ${w.share}%</span>${w.mine ? foot : foot.replace("<span ", '<span data-nohit="1" ')}</div>
                ${rankLine ? `<div class="text-center text-[11px] font-bold text-amber-700">${rankLine}</div>` : ""}</div>`;
        }).join("");
        const list = locked ? `<div class="bg-rose-50 border border-rose-200 rounded-xl p-3 text-xs text-rose-700"><p class="font-bold">拖欠中 ${d.overdue.length} 項</p>${d.overdue.slice(0, 5).map(t =>
            `<p>・${escHtml_(t.date.slice(5))} ${escHtml_(t.subject)} ${escHtml_(t.title)}${t.status === "待訂正" ? "（待訂正）" : ""}</p>`).join("")}${d.overdue.length > 5 ? "<p>…</p>" : ""}</div>` : "";
        if ((GIFT_OPEN || real.gm) && real.gift && openSid === sid) {   // 打開角色畫面時提示一次，5 秒收起
            let seen = false;
            try { seen = !!localStorage.getItem("giftSeen-" + sid); localStorage.setItem("giftSeen-" + sid, "1"); } catch (_) { /* 不能存就每次提示 */ }
            if (!seen) {
                launchShow = sid;
                setTimeout(() => { launchShow = null; document.getElementById("launchToast")?.remove(); }, 5000);
            }
        }
        if (box.parentElement !== document.body) document.body.appendChild(box);
        box.className = "fixed inset-0 z-[9000] bg-slate-900/60 overflow-y-auto p-3";
        box.innerHTML = `<div class="bg-white rounded-xl p-3 sm:p-4 shadow-xl space-y-3 max-w-md mx-auto">
            <div class="flex justify-between items-center gap-2"><h3 class="font-bold text-slate-800 text-sm sm:text-base"><span class="block text-[10px] text-rose-600 leading-none">每週討伐</span>⚔️ ${jobName} Lv.${d.level}</h3><button type="button" data-panel="shop" class="gameMenu ml-auto shrink-0 rounded-xl border-2 border-white bg-slate-100 px-2 py-1 text-slate-700"><span class="block text-base leading-none">🛒</span><span class="block text-[10px] font-bold">商城</span></button><span class="text-xs font-bold text-amber-600 text-right">🎁 寶箱 ${d.trophies}<br>💰 ${coins} P</span><button type="button" class="gameClose w-8 h-8 rounded-full bg-slate-100 text-slate-600 font-bold">✕</button></div>
            ${isTeacherLoggedIn ? `<div class="rounded-lg bg-indigo-50 border border-indigo-200 p-2 text-[11px] text-indigo-700">
                <p class="font-bold mb-1">${real.gm ? "🛠️ GM 測試角色：跟著老師帳號同步，不影響學生" : "老師試玩：不會存檔，不影響學生"}</p>
                ${real.gm ? `<p class="mb-1">等級 ${[1, 5, 10, 15, 20].map(n => `<button type="button" data-lv="${n}" class="gmLv border rounded-lg px-2 py-1 mr-1 font-bold ${t.lv === n ? "bg-indigo-600 text-white border-indigo-600" : "bg-white border-indigo-200"}">${n}</button>`).join("")}</p>
                <button type="button" class="gmLate bg-white border border-indigo-200 font-bold px-3 py-1.5 rounded-lg mr-1 mb-1">${t.late ? "🔓 解除拖欠" : "🔒 模擬拖欠"}</button>` : ""}
                <button type="button" class="trialClaim bg-amber-500 text-white font-bold px-3 py-1.5 rounded-lg mr-1">🎁 試開寶箱</button>
                ${real.gm ? "" : `<button type="button" class="trialBoost bg-white border border-indigo-200 font-bold px-3 py-1.5 rounded-lg mr-1">✨ 試升 Lv.10</button>`}
                <button type="button" class="trialUnlock bg-white border border-indigo-200 font-bold px-3 py-1.5 rounded-lg mr-1">🏆 試解鎖成就</button>
                <button type="button" class="trialReset bg-white border border-indigo-200 font-bold px-3 py-1.5 rounded-lg">重置</button></div>` : ""}
            ${waiting.length ? `<button type="button" class="gameGoFeat w-full rounded-xl border-2 border-amber-400 bg-amber-100 py-2 text-xs font-black text-amber-700">🎉 有 ${waiting.length} 個成就可以領取！點我去領</button>` : ""}
            ${canUnlock ? `<button type="button" class="gameGoBook w-full rounded-xl border-2 border-amber-400 bg-amber-100 py-2 text-xs font-black text-amber-700">🔓 碎片湊滿了！可以解鎖新怪物</button>` : ""}
            ${showHidden ? `<button type="button" class="gameGoHidden w-full rounded-xl border-2 border-violet-400 bg-violet-100 py-2 text-xs font-black text-violet-700">✨ 隱藏王挑戰${run ? "進行中" : ready.length ? "　碎片滿了，去解鎖" : tickets.length ? "開啟了！" : ""}</button>` : ""}
            ${(real.gifts || []).filter(g => !g.opened || String(g.id) === justGift).map(g => g.opened
                ? `<div id="giftToast" class="rounded-xl border-2 border-amber-400 bg-amber-50 p-2 text-center text-xs text-amber-800"><p class="font-black">🎁 ${escHtml_(g.name)}</p><p>獲得 ${giftText(g)}</p></div>`
                : `<div class="flex items-center gap-2 rounded-xl border-2 border-rose-400 bg-rose-50 p-2"><span class="text-3xl">🎁</span><span class="min-w-0 flex-1"><span class="block text-[10px] font-bold text-rose-600">老師送你一個禮包</span><span class="block text-sm font-black text-slate-700">${escHtml_(g.name)}</span></span><button type="button" data-gift="${g.id}" class="gameGift shrink-0 rounded-lg bg-rose-500 px-4 py-2 text-xs font-black text-white active:scale-95">打開</button></div>`).join("")}
            ${hero}
            ${real.gift && (!(GIFT_OPEN || real.gm) || launchShow === sid) ? `<div id="launchToast" class="rounded-xl border-2 border-amber-400 bg-amber-50 p-2 text-center text-xs text-amber-800"><p class="font-black">🎁 開服禮寶箱</p><p>獲得 ${real.gift.shards} 片碎片、${real.gift.coins} P</p></div>` : ""}
            ${(real.penalties || []).length ? `<div class="rounded-xl border border-rose-300 bg-rose-50 p-2 text-[11px] text-rose-700"><p class="font-bold">⚠️ 沒寫就送出，扣 ${real.penalties.reduce((n, p) => n + p.coins, 0)} P（最近 7 天）</p>${real.penalties.slice(0, 5).map(p => `<p>・${escHtml_(p.date.slice(5))} ${escHtml_(p.title)}　−${p.coins} P</p>`).join("")}</div>` : ""}
            <button type="button" data-panel="guide" class="gameMenu w-full rounded-xl border-2 border-white bg-amber-50 py-2 text-xs font-black text-amber-800 shadow-sm">📔 冒險日誌（玩法說明）</button>
            <div><div class="h-2 bg-slate-100 rounded-full overflow-hidden"><div class="h-full bg-indigo-500" style="width:${into()}%"></div></div><p class="text-[10px] text-slate-500 mt-1">經驗值 ${d.xpInto} / ${d.xpNeed}${d.level >= 10 && !d.job ? `　<b class="text-rose-600">未轉職不升級，經驗只拿一半</b>` : ""}</p></div>
            <div data-sec="gear" class="space-y-2"><p class="text-[11px] font-bold text-slate-600">💰 討伐幣 <b class="text-amber-600">${coins}</b> P　裝備攻擊 +${gearAtk(own)}%</p><div class="grid grid-cols-4 gap-1">${gear}</div><p class="text-[10px] text-slate-400">討伐幣從寶箱拿，1 片碎片＝10 P</p></div>
            ${d.level >= 10 && !d.job ? `<div data-sec="job">${pick}</div>` : ""}
            <div data-sec="boss" class="space-y-2">${list}${weeks}</div>
            <div data-sec="shop">${shop}</div>
            <div data-sec="quest" class="space-y-1">${questSec}</div>
            <div data-sec="guide" class="space-y-2">${guideHtml()}</div>
            <div data-sec="skin" class="space-y-1">${skinPick}</div>
            <div data-sec="title" class="space-y-2">${titlePick}</div>
            <div data-sec="feat" class="space-y-2">${feats}</div>
            <div data-sec="gifts" class="space-y-1">${GIFT_OPEN || real.gm ? giftLog(real.gifts, real.gm ? real.gift : real.launch) : ""}</div>
            <div data-sec="hidden">${showHidden ? hidSec : ""}</div>
            <div data-sec="book" class="space-y-3">${book}</div>
            <div data-sec="reward" class="space-y-2"><div class="rounded-lg bg-amber-50 border border-amber-200 px-2 py-1.5 text-[11px] text-amber-700">${(() => {
                const now = (MULTS.find(m => d.level >= m[0]) || [1, 1])[1], next = [...MULTS].reverse().find(m => d.level < m[0]);
                return `🎟️ 寶箱點數加乘 <b>×${now}</b>${next ? `（Lv.${next[0]} 變 ×${next[1]}）` : "（最高）"}<br>上週 KPI 100% 並開寶箱，500 點才會加乘`;
            })()}</div>
                ${rewards}</div></div>`;
        if (!real.gm) setAvatar(box, d);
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
                    const { data, error } = real.gm ? { data: gmSwings(d.level) } : await sb.rpc("game_preview_swings", { p_student_id: sid, p_class: cls, p_week: week });
                    b.disabled = false;
                    if (error) return alert("讀取失敗：" + error.message);
                    t.list[week] = data;
                }
                const rest = t.list[week].slice(t.used[week] || 0);
                if (!rest.length) return alert(t.list[week].length ? "這位學生已經攻擊過了，按「重置」可以重試" : "這位學生上週沒有完成項目，不能攻擊");
                t.used[week] = t.list[week].length;
                const hits = rest.map(hit => Object.assign({}, hit, { n: Math.round(Number(hit.n) * (1 + gearAtk(t.gear) / 100) * (t.job && !real.job ? 1.1 : 1) * (t.job && !real.job && t.job === weekJob(week) ? 1 + (((real.weeks || []).find(x => x.weekStart === week) || {}).jobPct || 3) / 100 : 1) * (1 + TITLES.filter(x => (t.claimed || []).includes(x.key)).reduce((a, x) => a + x.atk, 0) / 100 + hidAtk / 100)) }));   // 試玩買的裝備、轉職加成也算進傷害
                const before = Math.max(raw.hpNow - (t.dmg[week] || 0), 0);
                t.dmg[week] = (t.dmg[week] || 0) + hits.reduce((a, h) => a + h.n, 0);
                const now = Math.max(raw.hpNow - t.dmg[week], 0), card = b.parentElement;
                b.remove();
                barrage(card, hits, before, raw.hpMax, () => {
                    if (real.gm) gmSave();
                    card.querySelector(".gameShare").textContent = `你的貢獻 ${trialShare(raw, t.dmg[week])}%`;
                    const nohit = card.querySelector("[data-nohit]");
                    if (nohit && nohit.textContent.startsWith("至少攻擊")) nohit.textContent = now ? "沒打倒也有寶箱，下週一、二領" : "王倒下了！";
                    if (!now) el.querySelector(".mon").classList.add("grayscale", "opacity-50");
                });
                return;
            }
            b.disabled = true;
            const before = d.weeks.find(w => w.weekStart === b.dataset.week);
            const { data, error } = await sb.rpc("game_attack", { p_class: cls, p_week: b.dataset.week });
            if (error) { alert(error.message); b.disabled = false; return; }
            const after = data.weeks.find(w => w.weekStart === b.dataset.week);
            const hits = (after.hits || []).slice(0, before.swings).reverse();   // hits 是新到舊
            const card = b.parentElement;
            b.remove();
            barrage(card, hits, before.hpNow, before.hpMax, () => draw(box, cls, data));
        });
        box.onclick = ev => { if (ev.target === box) close(); };
        const setHero = (look, job) => {
            if (!isTeacherLoggedIn) return sb.rpc("game_set_hero", { p_class: cls, p_look: look || real.look, p_job: job }).then(({ data, error }) => error ? alert(error.message) : draw(box, cls, data));
            if (look) t.look = look;
            if (job) { t.job = job; panel = ""; }
            draw(box, cls, real);
        };
        box.querySelectorAll(".gameTitle").forEach(b => b.onclick = async () => {
            if (isTeacherLoggedIn) { t.title = b.dataset.title; return draw(box, cls, real); }
            b.disabled = true;
            const { data, error } = await sb.rpc("game_set_title", { p_class: cls, p_title: b.dataset.title });
            if (error) { alert(error.message); b.disabled = false; return; }
            draw(box, cls, data);
        });
        box.querySelectorAll(".gameSwap").forEach(b => b.onclick = () => {
            const n = Number(b.parentElement.querySelector(".gameSwapQty").value), week = (real.weeks[0] || {}).weekStart;
            if (!confirm(`花 ${n * SWAP_RATE} 點換 ${n} P？換了不能換回`)) return;
            if (!isTeacherLoggedIn) return shopCall("game_swap", { p_class: cls, p_coins: n }, b);
            if (t.swapWeek !== week) { t.swapWeek = week; t.swapUsed = 0; }
            t.swapUsed += n; t.swapped = (t.swapped || 0) + n; t.wallet.balance -= n * SWAP_RATE; draw(box, cls, real);
        });
        box.querySelectorAll(".gameSkinBuy").forEach(b => b.onclick = () => {
            const id = b.dataset.skinbuy, [theme, sex] = id.split("-"), wear = sex === look;
            if (!confirm(`花 ${b.dataset.price} P 購買「${b.dataset.name}」？${wear ? "" : "\n目前角色性別不同，要換性別後才能穿"}`)) return;
            if (!isTeacherLoggedIn) return shopCall("game_skin_buy", { p_class: cls, p_skin: id }, b);
            t.skinPaid = Object.assign({}, t.skinPaid, { [id]: Number(b.dataset.price) }); t.skins = (t.skins || []).concat(id);
            if (wear) t.skin = theme;
            draw(box, cls, real);
        });
        box.querySelectorAll(".gameSkin").forEach(b => b.onclick = () => {
            if (!isTeacherLoggedIn) return shopCall("game_skin_wear", { p_class: cls, p_theme: b.dataset.skin }, b);
            t.skin = b.dataset.skin; draw(box, cls, real);
        });
        box.querySelectorAll(".gameLook").forEach(b => b.onclick = () => {
            if (confirm(`確定選「${b.dataset.look === "girl" ? "女生" : "男生"}」？選了就不能改，要換得用道具喔`)) setHero(b.dataset.look, null);
        });
        const shopCall = async (fn, args, btn) => {
            btn.disabled = true;
            const { data, error } = await sb.rpc(fn, args);
            if (error) { alert(error.message); btn.disabled = false; return; }
            draw(box, cls, data);
        };
        box.querySelectorAll(".gameQuest").forEach(b => b.onclick = () => {
            if (!isTeacherLoggedIn) return shopCall("game_quest_claim", { p_class: cls, p_week: b.dataset.week, p_key: b.dataset.key }, b);
            (t.quests || (t.quests = [])).push(b.dataset.week + b.dataset.key);   // 試玩不存檔
            draw(box, cls, real);
        });
        const fadeGift = () => setTimeout(() => { justGift = null; document.getElementById("giftToast")?.remove(); }, 5000);
        box.querySelectorAll(".gameGift").forEach(b => b.onclick = async () => {
            if (!isTeacherLoggedIn) {
                justGift = b.dataset.gift;
                await shopCall("game_gift_open", { p_class: cls, p_gift: Number(b.dataset.gift) }, b);
                return fadeGift();
            }
            if (!real.gm) return alert("禮包要學生本人才能打開");
            const g = t.gifts.find(x => String(x.id) === b.dataset.gift);
            g.opened = true; g.date = new Date(Date.now() + 3 * 36e5).toISOString().slice(0, 10);
            justGift = b.dataset.gift;
            draw(box, cls, real);
            fadeGift();
        });
        box.querySelectorAll(".gameRank").forEach(b => b.onclick = () => shopCall("game_rank_claim", { p_class: cls, p_week: b.dataset.week }, b));
        box.querySelectorAll(".gameQty").forEach(input => {
            const row = input.parentElement, buy = row.querySelector(".gameBuy");
            const set = v => {
                const n = Math.min(Math.max(Math.floor(Number(v)) || 1, 1), Number(input.max));
                input.value = n; buy.textContent = `購買 ${n * buy.dataset.price} 點`;
            };
            input.onchange = () => set(input.value);
            input.oninput = () => { if (input.value) set(input.value); };
            row.querySelectorAll(".gameStep").forEach(s => s.onclick = () => set(Number(input.value) + Number(s.dataset.step)));
        });
        box.querySelectorAll(".gameBuy").forEach(b => b.onclick = () => {
            const item = b.dataset.buy, qty = Number(b.parentElement.querySelector(".gameQty").value) || 1, total = qty * b.dataset.price;
            if (!confirm(`花 ${total} 點購買「${b.dataset.name}」× ${qty}？${item === "look" ? "\n到 Lv.10 之後就不能用了" : ""}`)) return;
            if (isTeacherLoggedIn) { t.wallet.balance -= total; t.wallet[item] += qty; if (item === "converter") t.wallet.converterWeek += qty; return draw(box, cls, real); }
            shopCall("game_shop_buy", { p_class: cls, p_item: item, p_qty: qty }, b);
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
            if (isTeacherLoggedIn) { t.gear.push(b.dataset.gear); return draw(box, cls, real); }
            shopCall("game_gear_buy", { p_class: cls, p_gear: b.dataset.gear }, b);
        });
        const tryClaim = () => {   // 試開：當作本週全部完成，拿滿片數
            t.cards.push({ week: (real.weeks[0] || {}).weekStart || new Date().toISOString().slice(0, 10), done: 1, total: 1 });
            draw(box, cls, real);
        };
        box.querySelectorAll(".gameClaim, .trialClaim").forEach(b => b.onclick = tryClaim);
        const openHidden = () => { panel = "hidden"; show(); box.querySelector('[data-sec="hidden"]').scrollIntoView({ behavior: "smooth", block: "nearest" }); };
        const goHidden = box.querySelector(".gameGoHidden");
        const closeHidden = () => { panel = ""; t.hidMsg = ""; draw(box, cls, real); };
        if (goHidden) goHidden.onclick = () => panel === "hidden" ? closeHidden() : openHidden();
        const hc = box.querySelector(".hidClose");
        if (hc) hc.onclick = closeHidden;
        const redraw = (data, msg) => { t.hidMsg = msg; panel = "hidden"; draw(box, cls, data); };
        const endMsg = run => run.ended ? (run.myHp <= 0 ? "　💥 你被打倒了！" : "　本次挑戰結束") : "";
        const hs = box.querySelector(".hidStart");
        if (hs) hs.onclick = async () => {
            hs.disabled = true;
            if (!isTeacherLoggedIn) {
                const { data, error } = await sb.rpc("game_hidden_start", { p_class: cls, p_badge: hs.dataset.badge });
                if (error) { alert(error.message); hs.disabled = false; return; }
                return redraw(data, "");
            }
            const { data, error } = real.gm ? { data: gmSwings(d.level) } : await sb.rpc("game_preview_swings", { p_student_id: sid, p_class: cls, p_week: (real.weeks || [])[0]?.weekStart });
            if (error) { alert("讀取失敗：" + error.message); hs.disabled = false; return; }
            const sample = !(data && data.length);   // 這位學生本週沒次數時，用 12 下範例讓老師看效果
            const swings = sample ? Array.from({ length: 12 }, (_, i) => ({ n: 60 + i % 3 * 20, kind: i % 5 ? "hit" : "crit" })) : data;
            const free = HIDDEN.filter(i => !got[i] && (hidMap[i] || 0) < HIDDEN_NEED), partial = free.filter(i => hidMap[i]);
            if (!live && !free.length) return alert("沒有可以挑戰的隱藏王（先去解鎖）");
            const pool = partial.length ? partial : free;
            const f = live ? fight : { monster: pool[Math.floor(Math.random() * pool.length)], hp: HID_HP + 200 * (t.hidKills || 0), dmg: 0 };
            const max = 100 + 2 * d.level;
            t.hidden = { shards: Object.assign({}, hidMap), fight: Object.assign({}, f), usedBadges: hid.usedBadges.concat(hs.dataset.badge), run: { used: 0, total: swings.length, myHp: max, maxHp: max, ended: false, swings } };
            redraw(real, sample ? "上週沒有完成項目，這裡用範例次數試玩" : "");
        };
        // 一次打完：打到王倒下、自己血歸零或次數用完；逐下播放後再重畫
        const hidBarrage = (hits, before, done) => {
            const sec = box.querySelector('[data-sec="hidden"]'), el = sec.querySelector(".gameHidden"), gap = Math.min(300, 3600 / Math.max(hits.length, 1));
            let boss = Math.max(before.fight.hp - before.fight.dmg, 0), me = before.run.myHp;
            hits.forEach((h, i) => setTimeout(() => {
                if (!el.isConnected) return;
                attack(el, [Object.assign({ pos: i }, h)]);
                boss = Math.max(boss - h.n, 0); me = Math.max(me - (h.back || 0), 0);
                sec.querySelector(".hidHp").textContent = `HP ${boss} / ${before.fight.hp}`;
                sec.querySelector(".h-full.bg-violet-600").style.width = `${boss / before.fight.hp * 100}%`;
                sec.querySelector(".meHp").textContent = `❤️ 你的血量 ${me} / ${before.run.maxHp}${h.back ? `　王回擊 -${h.back}` : ""}`;
                sec.querySelector(".h-full.bg-emerald-500").style.width = `${me / before.run.maxHp * 100}%`;
            }, i * gap));
            setTimeout(() => { if (el.isConnected) done(); }, hits.length * gap + 900);
        };
        const hitsMsg = hits => `共造成 ${hits.reduce((n, h) => n + h.n, 0)} 傷害（暴擊 ${hits.filter(h => h.kind === "crit").length}、MISS ${hits.filter(h => h.kind === "miss").length}）　<span class="text-rose-600">王回擊 -${hits.reduce((n, h) => n + (h.back || 0), 0)}</span>`;
        const ha = box.querySelector(".hidAttack");
        if (ha) ha.onclick = async () => {
            ha.disabled = true;
            const before = { fight: Object.assign({}, hid.fight), run: Object.assign({}, hid.run) };
            if (!isTeacherLoggedIn) {
                const { data, error } = await sb.rpc("game_hidden_attack", { p_class: cls });
                if (error) { alert(error.message); ha.disabled = false; return; }
                const boss = hid.fight.monster, n = (data.hidden.shards[boss] || 0) - (hidMap[boss] || 0);
                ha.remove();
                return hidBarrage(data.lastHits, before, () => redraw(data, hitsMsg(data.lastHits) + (n > 0 ? `　🎉 打倒了！掉落 ${n} 片` : "") + endMsg(data.hidden.run)));
            }
            const r = t.hidden.run, f = t.hidden.fight, hits = [];
            while (r.used < r.total && r.myHp > 0 && f.dmg < f.hp) {
                const hit = Object.assign({}, r.swings[r.used]);
                f.dmg = Math.min(f.dmg + Number(hit.n), f.hp);
                hit.back = f.dmg < f.hp && Math.random() < BACK_RATE ? 15 + Math.floor(Math.random() * 16) : 0;
                r.used++; r.myHp = Math.max(r.myHp - hit.back, 0);
                hits.push(hit);
            }
            r.ended = true;
            let drop = "";
            if (f.dmg >= f.hp) { t.hidKills = (t.hidKills || 0) + 1; const n = hidDrop(); t.hidden.shards[f.monster] = (t.hidden.shards[f.monster] || 0) + n; drop = `　🎉 打倒了！掉落 ${n} 片`; }
            ha.remove();
            hidBarrage(hits, before, () => redraw(real, hitsMsg(hits) + drop + endMsg(r)));
        };
        box.querySelectorAll(".hidUnlock").forEach(hu => hu.onclick = async () => {
            hu.disabled = true;
            const monster = Number(hu.dataset.monster);
            if (isTeacherLoggedIn) { t.unlocked = (t.unlocked || []).concat({ monster, cost: 20, uni: 0, bucket: "1900-01-01" }); t.hidMsg = ""; panel = "book"; return draw(box, cls, real); }
            const { data, error } = await sb.rpc("game_hidden_unlock", { p_class: cls, p_monster: monster });
            if (error) { alert(error.message); hu.disabled = false; return; }
            t.hidMsg = ""; panel = "book"; draw(box, cls, data);
        });
        const goBook = box.querySelector(".gameGoBook");
        if (goBook) goBook.onclick = () => { panel = "book"; show(); box.querySelector('[data-sec="book"]').scrollIntoView({ behavior: "smooth", block: "start" }); };
        box.querySelectorAll(".gameUnlock").forEach(b => b.onclick = async () => {
            if (isTeacherLoggedIn) { t.unlocked = (t.unlocked || []).concat({ monster: +b.dataset.monster, cost: +b.dataset.cost, uni: +b.dataset.uni, bucket: b.dataset.month }); return draw(box, cls, real); }
            b.disabled = true;
            const { data, error } = await sb.rpc("game_unlock", { p_class: cls, p_month: b.dataset.month, p_monster: +b.dataset.monster });
            if (error) { alert(error.message); b.disabled = false; return; }
            draw(box, cls, data);
        });
        box.querySelectorAll(".gameConvert").forEach(b => b.onclick = async () => {
            if (!confirm("用 1 個轉換器＋50 P，把 1 片碎片轉成萬用碎片？")) return;
            if (isTeacherLoggedIn) { t.wallet.converter--; t.converts = (t.converts || []).concat(b.dataset.month); return draw(box, cls, real); }
            b.disabled = true;
            const { data, error } = await sb.rpc("game_convert", { p_class: cls, p_month: b.dataset.month });
            if (error) { alert(error.message); b.disabled = false; return; }
            draw(box, cls, data);
        });
        const goFeat = box.querySelector(".gameGoFeat");
        if (goFeat) goFeat.onclick = () => { panel = "feat"; show(); box.querySelector('[data-sec="feat"]').scrollIntoView({ behavior: "smooth", block: "start" }); };
        box.querySelectorAll(".gameBadge").forEach(b => b.onclick = async () => {
            if (isTeacherLoggedIn) { t.claimed = (t.claimed || []).concat(b.dataset.badge); return draw(box, cls, real); }
            b.disabled = true;
            const { data, error } = await sb.rpc("game_badge_claim", { p_class: cls, p_key: b.dataset.badge });
            if (error) { alert(error.message); b.disabled = false; return; }
            draw(box, cls, data);
        });
        const unlock = box.querySelector(".trialUnlock");
        if (unlock) unlock.onclick = () => {
            const next = TIERS.flatMap(x => x[3]).concat(ACHIEVEMENTS).map(x => x[0]).filter(k => !badges.includes(k) && !waiting.includes(k)).slice(0, 2);
            if (!next.length && !waiting.length) return alert("成就都解鎖過了，按「重置」可以重測");
            t.trial = (t.trial || []).concat(next); panel = "feat"; draw(box, cls, real);
            box.querySelector('[data-sec="feat"]').scrollIntoView({ behavior: "smooth", block: "start" });
        };
        const boost = box.querySelector(".trialBoost");
        if (boost) boost.onclick = () => { t.boost = true; draw(box, cls, real); };
        const reset = box.querySelector(".trialReset");
        if (reset) reset.onclick = () => { try { localStorage.removeItem("giftSeen-" + sid); } catch (_) { /* 忽略 */ } delete trials[sid]; draw(box, cls, real); };
        box.querySelectorAll(".gmLv").forEach(b => b.onclick = () => { t.lv = Number(b.dataset.lv); draw(box, cls, real); });
        const late = box.querySelector(".gmLate");
        if (late) late.onclick = () => { t.late = !t.late; draw(box, cls, real); };
    }

    // 普攻動畫：傷害數字往上飄，王被打到會晃（hits 是新到舊，播放時從舊的開始）
    function attack(el, hits) {
        const img = el.querySelector(".mon");
        if (!img || !el.animate) return;
        const gap = Math.min(320, 3000 / hits.length);
        [...hits].reverse().forEach((h, i) => setTimeout(() => {
            if (!el.isConnected) return;
            const n = document.createElement("span");
            n.textContent = h.kind === "miss" ? "MISS" : h.kind === "crit" ? `暴擊 ${h.n}!` : h.n;
            n.style.cssText = `position:absolute;bottom:40px;left:${35 + ((h.pos ?? i) % 4) * 9}%;pointer-events:none;font-weight:900;white-space:nowrap;text-shadow:0 1px 2px rgba(0,0,0,.45);font-size:${h.kind === "crit" ? 20 : 16}px;color:${h.kind === "miss" ? "#94a3b8" : h.kind === "crit" ? "#f97316" : "#ef4444"}`;
            el.appendChild(n);
            n.animate([{ transform: "translateY(0)", opacity: 1 }, { transform: "translateY(-44px)", opacity: 0 }], { duration: 900, easing: "ease-out", fill: "forwards" }).onfinish = () => n.remove();
            if (h.kind !== "miss") img.animate([{ transform: "translateX(0)" }, { transform: "translateX(-6px)" }, { transform: "translateX(5px)" }, { transform: "translateX(0)" }], { duration: 180 });
        }, i * gap));
    }

    // 一次打完：傷害逐下跳出、血條跟著扣，全部播完才呼叫 done（hits 是舊到新）
    function barrage(card, hits, hp, max, done) {
        const el = card.querySelector(".gameBoss"), gap = Math.min(250, 3000 / Math.max(hits.length, 1));
        hits.forEach((h, i) => setTimeout(() => {
            if (!el.isConnected) return;
            attack(el, [Object.assign({ pos: i }, h)]);
            hp = Math.max(hp - (h.kind === "miss" ? 0 : h.n), 0);
            card.querySelector(".gameHp").textContent = hp ? `HP ${hp} / ${max}` : "已打倒";
            card.querySelector(".gameBar").style.width = `${hp / max * 100}%`;
        }, i * gap));
        setTimeout(() => { if (el.isConnected) done(); }, hits.length * gap + 900);
    }

    // 週末打王排行：前三名多一個加碼寶箱
    const rankTable = w => `<div class="border-t border-slate-100 pt-2 space-y-1">
        <p class="text-xs font-bold text-slate-700">🏅 打王排行<span class="font-normal text-slate-400">　${w.final ? "最終名次" : "目前名次，週日結束才確定"}・前三名多一個寶箱</span></p>
        ${(w.ranking || []).length ? w.ranking.map(r => `<div class="flex items-center gap-2 rounded-lg px-2 py-1 text-[11px] ${r.shards ? "bg-amber-50 font-bold" : ""}">
            <span class="w-6 text-center">${["🥇", "🥈", "🥉"][r.rank - 1] || r.rank}</span><span class="min-w-0 flex-1 text-slate-700">${escHtml_(r.name)}</span><span class="text-slate-500">傷害 ${r.dmg}</span>
            <span class="w-24 text-right text-amber-700">${r.shards ? `+${r.shards} 片 ${5 * r.shards} P${r.claimed ? "（已領）" : ""}` : ""}</span></div>`).join("") : `<p class="text-[11px] text-slate-400">還沒有人出手</p>`}</div>`;

    /* 老師端：冒險商城點數充值（收實體點數後記帳） */
    async function loadBosses() {
        const el = document.getElementById("huntBoss");
        if (!el) return;
        const { data, error } = await sb.rpc("game_boss_overview");
        const rankEl = document.getElementById("huntRank");
        if (error) return el.innerHTML = rankEl.innerHTML = `<p class="text-xs text-rose-600">讀取失敗：${escHtml_(error.message)}</p>`;
        rankEl.innerHTML = data.map((w, i) => `<div class="bg-white rounded-xl border border-slate-200 p-3 space-y-1">
            <p class="text-xs font-bold text-slate-700">${i ? "上週" : "本週"}（${w.weekStart.slice(5)} 起）：${MONSTERS[bossWeek(w.weekStart).boss]}</p>
            ${rankTable(w)}</div>`).join("");
        el.innerHTML = data.map((w, i) => {
            const b = bossWeek(w.weekStart);
            return `<div class="bg-white rounded-xl border border-slate-200 p-3 space-y-1">
                <p class="text-xs font-bold text-slate-700">${i ? "上週" : "本週"}（${w.weekStart.slice(5)} 起）${b.hidden ? "✨隱藏王" : "週王"}：${MONSTERS[b.boss]}</p>
                <div class="h-20 flex items-end justify-center">${monArt(b.boss, "h-16 object-contain" + (w.hpMax && !w.hpNow ? " grayscale opacity-50" : ""), "text-6xl")}</div>
                ${w.hpMax ? `<div class="h-3 bg-slate-100 rounded-full overflow-hidden"><div class="h-full bg-rose-500" style="width:${w.hpNow / w.hpMax * 100}%"></div></div>
                <p class="text-xs font-bold text-slate-700">${w.hpNow ? `HP ${w.hpNow} / ${w.hpMax}（剩 ${Math.ceil(100 * w.hpNow / w.hpMax)}%）` : "已打倒"}</p>
                <p class="text-[11px] text-slate-500">出手 ${w.attackers} 人／上週有派發 ${w.people} 人</p>` : `<p class="text-xs text-slate-500">上週沒有派發項目，王不會出現</p>`}</div>`;
        }).join("");
    }

    function giftPanel() {
        const box = document.createElement("div");
        box.id = "huntGift";
        box.className = "space-y-2";
        const field = (cls, label, attrs) => `<label class="block text-[11px] font-bold text-slate-600">${label}<input ${attrs} class="${cls} mt-0.5 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm font-bold"></label>`;
        box.innerHTML = `<div class="rounded-xl border border-slate-200 bg-white p-3 space-y-2">
                <p class="text-sm font-bold text-slate-800">🎁 發送禮包</p>
                ${field("gfName", "禮包名稱", `type="text" maxlength="30" placeholder="例如：新年禮包"`)}
                <div class="grid grid-cols-2 gap-2">${field("gfCoins", "討伐幣總數（P）", `type="number" inputmode="numeric" min="0" step="1" placeholder="不送留空"`)}${field("gfShards", "碎片總數（片）", `type="number" inputmode="numeric" min="0" step="1" placeholder="不送留空"`)}</div>
                <p class="text-[10px] text-slate-500">總數依上週作業完成度分配（不隨機）：完成度越高分越多，一樣就拿一樣多，除不盡的零頭不發。完成度 0% 拿 0 並顯示「${GIFT_ZERO}」，其他人至少 1。有送的獎勵，總數不能少於拿得到的人數。碎片算在打開當月。</p>
                <p class="gfHint hidden rounded-lg bg-amber-50 border border-amber-200 px-2 py-1.5 text-xs font-bold text-amber-800"></p>
                <button type="button" class="gfTest w-full rounded-lg bg-indigo-600 py-2 text-xs font-bold text-white">🛠️ 試算分配，並送一份到 GM 角色</button>
                <button type="button" class="gfSend w-full rounded-lg py-2 text-xs font-bold ${GIFT_OPEN ? "bg-rose-500 text-white" : "bg-slate-100 text-slate-400"}" ${GIFT_OPEN ? "" : "disabled"}>📤 發給全班${GIFT_OPEN ? "" : "（測試中，確認後開放）"}</button>
                <div class="gfPreview"></div>
            </div><div class="gfList space-y-2"></div>`;
        const q = c => box.querySelector(c);
        const input = () => ({ name: q(".gfName").value.trim(), coins: Number(q(".gfCoins").value || 0), shards: Number(q(".gfShards").value || 0) });
        const valid = v => {
            if (!v.name) return alert("請輸入禮包名稱"), false;
            if (![v.coins, v.shards].every(n => Number.isInteger(n) && n >= 0) || !(v.coins + v.shards)) return alert("討伐幣或碎片總數至少填一個（整數）"), false;
            return true;
        };
        const amounts = r => [r.coins ? `${r.coins} P` : "", r.shards ? `${r.shards} 片` : ""].filter(Boolean).join("＋");
        const rows = list => list.map(r => `<p class="flex justify-between gap-2 border-t border-slate-100 py-0.5 text-[11px]"><span class="min-w-0 truncate font-bold text-slate-700">${escHtml_(r.name)}<span class="font-normal text-slate-400">${r.total === undefined ? (r.opened ? "　已打開" : "　未打開") : `　上週 ${r.done}/${r.total}`}</span></span><span class="shrink-0 font-bold ${amounts(r) ? "text-amber-700" : "text-rose-600"}">${amounts(r) || `0　${GIFT_ZERO}`}</span></p>`).join("");
        const history = data => q(".gfList").innerHTML = data.map(g => `<details class="rounded-xl border border-slate-200 bg-white p-3"><summary class="cursor-pointer text-xs font-bold text-slate-700">🎁 ${escHtml_(g.name)}　${amounts(g)}<span class="font-normal text-slate-400">　${g.date.slice(5)}・已打開 ${(g.list || []).filter(x => x.opened).length}/${(g.list || []).length}</span></summary><div class="mt-1">${rows(g.list || [])}</div></details>`).join("");
        box.reload = async () => {
            const { data, error } = await sb.rpc("game_gift_list");
            if (error) console.warn("game_gift_list", error.message); else history(data);
        };
        // 輸入總數時提示每人最多分到多少（只試算，不寫入）
        let hintNo = 0, hintTimer;
        const hint = () => {
            const no = ++hintNo, el = q(".gfHint"), v = input();
            clearTimeout(hintTimer);
            el.classList.add("hidden");
            if (![v.coins, v.shards].every(n => Number.isInteger(n) && n >= 0) || !(v.coins + v.shards)) return;
            hintTimer = setTimeout(async () => {
                const { data, error } = await sb.rpc("game_gift_preview", { p_coins: v.coins, p_shards: v.shards });
                if (no !== hintNo) return;   // 打字中，舊結果不用
                el.classList.remove("hidden");
                if (error) return el.textContent = error.message;
                const part = (k, unit, total) => {
                    const max = Math.max(...data.map(r => r[k]));
                    return `每人最多 ${max} ${unit}（${data.filter(r => r[k] === max).length} 人），實際發出 ${data.reduce((n, r) => n + r[k], 0)}／${total} ${unit}`;
                };
                el.innerHTML = [v.coins ? part("coins", "P", v.coins) : "", v.shards ? part("shards", "片", v.shards) : ""].filter(Boolean).join("<br>");
            }, 500);
        };
        q(".gfCoins").oninput = q(".gfShards").oninput = hint;
        q(".gfTest").onclick = async ev => {
            const v = input(), btn = ev.currentTarget;
            if (!valid(v)) return;
            btn.disabled = true;
            try {
                await gmQueue;
                const [split, saved] = [await sb.rpc("game_gift_preview", { p_coins: v.coins, p_shards: v.shards }), await sb.rpc("game_gm_load")];
                if (split.error || saved.error) return alert("試算失敗：" + (split.error || saved.error).message);
                const gm = trials[GM] = Object.assign(gmFresh(), saved.data || {}), one = split.data[0];   // GM 拿最高的那一份
                gm.gifts = (gm.gifts || []).slice(-29).concat({ id: Date.now(), name: v.name, coins: one.coins, shards: one.shards, opened: false });
                gmSave();
                q(".gfPreview").innerHTML = `<p class="text-[11px] font-bold text-emerald-700">✓ 已送一份到 GM 角色（到「🛠️ GM」打開看看）。下面是試算，沒有發給學生：</p>${rows(split.data)}`;
            } finally { btn.disabled = false; }
        };
        q(".gfSend").onclick = async ev => {
            const v = input(), btn = ev.currentTarget;
            if (!GIFT_OPEN || !valid(v) || !confirm(`發送「${v.name}」給全班？（總共 ${amounts(v)}）送出後不能收回`)) return;
            btn.disabled = true;
            const { data, error } = await sb.rpc("game_gift_send", { p_name: v.name, p_coins: v.coins, p_shards: v.shards });
            btn.disabled = false;
            if (error) return alert("發送失敗：" + error.message);
            q(".gfName").value = q(".gfCoins").value = q(".gfShards").value = "";
            q(".gfPreview").innerHTML = "";
            hint();
            history(data); alert("已發送");
        };
        return box;
    }

    window.renderShopTab_ = function () {
        const tab = document.getElementById("teacherShopTab");
        if (!tab || !isTeacherLoggedIn) return;
        if (!document.getElementById("huntNav")) {
            const nav = document.createElement("div");
            nav.id = "huntNav";
            nav.className = "grid grid-cols-3 gap-1 mb-2 sm:flex";
            nav.innerHTML = [["boss", "👹 週王血量"], ["rank", "🏅 排行榜"], ["book", "📖 怪物圖鑑"], ["shop", "🛒 商城"], ["gift", "🎁 禮包"], ["gm", "🛠️ GM"]].map(([k, n]) => `<button type="button" data-hunt="${k}" class="flex-1 rounded-lg py-2 text-xs font-bold">${n}</button>`).join("");
            const bossBox = document.createElement("div"), bookBox = document.createElement("div");
            bossBox.id = "huntBoss"; bookBox.id = "huntBook";
            const rankBox = document.createElement("div");
            rankBox.id = "huntRank";
            bossBox.className = bookBox.className = rankBox.className = "space-y-2";
            // 老師看全部：12 個月＋隱藏王全開
            const all = i => `<div class="rounded-lg border border-slate-100 bg-white p-1 text-center">${monArt(i, "h-10 mx-auto object-contain")}<div class="text-[10px] text-slate-500">${MONSTERS[i]}</div></div>`;
            const month = new Date().getMonth();
            bookBox.innerHTML = THEMES.map(([name, award, ids], m) => `<div class="rounded-xl border p-2 ${m === month ? "border-amber-400 bg-amber-50" : "border-slate-200 bg-white"}"><p class="text-xs font-bold text-slate-700 mb-1">${m + 1}月 ${name}${m === month ? "（本月）" : ""}<span class="font-normal text-slate-400">　稱號：${award}</span></p><div class="grid grid-cols-4 gap-1">${ids.map(all).join("")}</div></div>`).join("")
                + `<div class="rounded-xl border border-violet-300 bg-violet-50 p-2"><p class="text-xs font-bold text-violet-700 mb-1">✨ 隱藏王（打倒才掉碎片：稱號挑戰 1～3、第 5 週全班王 1～5，滿 20 解鎖）</p><div class="grid grid-cols-3 gap-1">${HIDDEN.map(all).join("")}</div></div>`;
            const gmBox = document.createElement("div");
            gmBox.id = "huntGm";
            gmBox.className = "rounded-xl border border-slate-200 bg-white p-4 text-center space-y-2";
            gmBox.innerHTML = `<p class="text-sm font-bold text-slate-700">🛠️ GM 測試角色</p><p class="text-[11px] text-slate-500">新功能或修改會先在這個角色上測試，確認後才開放給學生。<br>用同一個老師帳號登入，換裝置會接續進度。不影響學生、排行與王血量。</p>
                <button type="button" class="rounded-xl bg-rose-500 px-6 py-3 text-base font-black text-white">⚔️ 進入 GM 角色</button>`;
            gmBox.querySelector("button").onclick = openGm;
            const giftBox = giftPanel();
            tab.append(nav, bossBox, rankBox, bookBox, giftBox, gmBox);
            const show = k => {
                tab.dataset.hunt = k;
                bossBox.classList.toggle("hidden", k !== "boss");
                bookBox.classList.toggle("hidden", k !== "book");
                rankBox.classList.toggle("hidden", k !== "rank");
                gmBox.classList.toggle("hidden", k !== "gm");
                giftBox.classList.toggle("hidden", k !== "gift");
                if (k === "gift") giftBox.reload();
                document.getElementById("topupCard")?.classList.toggle("hidden", k !== "shop");
                nav.querySelectorAll("button").forEach(b => b.className = "flex-1 rounded-lg py-2 text-xs font-bold " + (b.dataset.hunt === k ? "bg-rose-500 text-white" : "bg-white border border-slate-200 text-slate-600"));
            };
            nav.querySelectorAll("button").forEach(b => b.onclick = () => { show(b.dataset.hunt); if (b.dataset.hunt === "boss" || b.dataset.hunt === "rank") loadBosses(); });
            tab.showHunt = show;
        }
        loadBosses();
        const old = document.getElementById("topupCard");
        if (old) { old.reload(); return tab.showHunt(tab.dataset.hunt || "boss"); }
        const box = document.createElement("div");
        box.id = "topupCard";
        box.className = "flex flex-col gap-2 lg:flex-row lg:items-start";
        const goods = (item, name, about, price) => `<div class="flex items-center gap-3 rounded-xl border border-slate-200 p-3">${itemIcon(item, "h-20 w-24")}<div class="min-w-0"><p class="text-sm font-bold text-slate-700">${name}</p><p class="text-[11px] text-slate-500">${about}</p><p class="mt-1 inline-block rounded-md bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-700"><span data-price="${item}">${price}</span> 點</p></div></div>`;
        box.innerHTML = `<div class="bg-white rounded-xl border border-slate-200 p-3 sm:p-4 shadow-sm lg:order-2 lg:w-96 lg:shrink-0"><h3 class="font-bold text-slate-800 text-sm">💰 點數充值</h3>
            <div class="mt-2 space-y-2">
                <div class="flex flex-wrap gap-2 items-center">
                    <select class="tuWho flex-1 min-w-[9rem] border border-slate-300 rounded-lg px-2 py-1.5 text-xs font-bold"></select>
                    <input type="number" inputmode="numeric" step="100" placeholder="點數" class="tuAmt w-24 border border-slate-300 rounded-lg px-2 py-1.5 text-xs font-bold">
                    <button type="button" class="tuGo bg-indigo-600 text-white text-xs font-bold px-3 py-1.5 rounded-lg">充值</button>
                </div>
                <p class="text-[10px] text-slate-400">打錯了可以輸入負數扣回</p><div class="tuLog text-[11px] text-slate-500"></div>
            </div></div>
            <div class="bg-white rounded-xl border border-slate-200 p-3 sm:p-4 shadow-sm lg:order-1 lg:flex-1"><p class="font-bold text-slate-800 text-sm mb-2">🛒 商品<span class="text-[11px] font-normal text-slate-400">（學生在角色視窗購買）</span></p>
                <div class="grid gap-2 sm:grid-cols-2">${goods("look", "角色變換卡", "男女角互換，限 Lv.10 以前", 2000)}${goods("job", "轉職變更卡", "更換一轉職業", 5000)}${goods("converter", "萬用碎片轉換器", "多的碎片＋50 P → 萬用碎片，每週限 5 個", 200)}${SKINS.map(([k, n, price]) => `<div class="flex items-center gap-3 rounded-xl border border-slate-200 p-3">${skinPair(k, "h-20 w-12")}<div class="min-w-0"><p class="text-sm font-bold text-slate-700">${n}</p><p class="text-[11px] text-slate-500">男女版分開買，只能穿目前性別的版本</p><p class="mt-1 inline-block rounded-md bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-700">每版 <span data-price="${k}">${price}</span> P</p></div></div>`).join("")}</div></div>`;
        const set = document.createElement("div");
        set.className = "rounded-xl border border-indigo-200 bg-indigo-50 p-3 space-y-2";
        set.innerHTML = `<p class="text-sm font-bold text-slate-800">⚙️ 商品設定<span class="text-[11px] font-normal text-indigo-600">（全校共用，存檔後學生立即適用）</span></p>
            ${SHOP_ITEMS.map(([k, n, , unit]) => `<div data-shop="${k}" class="flex items-center gap-2 rounded-lg bg-white border border-slate-200 p-2 text-xs"><span class="min-w-0 flex-1 font-bold text-slate-700">${n}</span><input type="number" inputmode="numeric" min="1" step="1" aria-label="${n}價格" class="ssPrice w-24 rounded-lg border border-slate-300 px-2 py-1 text-right font-bold"><span class="w-4 text-slate-500">${unit}</span><label class="flex shrink-0 items-center gap-1 font-bold text-slate-600"><input type="checkbox" class="ssOn">上架</label></div>`).join("")}
            <button type="button" class="ssSave w-full rounded-lg bg-indigo-600 py-2 text-xs font-bold text-white" disabled>儲存設定</button><p class="ssNote hidden text-[11px] font-bold text-slate-500">只有指定帳號能修改</p>`;
        box.querySelector(".lg\\:order-1").appendChild(set);
        const save = set.querySelector(".ssSave");
        const show = d => {
            set.querySelectorAll("[data-shop]").forEach(row => {
                const k = row.dataset.shop, c = shopCfg(d.items, k);
                row.querySelector(".ssPrice").value = c.price; row.querySelector(".ssOn").checked = c.on;
                row.querySelector(".ssPrice").disabled = row.querySelector(".ssOn").disabled = !d.canEdit;
                const tag = box.querySelector(`[data-price="${k}"]`);
                if (tag) tag.textContent = c.price;
            });
            save.disabled = !d.canEdit;
            save.classList.toggle("hidden", !d.canEdit);
            set.querySelector(".ssNote").classList.toggle("hidden", d.canEdit);
        };
        sb.rpc("game_shop_settings_get").then(({ data, error }) => error ? alert("商品設定讀取失敗：" + error.message) : show(data));
        save.onclick = async () => {
            const items = {};
            for (const row of set.querySelectorAll("[data-shop]")) {
                const price = Number(row.querySelector(".ssPrice").value);
                if (!Number.isInteger(price) || price < 1) return alert("價格請輸入 1 以上的整數");
                items[row.dataset.shop] = { price, on: row.querySelector(".ssOn").checked };
            }
            save.disabled = true;
            const { data, error } = await sb.rpc("game_shop_settings_save", { p_items: items });
            save.disabled = false;
            if (error) return alert("儲存失敗：" + error.message);
            show(data); alert("已儲存");
        };
        tab.appendChild(box);
        tab.showHunt(tab.dataset.hunt || "boss");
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
