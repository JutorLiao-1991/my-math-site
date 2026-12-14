/* 鳩特西洋棋・著名棋譜（第一批，12 局；另含《后翼棄兵》劇中相關棋譜 6 局，共 18 局）
   走法為公開的歷史對局紀錄（事實資料），以標準代數記法（SAN）記錄；講解由鳩特數理自行撰寫。
   notes 的 at：0 是開始局面；'17w' 表示白方第 17 步走完後，'23b' 表示黑方第 23 步走完後。
   side：自己解題時由哪一方下（通常是獲勝的一方）。 */
(function(root){
const CLASSICS=[
{id:'scholars',name:'四步殺',en:'Scholar\'s Mate',white:'Mr. Schaibel',black:'Beth Harmon',place:'劇中孤兒院地下室（第1集）',year:0,result:'1-0',opening:'主教開局（四步殺）',side:1,tag:'后翼棄兵',
 moves:'e4 e5 Bc4 Nc6 Qh5 Nf6 Qxf7#',
 notes:[
  [0,'地下室的第一課','《后翼棄兵》第1集，年幼的 Beth 在孤兒院地下室向校工 Mr. Schaibel 學棋，剛入門便挨了這套經典的「四步殺」。這是西洋棋初學者最常遇到的開局陷阱。'],
  ['2w','瞄準最脆弱的 f7 格','白方出動主教到 c4，把矛頭對準黑方的 f7 兵。開局時 f7 只有黑王自己保護，是整個棋盤上最容易被突襲的弱點。'],
  ['3w','皇后早出設下雙重威脅','白皇后走到 h5，一方面攻擊 e5 兵，另一方面與 c4 主教聯手威脅一步吃 f7 並 Checkmate。平常不建議這麼早出皇后，但只要對手漏防 f7，就能立刻分出勝負。'],
  ['3b','只顧反擊卻漏看殺著','黑方跳騎士到 f6 想趕走白皇后，看似積極反擊，卻忘了守住 f7。遇到這招時，正確應法是先走 g6 逼退白皇后（因 e5 已有 Nc6 保護），或走 Qe7 直接防守 f7。'],
  [7,'四步殺成局','白皇后吃掉 f7 直接 Checkmate！黑王無路可逃，也不能吃掉白皇后，因為遠方的 c4 主教正牢牢保護著 f7。這局讓 Beth 明白：下每一步前都要先看清對手的威脅。']]},

{id:'greco',name:'格雷科的皇后犧牲',en:'Greco vs NN (1620)',white:'Gioachino Greco',black:'NN',place:'',year:1620,result:'1-0',opening:'歐文防禦',side:1,tag:'后翼棄兵',
 moves:'e4 b6 d4 Bb7 Bd3 f5 exf5 Bxg2 Qh5+ g6 fxg6 Nf6 gxh7+ Nxh5 Bg6#',
 notes:[
  [0,'古典攻擊大師的棄皇后短局','17 世紀義大利棋手 Gioachino Greco 流傳下來的經典 8 步棄皇后名局，示範國王還在中心時隨意打開王翼會付出多慘痛的代價。'],
  ['3b','輕率動 f 兵埋下禍根','黑方走 f5 想強換白方中心兵，卻把 e8 到 h5 這條直通黑王的斜線打開了。對初學者而言，國王尚未易位保護前輕易推進 f 兵非常危險。'],
  ['4b','貪吃城堡卻無視王翼危機','黑主教吃掉 g2 兵並瞄準角落的 h1 城堡，看似要白賺一個大子，但黑王周圍防線已徹底暴露，白方完全不必回頭守城堡。'],
  ['7w','棄皇后配合閃擊 Check','白方根本不救被攻擊的皇后，反手用兵吃掉 h7，同時揭開後方 h5 皇后的「閃擊 Check」！黑方唯一合法應著就是用騎士吃掉白皇后，正中白方絕殺圈套。'],
  [15,'單主教 Checkmate','黑騎士雖然吃掉了皇后，卻無法阻止致命一擊。白主教沿著暢通無阻的斜線跳到 g6，Checkmate 黑王！這局展現了西洋棋最迷人的原則：只要能 Checkmate 對方，子力價值再高也能捨棄。']]},

{id:'immortal',name:'不朽之局',en:'The Immortal Game',white:'Adolf Anderssen',black:'Lionel Kieseritzky',place:'英國倫敦',year:1851,result:'1-0',opening:'王翼棄兵（主教棄兵）',side:1,
 moves:'e4 e5 f4 exf4 Bc4 Qh4+ Kf1 b5 Bxb5 Nf6 Nf3 Qh6 d3 Nh5 Nh4 Qg5 Nf5 c6 g4 Nf6 Rg1 cxb5 h4 Qg6 h5 Qg5 Qf3 Ng8 Bxf4 Qf6 Nc3 Bc5 Nd5 Qxb2 Bd6 Bxg1 e5 Qxa1+ Ke2 Na6 Nxg7+ Kd8 Qf6+ Nxf6 Be7#',
 notes:[
  [0,'不朽之局','1851 年倫敦舉辦了第一屆國際比賽，比賽期間 Anderssen 和 Kieseritzky 下了這盤非正式對局。白方先後送掉一個主教、兩個城堡和皇后，最後只靠剩下的輕子 Checkmate。'],
  ['2w','王翼棄兵','白方送出 f 兵，換取中央與快速出子，這是十九世紀最流行的攻擊開局。'],
  ['3b','國王失去 Castling','黑皇后 Check，白國王只能走 Kf1，從此失去 Castling 的權利。'],
  ['11b','主教不要了','白方乾脆放著 b5 主教被吃，專心用士兵追趕黑皇后、搶出子的時間。'],
  ['17b','騎士衝進中央','騎士衝到 d5，威脅 Nxf6+ 與 Nc7+。黑方吃了 b2 士兵，下一步就要吃 a1 城堡。'],
  ['18w','兩個城堡都送','白方不理會兩個城堡，主教走到 d6，控制 e7 和 f8，黑國王的退路被切斷。'],
  ['19w','關上長斜線','e5 士兵擋住黑皇后從 b2 往 g7 的斜線，讓它回不來防守。'],
  ['19b','黑方子力大幅領先','黑方連第二個城堡也吃掉了，白方少了兩個城堡和一個主教，卻掌握了攻勢。'],
  ['22w','連皇后也送','最後一擊：皇后也送給黑方，騎士只能吃它。'],
  [45,'Checkmate','只剩兩個騎士和一個主教，卻完成 Checkmate。這局後來被稱為「不朽之局」。']]},

{id:'evergreen',name:'常青之局',en:'The Evergreen Game',white:'Adolf Anderssen',black:'Jean Dufresne',place:'德國柏林',year:1852,result:'1-0',opening:'伊文斯棄兵',side:1,
 moves:'e4 e5 Nf3 Nc6 Bc4 Bc5 b4 Bxb4 c3 Ba5 d4 exd4 O-O d3 Qb3 Qf6 e5 Qg6 Re1 Nge7 Ba3 b5 Qxb5 Rb8 Qa4 Bb6 Nbd2 Bb7 Ne4 Qf5 Bxd3 Qh5 Nf6+ gxf6 exf6 Rg8 Rad1 Qxf3 Rxe7+ Nxe7 Qxd7+ Kxd7 Bf5+ Ke8 Bd7+ Kf8 Bxe7#',
 notes:[
  [0,'常青之局','1852 年柏林，Anderssen 再次以華麗的犧牲取勝。後來 Steinitz 稱讚這局是 Anderssen 桂冠上「常青」的一片葉子。'],
  ['4w','伊文斯棄兵','白方送出 b 兵，好讓 c3、d4 士兵佔領中央，加快出子。'],
  ['7w','準備圍攻','白方 Castling 後，所有兵力準備衝向還留在中央的黑國王。'],
  ['11w','封住 Castling','主教瞄準 f8，黑國王沒辦法安全地短 Castling。'],
  ['19b','黑方的威脅','黑皇后吃掉 f3 騎士，威脅 Qxg2# 。白方看起來岌岌可危⋯⋯'],
  ['20w','搶先動手','白方先下手：每一步都是 Check，黑方根本沒空走 Qxg2。'],
  ['21w','皇后犧牲','皇后衝進 d7，黑國王只能吃它。'],
  ['22w','雙 Check','主教 Check，同時讓開 d 線，d1 城堡也在 Check。雙 Check 只能靠走國王解圍。'],
  [47,'Checkmate','兩個主教加上 f6 士兵，把黑國王困死在 f8。']]},

{id:'opera',name:'歌劇院之局',en:'The Opera Game',white:'Paul Morphy',black:'布朗斯維克公爵與伊蘇瓦爾伯爵（聯手）',place:'法國巴黎',year:1858,result:'1-0',opening:'菲利多防禦',side:1,
 moves:'e4 e5 Nf3 d6 d4 Bg4 dxe5 Bxf3 Qxf3 dxe5 Bc4 Nf6 Qb3 Qe7 Nc3 c6 Bg5 b5 Nxb5 cxb5 Bxb5+ Nbd7 O-O-O Rd8 Rxd7 Rxd7 Rd1 Qe6 Bxd7+ Nxd7 Qb8+ Nxb8 Rd8#',
 notes:[
  [0,'歌劇院之局','1858 年，美國棋手 Paul Morphy 在巴黎歌劇院的包廂裡，對上兩位聯手的貴族。這局是「快速出子、搶先攻擊」最經典的教材，非常適合初學者。'],
  ['3b','牽制','黑方主教牽制 f3 騎士：騎士一走，d1 皇后就會被吃。'],
  ['5w','皇后順勢出動','黑方用主教換掉騎士，白皇后順勢走到 f3，等於白白多出一步。'],
  ['7w','雙重威脅','皇后和 c4 主教一起瞄準 f7，同時還攻擊 b7 士兵。'],
  ['10w','用子力換時間','Morphy 用騎士換兩個士兵，打開 b、c 線，讓黑國王留在中央無處可躲。'],
  ['12w','長 Castling','國王躲到安全的地方，d1 城堡立刻加入 d 線的攻擊。全部兵力都動員了。'],
  ['13w','消除防守者','城堡吃掉 d7 騎士，拆掉黑方的防線。'],
  ['16w','皇后犧牲','皇后衝到 b8 Check！騎士只能吃它，d8 就空出來了。'],
  [33,'Checkmate','白方只用一個城堡和一個主教就完成 Checkmate；黑方的 h8 城堡和 f8 主教從頭到尾都沒動過。']]},

{id:'steinitz',name:'Hastings 的城堡之舞',en:'Steinitz vs. von Bardeleben',white:'Wilhelm Steinitz',black:'Curt von Bardeleben',place:'英國 Hastings',year:1895,result:'1-0',opening:'義大利開局',side:1,
 moves:'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d4 exd4 cxd4 Bb4+ Nc3 d5 exd5 Nxd5 O-O Be6 Bg5 Be7 Bxd5 Bxd5 Nxd5 Qxd5 Bxe7 Nxe7 Re1 f6 Qe2 Qd7 Rac1 c6 d5 cxd5 Nd4 Kf7 Ne6 Rhc8 Qg4 g6 Ng5+ Ke8 Rxe7+ Kf8 Rf7+ Kg8 Rg7+ Kh8 Rxh7+',
 notes:[
  [0,'Hastings 1895','第一位世界冠軍 Steinitz 執白。這局以一個「誰都不能吃」的城堡聞名。'],
  ['17w','送出士兵','白方送出 d 兵，把 d4 讓給騎士，準備跳到 e6。'],
  ['21w','騎士 Check','騎士跳到 g5 Check，黑國王被迫回到 e8。'],
  ['22w','不能吃的城堡','城堡衝進 e7 Check。黑方吃不得：Qxe7 的話白方 Rxc8+ 吃掉城堡；Kxe7 的話 Re1+ 一路追殺。'],
  ['24w','第七橫列來回 Check','城堡在第七橫列來回 Check。黑方只要吃它，白方的皇后和騎士就會接著攻擊。'],
  [49,'離席的對手','Bardeleben 沒有認輸，直接離開會場，最後超時判負。Steinitz 隨後向觀眾演示了接下來的 Checkmate：25…Kg8 26.Rg7+ Kh8 27.Qh4+ Kxg7 28.Qh7+ Kf8 29.Qh8+ Ke7 30.Qg7+ Ke8 31.Qg8+ Ke7 32.Qf7+ Kd8 33.Qf8+ Qe8 34.Nf7+ Kd7 35.Qd6#。可以按「沙盤推演」自己擺一次。']]},

{id:'rubinstein',name:'Rubinstein 的不朽之局',en:'Rotlewi vs. Rubinstein',white:'Georg Rotlewi',black:'Akiba Rubinstein',place:'波蘭羅茲',year:1907,result:'0-1',opening:'后翼棄兵（拒絕）',side:-1,
 moves:'d4 d5 Nf3 e6 e3 c5 c4 Nc6 Nc3 Nf6 dxc5 Bxc5 a3 a6 b4 Bd6 Bb2 O-O Qd2 Qe7 Bd3 dxc4 Bxc4 b5 Bd3 Rd8 Qe2 Bb7 O-O Ne5 Nxe5 Bxe5 f4 Bc7 e4 Rac8 e5 Bb6+ Kh1 Ng4 Be4 Qh4 g3 Rxc3 gxh4 Rd2 Qxd2 Bxe4+ Qg2 Rh3',
 notes:[
  [0,'Rubinstein 的不朽之局','1907 年波蘭羅茲，Akiba Rubinstein 執黑。黑方兩個主教從遠方瞄準白國王，最後連續犧牲取勝。'],
  ['19b','兩支長槍','b7、b6 兩個主教都斜斜地對準白方王翼。'],
  ['20b','騎士逼近','騎士跳到 g4，準備讓皇后走到 h4，直攻 h2。'],
  ['21w','想擋住斜線','白方用主教擋在 e4，想切斷 b7 主教的長斜線。'],
  ['22b','不管皇后','黑皇后正被 g3 士兵攻擊，Rubinstein 卻不理它，先用城堡吃掉 c3 騎士。'],
  ['23b','再送一個城堡','城堡再衝進 d2，把白皇后引開，e4 主教就失去保護。'],
  ['24b','長斜線打開了','主教吃 e4 Check，b7 到 h1 的長斜線完全打通。'],
  [50,'白方認輸','黑方威脅 Rxh2#（g4 騎士保護 h2），而 g2 皇后被 e4 主教牽制，白方擋不住，只好認輸。']]},

{id:'reti',name:'十一步的皇后犧牲',en:'Réti vs. Tartakower',white:'Richard Réti',black:'Savielly Tartakower',place:'奧地利維也納',year:1910,result:'1-0',opening:'卡羅－康防禦',side:1,
 moves:'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Nf6 Qd3 e5 dxe5 Qa5+ Bd2 Qxe5 O-O-O Nxe4 Qd8+ Kxd8 Bg5+ Kc7 Bd8#',
 notes:[
  [0,'十一步的皇后犧牲','1910 年維也納，Réti 執白。全局只有 11 步，卻是最常被引用的短局之一。'],
  ['8w','長 Castling','白方長 Castling，城堡來到 d 線，正對著還在中央的黑國王。'],
  ['8b','貪吃的代價','黑方吃掉 e4 騎士，卻沒注意自己的國王還在 d 線上。'],
  ['9w','皇后犧牲','皇后衝到 d8 Check！黑國王只能吃它。'],
  ['10w','雙 Check','主教 Check，同時讓開 d 線，d1 城堡也在 Check。雙 Check 只能走國王。'],
  [21,'Checkmate','主教 Check，d1 城堡在背後保護它並控制 d 線，黑國王四周又被自己的棋子堵住。']]},

{id:'marshall',name:'金幣之局',en:'Levitsky vs. Marshall',white:'Stepan Levitsky',black:'Frank Marshall',place:'德國布雷斯勞（今波蘭弗羅茨瓦夫）',year:1912,result:'0-1',opening:'法蘭西防禦',side:-1,
 moves:'d4 e6 e4 d5 Nc3 c5 Nf3 Nc6 exd5 exd5 Be2 Nf6 O-O Be7 Bg5 O-O dxc5 Be6 Nd4 Bxc5 Nxe6 fxe6 Bg4 Qd6 Bh3 Rae8 Qd2 Bb4 Bxf6 Rxf6 Rad1 Qc5 Qe2 Bxc3 bxc3 Qxc3 Rxd5 Nd4 Qh5 Ref8 Re5 Rh6 Qg5 Rxh3 Rc5 Qg3',
 notes:[
  [0,'金幣之局','1912 年，美國棋手 Frank Marshall 執黑。這局以最後一步「皇后送到兩個士兵都能吃的格子」聞名。'],
  ['19b','騎士跳進中央','騎士跳到 d4，f 線上兩個城堡開始壓向白方王翼。'],
  ['22b','城堡吃主教','城堡吃掉 h3 主教。白方如果用 g 兵吃回城堡，黑方 Nf3+ 就能同時攻擊國王和 g5 皇后。'],
  ['23w','白方以為穩了','白方城堡攻擊黑皇后，以為黑方只能退回去。'],
  [46,'一步定勝負','黑皇后跳到 g3！兩個士兵和白皇后都能吃它，但：hxg3 則 Ne2#；fxg3 則 Ne2+ Kh1 Rxf1#；Qxg3 則 Ne2+ Kh1 Nxg3+ Kg1 Nxf1，黑方多出一大截。白方認輸。據說觀眾激動得把金幣撒到棋盤上。']]},

{id:'lasker',name:'國王大遊行',en:'Ed. Lasker vs. Thomas',white:'Edward Lasker',black:'George Thomas',place:'英國倫敦',year:1912,result:'1-0',opening:'荷蘭防禦',side:1,
 moves:'d4 e6 Nf3 f5 Nc3 Nf6 Bg5 Be7 Bxf6 Bxf6 e4 fxe4 Nxe4 b6 Ne5 O-O Bd3 Bb7 Qh5 Qe7 Qxh7+ Kxh7 Nxf6+ Kh6 Neg4+ Kg5 h4+ Kf4 g3+ Kf3 Be2+ Kg2 Rh2+ Kg1 Kd2#',
 notes:[
  [0,'國王大遊行','1912 年倫敦的一盤非正式對局。黑國王被一路趕過整個棋盤，最後死在白方底線。'],
  ['10w','瞄準 h7','白皇后到 h5，看起來只是攻擊 h7。'],
  ['11w','皇后犧牲','皇后吃 h7 Check！黑國王只能吃它。'],
  ['12w','雙 Check','騎士吃 f6 Check，同時讓開 d3 主教的斜線，雙 Check！國王只能往前走。'],
  ['14w','一路追趕','騎士、士兵、主教、城堡輪流 Check，把國王越趕越遠。'],
  ['17b','國王到了底線','黑國王被趕到 g1，離自己的陣地最遠的地方。'],
  [35,'Checkmate','白國王走一步，讓 a1 城堡沿著第一橫列 Checkmate。這裡用長 Castling（O-O-O）也一樣能將死。']]},

{id:'nezhmetdinov',name:'肯塔基決戰原型：涅日梅季諾夫對卡斯帕里安',en:'Nezhmetdinov vs Kasparian 1955 (Harmon vs Beltik Prototype)',white:'Rashid Nezhmetdinov',black:'Genrikh Kasparian',place:'拉脫維亞里加',year:1955,result:'1-0',opening:'卡羅－康防禦（雙騎士進攻）',side:1,tag:'后翼棄兵',
 moves:'e4 c6 Nf3 d5 Nc3 Bg4 h3 Bxf3 Qxf3 e6 g3 g6 Bg2 Bg7 O-O Nd7 Qe2 d4 Nb1 e5 d3 Ne7 f4 Qc7 a4 O-O f5 f6 Nd2 Bh6 Kh2 Kh8 fxg6 hxg6 Nf3 Bxc1 Raxc1 Nc5 c3 Nb3 Rcd1 Rad8 Nh4 Qc8 Bf3 Qe6 Bg4 Qf7 Nf3 Qg8 h4 Kg7 Rf2 Rd6 Rdf1 Rdd8 Qc2 b6 h5 c5 hxg6 dxc3 bxc3 c4 d4 exd4 cxd4 Nxd4 Nxd4 Rxd4 e5 f5 Bxf5 Qd5 Be6 Rh8+ Bh3 Nxg6 Rf7+ Kh6 Qxg6+ Kxg6 R1f6+ Kg5 Rf5+ Kg6 R7f6+ Kh7 Rh5+ Kg7 Rg5+ Kh7 Bf5#',
 notes:[
  [0,'劇中情境與原型','本局是《后翼棄兵》第 2 集〈交換〉中，貝絲・哈蒙在 1963 年肯塔基州錦標賽決賽擊敗州冠軍哈利・貝爾提克的實戰原型。原局由以凌厲棄子攻殺聞名的蘇聯大師涅日梅季諾夫執白，對陣著名殘局排局大師卡斯帕里安（1955 年）。'],
  ['2b','卡羅－康防禦登場','黑方以 c6 接著 d5 築起「卡羅－康防禦」。對初學者來說，這套開局的精髓是用 c6 支撐 d5 兵去挑戰白方中心，同時不像法蘭西防禦（e6）那樣把自家 c8 白格主教關在兵鏈裡面。'],
  ['3b','雙騎士進攻與主教的牽制','白方先出動兩匹騎士（Nf3、Nc3）形成「雙騎士進攻」。黑方立刻下 Bg4，趁還沒推 e6 之前先把白格主教派出來，順勢「牽制」白方的 f3 騎士——這匹騎士背後就是白皇后，不能輕易亂動。'],
  ['5w','棄主教換騎士，白方取得雙主教','白方用 h3 逼黑主教表態，黑方選擇 Bxf3 直接吃掉騎士。白方以 Qxf3 吃回後，不但皇后搶先進入戰鬥位置，還握有長期有利的「雙主教優勢」，因為場上兩隻主教能同時覆蓋黑白兩種格色。'],
  [11,'黑方鞏固中心，白方準備長斜線','黑方走 e6 鞏固中心並替 f8 主教開路；白方走 g3，準備把主教放到 g2，沿長斜線遙控整個棋盤。'],
  ['41w','皇后犧牲','41.Qxg6+! 棄皇后引出黑王，雙城堡輪流 Check，把國王趕到 h7。'],
  [93,'Checkmate','47.Bf5#，主教完成最後一擊。劇中 Beth 對 Beltik 的決賽正是重演這局。']]},

{id:'century',name:'世紀之局',en:'The Game of the Century',white:'Donald Byrne',black:'Bobby Fischer',place:'美國紐約',year:1956,result:'0-1',opening:'格林菲爾德防禦',side:-1,
 moves:'Nf3 Nf6 c4 g6 Nc3 Bg7 d4 O-O Bf4 d5 Qb3 dxc4 Qxc4 c6 e4 Nbd7 Rd1 Nb6 Qc5 Bg4 Bg5 Na4 Qa3 Nxc3 bxc3 Nxe4 Bxe7 Qb6 Bc4 Nxc3 Bc5 Rfe8+ Kf1 Be6 Bxb6 Bxc4+ Kg1 Ne2+ Kf1 Nxd4+ Kg1 Ne2+ Kf1 Nc3+ Kg1 axb6 Qb4 Ra4 Qxb6 Nxd1 h3 Rxa2 Kh2 Nxf2 Re1 Rxe1 Qd8+ Bf8 Nxe1 Bd5 Nf3 Ne4 Qb8 b5 h4 h5 Ne5 Kg7 Kg1 Bc5+ Kf1 Ng3+ Ke1 Bb4+ Kd1 Bb3+ Kc1 Ne2+ Kb1 Nc3+ Kc1 Rc2#',
 notes:[
  [0,'世紀之局','1956 年紐約，13 歲的 Bobby Fischer 執黑對上 Donald Byrne。這局後來被稱為「世紀之局」。'],
  ['11b','送出騎士','騎士衝到 a4，故意送給白方吃。若 Nxa4，黑方就能 Nxe4 打開長斜線。'],
  ['13b','騎士吃 e4','黑方騎士吃掉 e4 士兵，白方國王還留在中央。'],
  ['17b','皇后犧牲','史上最有名的皇后犧牲之一：黑方放著 b6 皇后被吃，主教走到 e6，換來一連串 Check。'],
  ['20b','風車','騎士和主教輪流 Check，像風車一樣一邊趕國王、一邊吃子。'],
  ['25b','結算','黑方吃回城堡。用一個皇后換到城堡、兩個主教和一個士兵，而且所有棋子配合得很好。'],
  [82,'Checkmate','黑方的城堡、主教和騎士聯手 Checkmate。']]},

{id:'larsen',name:'費雪屠龍名局：西西里南斯拉夫進攻',en:'Fischer vs Larsen 1958 (Sicilian Dragon)',white:'Bobby Fischer',black:'Bent Larsen',place:'斯洛維尼亞波爾托羅',year:1958,result:'1-0',opening:'西西里防禦（龍式變例・南斯拉夫進攻）',side:1,tag:'后翼棄兵',
 moves:'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6 Be3 Bg7 f3 O-O Qd2 Nc6 Bc4 Nxd4 Bxd4 Be6 Bb3 Qa5 O-O-O b5 Kb1 b4 Nd5 Bxd5 Bxd5 Rac8 Bb3 Rc7 h4 Qb5 h5 Rfc8 hxg6 hxg6 g4 a5 g5 Nh5 Rxh5 gxh5 g6 e5 gxf7+ Kf8 Be3 d5 exd5 Rxf7 d6 Rf6 Bg5 Qb7 Bxf6 Bxf6 d7 Rd8 Qd6+',
 notes:[
  [0,'屠龍名局的背景','1958 年波爾托羅區際賽，年僅 15 歲的美國天才鮑比・費雪以教科書般的攻殺擊潰丹麥特級大師拉森，被譽為經典「屠龍名局」。西西里防禦與激烈的異側易位攻殺，也是《后翼棄兵》貫穿全劇的核心開局主題。'],
  ['6b','西西里龍式與南斯拉夫進攻','黑方走出 g6 搭配 Bg7，兵形宛如盤踞王翼的「龍」，黑格主教從長斜線遙控整個棋盤；白方則以 Be3、f3、Qd2、Bc4 佈下著名的「南斯拉夫進攻」，準備長易位後直接推兵猛攻黑王。'],
  ['12w','異側易位，對攻競速開始','白方完成后翼易位（O-O-O），與黑方的王翼易位（O-O）形成「異側易位」。這意味著雙方不用顧忌自家國王暴露，可以直接用側翼兵線猛砸對手王城——黑方推 b5-b4 衝擊后翼，白方則瞄準王翼的 h 線與 g 線。'],
  ['15w','保留黃金斜線的精妙吃法','面對 14...Bxd5，費雪沒有順手用 e4 兵吃回，而是下出關鍵的 15.Bxd5！若用兵吃回（exd5），自家 d5 兵會擋死 b3 白格主教的視線；用主教吃回既攻擊黑方 a8 城堡，退回 Bb3 後更讓這條斜線一路貫穿到黑王所在的 g8。'],
  ['23w','棄城堡開路與致命牽制','白方先以 h4-h5-hxg6 炸開 h 線，再推 g4-g5 把防守王翼的 f6 騎士趕到 h5，隨後果斷棄城堡 22.Rxh5! 撕碎黑王屏障，接著 23.g6! 直插心臟。請注意：黑方不能吃 23...fxg6，因為白方 b3 主教正死死「牽制」著 f7 兵與背後的黑王！'],
  [61,'通路兵推進與致命 Check','黑方 23...e5 試圖切斷斜線，但白方 24.gxf7+ 逼走黑王，25.Be3 閃開 d 線威脅吃 d6，迫使黑方推 25...d5，反讓白方在 26.exd5 與 27.d6 造出無人可擋的中心通路兵（27.d6 還同時閃擊 f7 黑城堡！）。走到 31.Qd6+ 黑方認輸：若 31...Be7 則 32.Qh6# Checkmate（Bb3 封死 g8、d7 兵封死 e8），若 31...Kg7 則 32.Rg1+ 立即崩潰。']]},

{id:'borgov',name:'哈蒙對博戈夫（莫斯科決賽）',en:'Harmon vs. Borgov (Moscow Final)',white:'Beth Harmon',black:'Vasily Borgov',place:'莫斯科（劇中；原型為 1993 年比爾區際賽）',year:1968,result:'1-0',opening:'后翼棄兵接受變例',side:1,tag:'后翼棄兵',
 moves:'d4 d5 c4 dxc4 e4 Nc6 Be3 Nf6 Nc3 e5 d5 Ne7 Bxc4 Ng6 f3 Bd6 Qd2 Bd7 Nge2 a6 Bb3 b5 a4 O-O O-O Qe7 Rac1 Nh5 g3 h6 Bc2 Rab8 axb5 axb5 Ra1 Ra8 Bd3 Bb4 Rxa8 Rxa8 Qc2 Bc5 Nd1 Bd6 Nf2 Nhf4 Rc1 Qg5 Kh1 Qh5 Ng1 Nxd3 Nxd3 f5 Nc5 Bc8 Rf1 Ne7 Qd3 fxe4 fxe4 Qg6 Kg2 Kh7 Nf3 Ng8 Nh4 Qg4 Nf5 Nf6 h3 Qg6 Ne6 Ra4 b3 Rxe4 Nxd6 Bxe6 dxe6 cxd6 e7 d5 Bc5 Qe8 Qf3 Qc6 b4 Qe8 Qf5+ Kh8 Qxf6 gxf6 Rxf6 Qh5 Rf8+ Kg7 e8=Q Re2+ Kf1 Qxh3+ Kxe2 Qg2+ Rf2 Qe4+ Kd2',
 notes:[
  [0,'劇中情境與原型：莫斯科終極決戰','《后翼棄兵》第7集最終高潮：1968年莫斯科邀請賽決賽，貝絲・哈蒙執白第三度迎戰世界棋王瓦西里・博戈夫（前兩次於墨西哥城與巴黎皆落敗）。她刻意走回孤兒院地下室謝貝爾先生教她的第一個開局——后翼棄兵，象徵圓滿的成長循環。本局改編自1993年比爾區際賽伊萬丘克（Ivanchuk）對沃爾夫（Wolff）的實戰，原局最終和棋，劇組顧問卡斯帕洛夫與潘多菲尼改編後半段，讓白方於第53手Kd2獲勝。'],
  ['3w','后翼棄兵接受變例與搶佔中心','白方第2手c4主動「棄兵」，誘使黑方用中心d5兵吃掉c4兵。黑方接受棄兵後，白方立刻以3.e4同時佔領d4與e4兩大中心格，打開雙主教路線並掌控全局空間；被吃掉的c4兵並不會真的白送，白方很快便能輕鬆奪回（本局第7手即以Bxc4取回）。'],
  ['6w','推進中心兵壓縮黑方空間','黑方以5...e5反擊中心後，白方果斷推進6.d5驅趕c6騎士，迫使黑騎士退守e7再轉往g6。白方藉此建立起穩固的中心兵鏈（後續再配8.f3鞏固e4），既壓縮了黑方子力的伸展空間，也讓雙主教與騎士擁有更寬廣的作戰舞台。'],
  ['17w','后翼開啟a線爭奪直線控制權','雙方完成王翼短易位（O-O）確保國王安全後，白方運用12.a4與17.axb5主動在后翼打開a線。西洋棋中「城堡」最喜歡沒有兵阻擋的開放直線，打開a線讓白城堡能迅速進駐a1並與黑城堡交換，為後續掌控c線與滲透鋪路。'],
  ['23b','騎士轉防與博戈夫的王翼反撲','白方以22.Nd1與23.Nf2將騎士優雅轉移到王翼協助防守，同時避開黑方在后翼的糾纏。博戈夫此刻走出兇狠的23...Nhf4反擊，故意把騎士送到g3兵口中——若初學者貿然用24.gxf4吃騎士，黑方24...exf4不僅反擊e3主教，還會撕裂白王面前的護盾、引來黑方重子猛攻，因此絕對不能見子就吃。'],
  [47,'24.Rc1 穩住陣腳','白方冷靜走出 24.Rc1，把剩下的城堡調到 c 線維持子力協調，不落入黑方 f4 的誘餌。'],
  ['36w','封局','36.h3 後封局，Borgov 的封棋是 36...Qg6。'],
  ['37w','改寫歷史的一步','37.Ne6! 原局 Ivanchuk 走 37.g4 和棋，劇中 Beth 找到突破。'],
  ['41w','通路兵','41.e7，士兵直逼升變格，Borgov 41...d5 反擊。'],
  [105,'Borgov 認輸','53.Kd2，Borgov 起身認輸並鼓掌，Beth 贏下莫斯科決賽。']]},

{id:'short',name:'國王進軍',en:'Short vs. Timman',white:'Nigel Short',black:'Jan Timman',place:'荷蘭 Tilburg',year:1991,result:'1-0',opening:'阿廖欣防禦',side:1,
 moves:'e4 Nf6 e5 Nd5 d4 d6 Nf3 g6 Bc4 Nb6 Bb3 Bg7 Qe2 Nc6 O-O O-O h3 a5 a4 dxe5 dxe5 Nd4 Nxd4 Qxd4 Re1 e6 Nd2 Nd5 Nf3 Qc5 Qe4 Qb4 Bc4 Nb6 b3 Nxc4 bxc4 Re8 Rd1 Qc5 Qh4 b6 Be3 Qc6 Bh6 Bh8 Rd8 Bb7 Rad1 Bg7 R8d7 Rf8 Bxg7 Kxg7 R1d4 Rae8 Qf6+ Kg8 h4 h5 Kh2 Rc8 Kg3 Rce8 Kf4 Bc8 Kg5',
 notes:[
  [0,'國王進軍','1991 年荷蘭 Tilburg，英國的 Nigel Short 執白。一般要把國王藏好，這局白方卻讓國王親自上陣。'],
  ['26w','城堡上第七橫列','白方城堡衝上第七橫列，黑方的棋子被壓得動彈不得。'],
  ['29w','皇后鎮守 f6','皇后在 f6 Check 後站穩，黑國王四周幾乎沒有空間。'],
  ['31w','國王出發','國王從 h2 出發，準備一路走到對方陣地。'],
  ['33w','繼續前進','國王走到 f4，黑方的棋子被壓制，無力反擊。'],
  [67,'白方獲勝','國王走到 g5，下一步準備走到 h6，配合 f6 皇后在 g7 Checkmate。黑方擋不住，Timman 認輸。']]},

{id:'deepblue',name:'深藍對 Kasparov',en:'Deep Blue vs. Kasparov, Game 6',white:'深藍（IBM 電腦）',black:'Garry Kasparov',place:'美國紐約',year:1997,result:'1-0',opening:'卡羅－康防禦',side:1,
 moves:'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Nd7 Ng5 Ngf6 Bd3 e6 N1f3 h6 Nxe6 Qe7 O-O fxe6 Bg6+ Kd8 Bf4 b5 a4 Bb7 Re1 Nd5 Bg3 Kc8 axb5 cxb5 Qd3 Bc6 Bf5 exf5 Rxe7 Bxe7 c4',
 notes:[
  [0,'人機大戰','1997 年 5 月，IBM 的電腦「深藍」對上世界冠軍 Kasparov。這是六局賽的最後一局，深藍贏下這局後以 3.5 比 2.5 勝出，是電腦第一次在正式賽制中擊敗衛冕世界冠軍。'],
  ['7b','有問題的一步','黑方走 h6 驅趕騎士，卻讓白方可以用騎士犧牲。'],
  ['8w','騎士犧牲','騎士吃 e6！白方送出一個騎士，換來黑國王困在中央。'],
  ['10w','國王無法 Castling','主教 Check，黑國王只能走到 d8，再也不能 Castling。'],
  [37,'Kasparov 認輸','只下了 19 步，Kasparov 就認輸，是他職業生涯中少見的速敗。']]},

{id:'kasparov',name:'Kasparov 的不朽之局',en:'Kasparov vs. Topalov',white:'Garry Kasparov',black:'Veselin Topalov',place:'荷蘭 Wijk aan Zee',year:1999,result:'1-0',opening:'皮爾茨防禦',side:1,
 moves:'e4 d6 d4 Nf6 Nc3 g6 Be3 Bg7 Qd2 c6 f3 b5 Nge2 Nbd7 Bh6 Bxh6 Qxh6 Bb7 a3 e5 O-O-O Qe7 Kb1 a6 Nc1 O-O-O Nb3 exd4 Rxd4 c5 Rd1 Nb6 g3 Kb8 Na5 Ba8 Bh3 d5 Qf4+ Ka7 Rhe1 d4 Nd5 Nbxd5 exd5 Qd6 Rxd4 cxd4 Re7+ Kb6 Qxd4+ Kxa5 b4+ Ka4 Qc3 Qxd5 Ra7 Bb7 Rxb7 Qc4 Qxf6 Kxa3 Qxa6+ Kxb4 c3+ Kxc3 Qa1+ Kd2 Qb2+ Kd1 Bf1 Rd2 Rd7 Rxd7 Bxc4 bxc4 Qxh8 Rd3 Qa8 c3 Qa4+ Ke1 f4 f5 Kc1 Rd2 Qa7',
 notes:[
  [0,'Kasparov 的不朽之局','1999 年荷蘭 Wijk aan Zee，Kasparov 執白。很多人認為這是他一生最精彩的一局。'],
  ['13b','雙方都長 Castling','兩位國王都躲在后翼，局面看起來還很平靜。'],
  ['24w','城堡犧牲','城堡吃 d4！Kasparov 必須事先算到十幾步之後。'],
  ['25w','另一個城堡衝上來','另一個城堡衝上第七橫列 Check，黑國王被迫往白方陣地逃。'],
  ['26b','國王越走越遠','黑國王吃掉 a5 騎士，卻也走進白方的勢力範圍。'],
  ['33b','國王被趕到 c3','黑國王一路被趕到 c3，離自己的陣地越來越遠。'],
  ['36w','安靜的一步','主教退回 f1，瞄準 c4 的黑皇后，局面依然危機四伏。'],
  [87,'Topalov 認輸','黑國王從 a7 一路被趕到 e1。白方剩下皇后對城堡，Topalov 認輸。']]},

{id:'kramnik',name:'克拉姆尼克對莫羅澤維奇（2007）',en:'Kramnik vs. Morozevich (2007)',white:'Vladimir Kramnik',black:'Alexander Morozevich',place:'墨西哥城',year:2007,result:'1-0',opening:'加泰隆尼亞開局（開放變例）',side:1,tag:'后翼棄兵',
 moves:'Nf3 Nf6 c4 e6 g3 d5 d4 dxc4 Bg2 a6 Ne5 Bb4+ Nc3 Nd5 O-O O-O Qc2 b5 Nxd5 exd5 b3 c6 e4 f6 exd5 fxe5 bxc4 exd4 dxc6 Be6 cxb5 d3 c7 Qd4 Qa4 Nd7 Be3 Qd6 Bxa8 Rxa8 Bf4 Qf8 b6 Ne5 Bxe5 Qf3 Qd1 Qe4 b7 Rf8 c8=Q Bd5 f3',
 notes:[
  [0,'劇中原型與賽事背景','本局原型為 2007 年克拉姆尼克（白）對莫羅澤維奇（黑）的對局，來源標示賽事地點為墨西哥城。執白的克拉姆尼克是第 14 位世界棋王，以嚴密防守與精準的局面擠壓著稱；執黑的莫羅澤維奇則以不拘一格的銳利攻勢聞名。'],
  ['13w','兵海推進','白方棄子換來中央與后翼的通路兵群，一路衝到第七橫列。'],
  ['23b','劇中快棋','第5集 Beth 與 Benny 的快棋重演到 23...Qf3。'],
  [53,'升變新皇后','26.c8=Q 升變，27.f3 擋住長斜線，黑方認輸。']]}
];
root.ChessClassics=CLASSICS;if(typeof module!=='undefined')module.exports=CLASSICS;
})(typeof self!=='undefined'?self:globalThis);
