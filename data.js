// --- 網站設定區 ---
const siteConfig = {
    // 每次上線新教材時改成當天，格式固定 YYYY-MM-DD；超過 60 天首頁就不顯示。
    lastUpdated: "2026-12-30"
};

// --- 課程資料區 ---
const lessonData = [
    {
        title: "文昌鐘",
        category: "language",
        url: "wen_chang_clock/wen_chang_clock.html",
        tagClass: "lang",
        tagName: "日文學習",
        desc: "文昌帝君顯靈中。"
    },
    {
        title: "日文假名特訓",
        category: "language",
        url: "language/japanese/jp_menu.html",
        tagClass: "lang",
        tagName: "日文學習",
        desc: "包含平假名、片假名以及濁音的完整練習，適合初學者入門。"
    },
    {
        title: "鳩特國中英文練習區",
        category: "language",
        url: "junior/english/index.html",
        tagClass: "lang",
        tagName: "國中英文",
        desc: "整合單字自習、單字測驗與基礎文法練習，依年級學期與教材範圍開始挑戰。"
    },
    {
        title: "鳩特花牌",
        category: "games",
        url: "games/hanafuda_koikoi.html",
        thumb: "games/thumbs/hanafuda.svg",
        tagClass: "game",
        tagName: "益智遊戲",
        desc: "和四位鳩特對戰日本花札「こいこい」，附機率小幫手與日語唸役。"
    },
    {
        title: "鳩特拉密",
        category: "games",
        url: "games/rummikub.html",
        thumb: "games/thumbs/rummikub.svg",
        tagClass: "game",
        tagName: "益智遊戲",
        desc: "和三位鳩特對戰拉密牌：排順子與同號組、破冰、拆牌重組，手機一屏就能玩。"
    },
    {
        title: "鳩特立直麻將",
        category: "games",
        url: "games/riichi.html",
        thumb: "games/thumbs/riichi.svg",
        tagClass: "game",
        tagName: "益智遊戲",
        desc: "和三隻鳩特刺蝟打日式麻將，四級電腦、日文播報與役滿演出，附會打台灣麻將就能上手的新手教學。"
    },
    {
        title: "鳩特將棋",
        category: "games",
        url: "games/shogi.html",
        thumb: "games/thumbs/shogi.svg",
        tagClass: "game",
        tagName: "益智遊戲",
        desc: "和五位鳩特下將棋，有本將棋與五五將棋，附新手教學、詰將棋與 3D 木駒棋盤。"
    },
    {
        title: "鳩特象棋",
        category: "games",
        url: "games/xiangqi.html",
        thumb: "games/thumbs/xiangqi.svg",
        tagClass: "game",
        tagName: "益智遊戲",
        desc: "和五位鳩特下象棋，附新手教學、殺局挑戰、戰術練習與 3D 象牙棋盤。"
    },
    {
        title: "鳩特西洋棋",
        category: "games",
        url: "games/chess.html",
        thumb: "games/thumbs/chess.svg",
        tagClass: "game",
        tagName: "益智遊戲",
        desc: "和五位鳩特下西洋棋，附新手教學、Checkmate 挑戰、下棋學英文與 3D 大理石棋盤。"
    },
    {
        title: "鳩特踩地雷",
        category: "games",
        url: "games/minesweeper.html",
        thumb: "games/thumbs/minesweeper.svg",
        tagClass: "game",
        tagName: "益智遊戲",
        desc: "作戰地圖風的踩地雷，三種難度，每一盤都保證只靠推理就能解開。"
    },
    {
        title: "鳩特數獨",
        category: "games",
        url: "games/sudoku.html",
        thumb: "games/thumbs/sudoku.svg",
        tagClass: "game",
        tagName: "益智遊戲",
        desc: "和紙朱印風的數獨，五種難度，可用種子碼和同學比同一題。"
    },
    {
        title: "鳩特五子棋",
        category: "games",
        url: "games/gomoku.html",
        thumb: "games/thumbs/gomoku.svg",
        tagClass: "game",
        tagName: "益智遊戲",
        desc: "榧木棋盤上的五子棋，可選連幾條與棋盤大小，還有會擲骰作弊的鳩特，也能進三間線上對戰房和同學對決。"
    },
    {
        title: "鳩特黑白棋",
        category: "games",
        url: "games/reversi.html",
        thumb: "games/thumbs/reversi.svg",
        tagClass: "game",
        tagName: "益智遊戲",
        desc: "夾住就翻面的黑白棋，五級電腦、雙人同機或進三間線上房和同學對決，附開局與結局的新手教學。"
    },
    {
        title: "鳩特西瓜棋",
        category: "games",
        url: "games/watermelon.html",
        thumb: "games/thumbs/watermelon.svg",
        tagClass: "game",
        tagName: "益智遊戲",
        desc: "沿著西瓜紋路走棋的童玩，21 個棋點、雙方各六子，把對方圍住就能擊飛，可線上對決，附新手教學。"
    },
    {
        title: "鳩特十字戲",
        category: "games",
        url: "games/ludo.html",
        thumb: "games/thumbs/ludo.svg",
        tagClass: "game",
        tagName: "益智遊戲",
        desc: "擲 6 出發、繞圈回家的 Ludo，二到四人同機或線上同樂，人數不夠由鳩特補位，附新手教學。"
    },
    {
        title: "鳩特模擬股市",
        category: "games",
        url: "games/stock.html",
        thumb: "games/thumbs/stock.svg",
        tagClass: "game",
        tagName: "理財練習",
        desc: "用 100 萬虛擬資金挑戰真實台股，跟著情境學開戶、買賣、交割，看懂基本面、技術面、籌碼面，和同學比報酬率。"
    },
    {
        title: "九九乘法試煉（二年級）",
        category: "elementary",
        grades: [2],
        url: "elementary/multiplication_table_trial.html",
        tagClass: "math",
        tagName: "國小數學",
        desc: "從分組練習到單人快問快答與雙人搶答，熟練二年級九九乘法表。"
    },
    {
        title: "除法（三年級）",
        category: "elementary",
        grades: [3],
        url: "elementary/division_grade3.html",
        tagClass: "math",
        tagName: "國小數學",
        desc: "依南一三上第六單元逐節練習：認識除法、餘數、商為一位數的直式除法、0 和 1 的除法、偶數和奇數；分步作答，含是非、選擇與十題綜合測驗。"
    },
    {
        title: "五位數加減法（四年級）",
        category: "elementary",
        grades: [4],
        url: "elementary/five_digit_add_sub.html",
        tagClass: "math",
        tagName: "國小數學",
        desc: "把進位與借位寫進直式，練習五位數加減法與連續借位。"
    },
    {
        title: "三位數以內的乘法（四年級）",
        category: "elementary",
        grades: [4],
        url: "elementary/multiplication_upto_three_digits.html",
        tagClass: "math",
        tagName: "國小數學",
        desc: "逐列完成一、二、三位數乘法的部分積與最後答案。"
    },
    {
        title: "小數乘法與除法（五年級）",
        category: "elementary",
        grades: [5],
        url: "elementary/decimal_times_div.html",
        tagClass: "math",
        tagName: "國小數學",
        desc: "練習小數乘法，以及小數除以整數的直式計算。"
    },
    {
        title: "分數的加減法（五年級）",
        category: "elementary",
        grades: [5],
        url: "elementary/fraction_add_sub_grade5.html",
        tagClass: "math",
        tagName: "國小數學",
        desc: "依序完成同分母、異分母與帶分數加減法，進階模式再一路約成最簡分數。"
    },
    {
        title: "單位換算特訓（五年級）",
        category: "elementary",
        grades: [5],
        url: "elementary/unit_convert.html",
        tagClass: "math",
        tagName: "國小數學",
        desc: "挑戰長度、重量、面積、容積換算！用「小數點漂移」輕鬆破解單位大魔王。"
    },
    {
        title: "時間乘法與除法（五年級）",
        category: "elementary",
        grades: [5],
        url: "elementary/time_times_div.html",
        tagClass: "math",
        tagName: "國小數學",
        desc: "挑戰時間的乘法與除法。"
    },
    {
        title: "比率與百分率（五年級）",
        category: "elementary",
        grades: [5],
        url: "elementary/rate_ratio_percentage.html",
        tagClass: "math",
        tagName: "國小數學",
        desc: "練習比率、百分率換算與折扣應用；十題考卷可跳題、標記待檢查，交卷後查看解析。"
    },
    {
        title: "質數合數大挑戰（五年級）",
        category: "elementary",
        grades: [5],
        url: "elementary/prime_test.html",
        tagClass: "math",
        tagName: "國小數學",
        desc: "質數？合數？都不是？"
    },
    {
        title: "因數鵲巢（五年級）",
        category: "elementary",
        grades: [5],
        url: "elementary/factor_magpie_nest.html",
        tagClass: "math",
        tagName: "國小數學",
        desc: "把小鳩排成完整的長方形，找出一個數的所有因數配對。"
    },
    {
        title: "小數的除法（六年級）",
        category: "elementary",
        grades: [6],
        url: "elementary/decimal_division_grade6.html",
        tagClass: "math",
        tagName: "國小數學",
        desc: "先移動除數與被除數的小數點，再完成整數除以小數、小數除以小數的直式計算。"
    },
    {
        title: "間隔問題（六年級）",
        category: "elementary",
        grades: [6],
        url: "elementary/interval_problems_grade6.html",
        tagClass: "math",
        tagName: "國小數學",
        desc: "先找間隔數，再計算距離、數量與間距；練習端點配置、封閉一圈；十題考卷可跳題與標記待檢查。"
    },
    {
        title: "比與比值（六年級）",
        category: "elementary",
        grades: [6],
        url: "elementary/ratio_value_grade6.html",
        tagClass: "math",
        tagName: "國小數學",
        desc: "按順序寫出比、求比值、化成最簡整數比，再練習按比分配與十題綜合測驗。"
    },
    {
        title: "基準量與比較量（六年級）",
        category: "elementary",
        grades: [6],
        url: "elementary/base_compare_grade6.html",
        tagClass: "math",
        tagName: "國小數學",
        desc: "先判斷基準量，再選算式求兩量之和、兩量之差或反推基準量；含是非、選擇與十題綜合測驗。"
    },
    {
        title: "圓形與扇形（六年級）",
        category: "elementary",
        grades: [6],
        url: "elementary/circle_sector_grade6.html",
        tagClass: "math",
        tagName: "國小數學",
        desc: "先求半徑，再選算式算出圓面積、扇形面積、弧長與倍率；含陰影面積、複合圖形周長附圖、是非、選擇與十題綜合測驗。"
    },
    {
        title: "速率（六年級）",
        category: "elementary",
        grades: [6],
        url: "elementary/rate_grade6.html",
        tagClass: "math",
        tagName: "國小數學",
        desc: "時間換算、速率距離時間、速率單位換算與相遇追趕；先統一單位再列式，含看圖表、是非、選擇與十題綜合測驗。"
    },
    {
        title: "整數加減闖關（國一）",
        category: "junior",
        grades: [7],
        url: "junior/math/integer_add_sub_grade7.html",
        tagClass: "math",
        tagName: "國中數學",
        desc: "自由選擇正負整數加減題型，直接心算作答，再挑戰十題考試與連續答對闖關。"
    },
    {
        title: "以符號列式、運算（國一上 3-1）",
        category: "junior",
        grades: [7],
        url: "junior/math/algebra_expr_grade7.html",
        tagClass: "math",
        tagName: "國中數學",
        desc: "化簡練習可拖曳項卡片，把同類項排在一起再合併；另有代入練習。四級難度、隨機換數字、三層提示與常見錯誤提醒。"
    },
    {
        title: "解一元一次方程式（國一上 3-2）",
        category: "junior",
        grades: [7],
        url: "junior/math/algebra_solve_grade7.html",
        tagClass: "math",
        tagName: "國中數學",
        desc: "等量公理、移項拖拉、綜合解題與檢驗解練習，拖曳卡片一步步解方程式。"
    },
    {
        title: "常見次方表（國一）",
        category: "junior",
        grades: [7],
        url: "junior/math/common_powers_trial.html",
        tagClass: "math",
        tagName: "國中數學",
        desc: "熟練底數 2～10 的常見次方，並挑戰單人快問快答與雙人搶答。"
    },
    {
        title: "完全平方大挑戰（國二）",
        category: "junior",
        grades: [8],
        url: "junior/math/perfect_square_challenge.html",
        tagClass: "math",
        tagName: "國中數學",
        desc: "從 1～20 或 1～40 的底數中辨認平方值，挑戰單人快答與雙人搶答。"
    },
    {
        title: "最簡根式大挑戰（國二）",
        category: "junior",
        grades: [8],
        url: "junior/math/simplest_radical_challenge.html",
        tagClass: "math",
        tagName: "國中數學",
        desc: "判斷是否為最簡根式，或四選一選出化簡結果；基礎 1～50、精熟 1～100，可單人快答與雙人 PK。"
    },
    {
        title: "光的反射與折射（國二）",
        category: "junior",
        grades: [8],
        url: "junior/science/geometric_optics.html",
        tagClass: "phys",
        tagName: "國中理化",
        desc: "拖曳雷射驗證反射定律與漫射、折射與全反射、水中硬幣變淺；再用平面鏡、凹凸面鏡與透鏡成像，以光屏驗證實像與虛像。含自修任務與投影模式。"
    },
    {
        title: "物質加熱曲線與三態變化（國二）",
        category: "junior",
        grades: [8],
        url: "junior/science/heating_curve.html",
        tagClass: "phys",
        tagName: "國中理化",
        desc: "透過加熱曲線與巨觀、微觀畫面熟悉曲線意義。"
    },
    {
        title: "尺規作圖基本技巧（國二）",
        category: "junior",
        grades: [8],
        url: "junior/math/CAR.html",
        tagClass: "math",
        tagName: "國中數學",
        desc: "透過鳩特精心設計的步驟，一步一步領悟尺規作圖方式"
    },
    {
        title: "尺規作圖做三角形（國二）",
        category: "junior",
        grades: [8],
        url: "junior/math/CAR_Triangle.html",
        tagClass: "math",
        tagName: "國中數學",
        desc: "透過鳩特精心設計的步驟，一步一步用尺規作圖完成指定三角形"
    },
    {
        title: "乘法公式基礎練習（國二）",
        category: "junior",
        grades: [8],
        url: "junior/math/multiplication_formulas.html",
        tagClass: "math",
        tagName: "國中數學",
        desc: "逐步練習和的平方、差的平方與平方差，並挑戰五分鐘十題考試。"
    },
    {
        title: "根式的四則運算（國二）",
        category: "junior",
        grades: [8],
        url: "junior/math/radical_arithmetic_grade8.html",
        tagClass: "math",
        tagName: "國中數學",
        desc: "依序練習根式乘除、有理化、加減、四則與乘法公式；逐列填空檢查，再挑戰十分鐘十題測驗。"
    },
    {
        title: "多項式的加減法（國二）",
        category: "junior",
        grades: [8],
        url: "junior/math/polynomial_add_sub_grade8.html",
        tagClass: "math",
        tagName: "國中數學",
        desc: "從對齊同類項、補上缺項與去括號開始，逐步完成多項式加減運算。"
    },
    {
        title: "多項式乘除法（國二）",
        category: "junior",
        grades: [8],
        url: "junior/math/polynomial_mul_div_grade8.html",
        tagClass: "math",
        tagName: "國中數學",
        desc: "逐步練習單項式與多項式乘除、乘法公式，以及補缺項後完成多項式長除法。"
    },
    {
        title: "因式分解（國二）",
        category: "junior",
        grades: [8],
        url: "junior/math/factorization_grade8.html",
        tagClass: "math",
        tagName: "國中數學",
        desc: "用代數磚拼長方形看懂因式分解，再練判型快答；提公因式、平方差、完全平方與十字交乘逐列填空，最後挑戰十分鐘十題考試。"
    },
    {
        title: "常見元素的週期表（國二）",
        category: "junior",
        grades: [8],
        url: "junior/science/periodic_table.html",
        tagClass: "chem",
        tagName: "國中理化",
        desc: "常見的元素週期表，讓我們邊玩邊學吧！"
    },
    {
        title: "元素JUNO！（國二）",
        category: "junior",
        grades: [8],
        url: "junior/science/element_uno.html",
        tagClass: "chem",
        tagName: "國中理化",
        desc: "來場元素JUNO吧！"
    },
    {
        title: "月相觀測（國三）",
        category: "junior",
        grades: [9],
        url: "junior/science/moon_phase.html",
        tagClass: "phys",
        tagName: "國中地科",
        desc: "從地球北極上空俯瞰日、地、月，選初一、初七、十五、廿二與 0、6、12、18 點，再進入地球用第一人稱（附方位）看月亮在哪、亮哪一邊；含滑桿自由模式、月出月落、講解表、自修任務與投影模式。"
    },
    {
        title: "時區地球儀：世界現在幾點？（國三）",
        category: "junior",
        grades: [9],
        url: "junior/geography/timezone_globe.html",
        tagClass: "phys",
        tagName: "國中地理",
        desc: "轉動地球、比較各地時鐘與日期，在探索、引導任務與十題練習中掌握 UTC 時差、跨午夜和旅行抵達時間。"
    },
    {
        title: "多項式函數圖形（高一）",
        category: "senior",
        grades: [10],
        url: "senior/math/poly_function_graphing.html",
        tagClass: "math",
        tagName: "高中數學",
        desc: "透過調整係數，即時觀察一次、二次、三次多項式函數圖形的變化。"
    },
    {
        title: "化學反應式平衡（高一）",
        category: "senior",
        grades: [10],
        url: "senior/chemistry/equation_balance.html",
        tagClass: "chem",
        tagName: "高中化學",
        desc: "調整係數、觀察微觀組成與原子守恆，再以自修模式練習配平觀念與最簡整數比。"
    },
    {
        title: "燃燒分析法（高一）",
        category: "senior",
        grades: [10],
        url: "senior/chemistry/combustion_analysis.html",
        tagClass: "chem",
        tagName: "高中化學",
        desc: "看 2D／3D 動畫中的燃燒與吸收過程，用表格法由吸收管增重推算實驗式與分子式；整數莫耳題庫、一鍵出新題，含投影模式。"
    },
    {
        title: "水波與光波：干涉與繞射（高一）",
        category: "senior",
        grades: [10],
        url: "senior/physics/wave_interference.html",
        tagClass: "phys",
        tagName: "高中物理",
        desc: "追蹤水波波峰、波谷與觀測點，再比較單、雙狹縫光紋，透過定性自修題連結生活應用。"
    },
    {
        title: "直線運動與斜拋運動（高一）",
        category: "senior",
        grades: [10],
        url: "senior/physics/motion_lab.html",
        tagClass: "phys",
        tagName: "高中物理",
        desc: "調整初速、加速度與拋射角，看 x–t、v–t 圖與軌跡同步變化；含自修任務與適合教室投影的大字模式。"
    },
    {
        title: "都卜勒效應（高一）",
        category: "senior",
        grades: [10],
        url: "senior/physics/doppler_lab.html",
        tagClass: "phys",
        tagName: "高中物理",
        desc: "分開比較聲源移動與觀察者移動時的視波長、視波速、視頻率；看波前、數閃光、聽音高，含自修任務與投影模式。"
    },
    {
        title: "光電效應實驗室（高一）",
        category: "senior",
        grades: [10],
        url: "senior/physics/photoelectric_effect.html",
        tagClass: "phys",
        tagName: "高中物理",
        desc: "調波長、強度、電壓找出停止電壓，畫 I–V 曲線、量出普朗克常數，並和波動說的預測並排比較。"
    },
    {
        title: "高中光譜實驗（高一）",
        category: "senior",
        grades: [10],
        url: "senior/physics/spectrum.html",
        tagClass: "phys",
        tagName: "高中物理",
        desc: "連續、吸收、發射三種光譜，用真實能階解釋躍遷；還能比對太陽暗線、辨識神秘光譜。"
    },
    {
        title: "向量加減與內積（高二）",
        category: "senior",
        grades: [11],
        url: "senior/math/vector_explorer.html",
        tagClass: "math",
        tagName: "高中數學",
        desc: "拖曳向量端點，連動分量、加減法、夾角、內積與投影，並辨別零向量的特殊情況。"
    },
    {
        title: "化學計量與限量試劑（高一）",
        category: "senior",
        grades: [10],
        url: "senior/chemistry/stoichiometry.html",
        tagClass: "chem",
        tagName: "高中化學",
        desc: "由粒子數、莫耳數與質量判斷限量試劑，追蹤反應前後的消耗、產物與剩餘量。"
    },
    {
        title: "酸鹼滴定與 pH（高三）",
        category: "senior",
        grades: [12],
        url: "senior/chemistry/acid_base_titration.html",
        tagClass: "chem",
        tagName: "高中化學",
        desc: "逐滴加入強鹼，比較強酸、弱酸的滴定曲線，區分當量點與指示劑的變色終點。"
    },
    {
        title: "天球與太陽軌跡（高一）",
        category: "senior",
        grades: [10],
        url: "senior/earth/celestial_sun.html",
        tagClass: "phys",
        tagName: "高中地科",
        desc: "黃道是太陽一年的路、日行軌跡是太陽一天的圈：從公轉、天球、地平線、一年的足跡（螺旋攤開成黃道）到第一人稱與竿影，看懂兩者的關係；含自修與投影模式。"
    },
    {
        title: "天球與恆星星軌（高一）",
        category: "senior",
        grades: [10],
        url: "senior/earth/star_trails.html",
        tagClass: "phys",
        tagName: "高中地科",
        desc: "緯度會變但天球不變：選緯度後旋轉放大進入當地地平線，從外面與第一人稱看星軌、拍星軌照片，對照講義填空；含投影模式。"
    },
    {
        title: "指對數交點實驗室（高二）",
        category: "senior",
        grades: [11],
        url: "senior/math/exp_log_explorer.html",
        tagClass: "math",
        tagName: "高中數學",
        desc: "分別調整正常與反常底數，同時觀察四條指對數曲線；標記交點、探索 (e,e) 相切與 y=x 對稱。"
    },
    {
        title: "圓周運動與簡諧投影（高二）",
        category: "senior",
        grades: [11],
        url: "senior/physics/shm_circle.html",
        tagClass: "phys",
        tagName: "高中物理",
        desc: "調整振幅、角頻率、初相與平衡位置，連動圓周投影、位置／速度／加速度時間圖及能量。"
    },
    {
        title: "平面族示意動畫（高二）",
        category: "senior",
        grades: [11],
        url: "senior/math/Family_of_planes.html",
        tagClass: "math",
        tagName: "高中數學",
        desc: "透過調整k，觀察平面族是什麼概念。"
    }
];
