-- 時間一律是毫秒時間戳；日期 day 是台灣時間 YYYY-MM-DD

CREATE TABLE students (
  id           TEXT PRIMARY KEY,
  name         TEXT NOT NULL,
  grade        TEXT NOT NULL DEFAULT '',
  token_hash   TEXT NOT NULL UNIQUE,      -- 只存 SHA-256，原 token 只在產生當下出現一次
  daily_limit  INTEGER,                   -- NULL = 用全站預設
  consent_at   INTEGER,
  created_at   INTEGER NOT NULL,
  last_seen_at INTEGER,
  revoked_at   INTEGER
);

-- 每日額度獨立記帳，學生刪掉題目不會把額度變回來
CREATE TABLE daily_usage (
  student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  day        TEXT NOT NULL,
  used       INTEGER NOT NULL DEFAULT 0,  -- 算進額度的題數（AI 出錯會退回）
  attempts   INTEGER NOT NULL DEFAULT 0,  -- 實際送出次數（不退回，防止無限重試）
  PRIMARY KEY (student_id, day)
);

CREATE TABLE questions (
  id                TEXT PRIMARY KEY,
  student_id        TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  created_at        INTEGER NOT NULL,
  status            TEXT NOT NULL DEFAULT 'streaming'
                    CHECK (status IN ('streaming','done','unreadable','error')),
  photo_key         TEXT NOT NULL,
  recognized        TEXT NOT NULL DEFAULT '',
  hint              TEXT NOT NULL DEFAULT '',
  solution          TEXT NOT NULL DEFAULT '',
  answer            TEXT NOT NULL DEFAULT '',
  topic             TEXT NOT NULL DEFAULT '',
  ai_beyond         INTEGER NOT NULL DEFAULT 0,
  student_state     TEXT CHECK (student_state IN ('understood','confused','doubt','ask_teacher')),
  student_note      TEXT NOT NULL DEFAULT '',
  verify_status     TEXT NOT NULL DEFAULT 'none'
                    CHECK (verify_status IN ('none','pending','running','done','failed')),
  verify_attempts   INTEGER NOT NULL DEFAULT 0,
  verify_started_at INTEGER,
  verify_ok         INTEGER,
  verify_beyond     INTEGER NOT NULL DEFAULT 0,
  verify_json       TEXT,
  error             TEXT
);
CREATE INDEX idx_questions_student ON questions(student_id, created_at DESC);
CREATE INDEX idx_questions_created ON questions(created_at);
CREATE INDEX idx_questions_open ON questions(verify_status) WHERE verify_status IN ('pending','running');

CREATE TABLE messages (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  question_id TEXT NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
  role        TEXT NOT NULL CHECK (role IN ('student','ai')),
  kind        TEXT NOT NULL DEFAULT 'followup' CHECK (kind IN ('followup','stuck')), -- stuck = 針對詳解卡點的講解
  text        TEXT NOT NULL,
  mark        TEXT,                        -- 學生在詳解照片上圈的範圍 JSON {x,y,w,h}，0–1 比例
  created_at  INTEGER NOT NULL
);
CREATE INDEX idx_messages_question ON messages(question_id, id);

-- 為什麼請學生翻拍詳解。等級由 src/trigger.js 依 reason 決定
CREATE TABLE ask_signals (
  question_id TEXT NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
  reason      TEXT NOT NULL,
  detail      TEXT NOT NULL DEFAULT '',
  created_at  INTEGER NOT NULL,
  PRIMARY KEY (question_id, reason)
);

-- 學生翻拍的詳解。照片隨題目一起刪除
CREATE TABLE answer_keys (
  id          TEXT PRIMARY KEY,
  question_id TEXT NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
  photo_key   TEXT NOT NULL,
  created_at  INTEGER NOT NULL,
  status      TEXT NOT NULL DEFAULT 'checking' CHECK (status IN ('checking','done')),
  verdict     TEXT CHECK (verdict IN ('match','mismatch')),
  key_answer  TEXT NOT NULL DEFAULT '',
  steps       TEXT NOT NULL DEFAULT '[]',  -- 詳解抄錄的步驟 JSON，讓學生點選看不懂的那一步
  explanation TEXT NOT NULL DEFAULT '',    -- 不一致時的更正講解
  teacher_note TEXT NOT NULL DEFAULT '',   -- 差異與「詳解可能有誤」等，只給老師看
  closed_at   INTEGER                      -- 學生選「都懂了」的時間
);
CREATE INDEX idx_answer_keys_question ON answer_keys(question_id, created_at);

-- 老師待補充清單 = 有未處理 flag 的題目
CREATE TABLE flags (
  question_id TEXT NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
  reason      TEXT NOT NULL
              CHECK (reason IN ('beyond','mismatch','confused','doubt','ask_teacher','verify_failed','key_mismatch')),
  created_at  INTEGER NOT NULL,
  resolved_at INTEGER,
  PRIMARY KEY (question_id, reason)
);
CREATE INDEX idx_flags_open ON flags(created_at) WHERE resolved_at IS NULL;

CREATE TABLE supplements (
  id             TEXT PRIMARY KEY,
  question_id    TEXT NOT NULL UNIQUE REFERENCES questions(id) ON DELETE CASCADE,
  body           TEXT NOT NULL DEFAULT '',
  video_url      TEXT NOT NULL DEFAULT '',
  visibility     TEXT NOT NULL DEFAULT 'private' CHECK (visibility IN ('private','shared')),
  shared_problem TEXT NOT NULL DEFAULT '', -- 去識別後的題目文字，由老師確認；分享只給這段，不給原圖
  created_at     INTEGER NOT NULL,
  updated_at     INTEGER NOT NULL,
  read_at        INTEGER                   -- 提問學生讀過的時間；NULL = 未讀徽章
);
CREATE INDEX idx_supplements_shared ON supplements(updated_at DESC) WHERE visibility = 'shared';

CREATE TABLE supplement_images (
  id            TEXT PRIMARY KEY,
  supplement_id TEXT NOT NULL REFERENCES supplements(id) ON DELETE CASCADE,
  r2_key        TEXT NOT NULL,
  position      INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_supplement_images ON supplement_images(supplement_id, position);

CREATE TABLE push_subscriptions (
  endpoint   TEXT PRIMARY KEY,
  student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  p256dh     TEXT NOT NULL,
  auth       TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_push_student ON push_subscriptions(student_id);

-- 用量帳本。題目或學生刪除後留下去識別的 token 數，月成本才不會變少
CREATE TABLE ai_calls (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at    INTEGER NOT NULL,
  day           TEXT NOT NULL,
  student_id    TEXT REFERENCES students(id) ON DELETE SET NULL,
  question_id   TEXT REFERENCES questions(id) ON DELETE SET NULL,
  kind          TEXT NOT NULL CHECK (kind IN ('main','followup','verify','key_check','key_fix','stuck')),
  model         TEXT NOT NULL,
  input_tokens  INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0, -- 不含思考
  think_tokens  INTEGER NOT NULL DEFAULT 0, -- 思考 token，依輸出價計費
  cost_usd      REAL NOT NULL DEFAULT 0,    -- 用呼叫當下的牌價算好存起來
  first_ms      INTEGER,
  total_ms      INTEGER,
  ok            INTEGER NOT NULL
);
CREATE INDEX idx_ai_calls_day ON ai_calls(day);

CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);

CREATE TABLE admin_sessions (
  id_hash    TEXT PRIMARY KEY,             -- SHA-256(session token + 密碼)，改密碼就全部失效
  expires_at INTEGER NOT NULL
);

CREATE TABLE login_attempts (
  ip_hash TEXT NOT NULL,
  at      INTEGER NOT NULL
);
CREATE INDEX idx_login_attempts ON login_attempts(ip_hash, at);
