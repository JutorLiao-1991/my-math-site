-- 老師後台：科目、逐生講法、自習計時。全部逐位學生，沒有班級或進度的概念

-- 試營運只開放這五科（和 public/subjects.js 相同）；NULL = 還沒分類，等老師指定
ALTER TABLE questions ADD COLUMN subject TEXT
  CHECK (subject IN ('math','physics','chemistry','biology','earth_science'));

-- 老師直接給某一位學生的講法，不必綁在某一題上。針對某一題的說明仍用 supplements
CREATE TABLE lessons (
  id         TEXT PRIMARY KEY,
  student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  subject    TEXT NOT NULL CHECK (subject IN ('math','physics','chemistry','biology','earth_science')),
  title      TEXT NOT NULL,
  body       TEXT NOT NULL DEFAULT '',
  video_url  TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  read_at    INTEGER                      -- 學生打開的時間；NULL = 未讀。更新並通知時會重設
);
CREATE INDEX idx_lessons_student ON lessons(student_id, updated_at DESC);

CREATE TABLE lesson_images (
  id        TEXT PRIMARY KEY,
  lesson_id TEXT NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
  r2_key    TEXT NOT NULL,
  position  INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_lesson_images ON lesson_images(lesson_id, position);

-- 自習計時。【學生端待接】目前只有後台會讀，還沒有任何程式會寫入。學生端接上時的約定：
--   開始：新增一列；同一位學生只能有一段進行中，要先把舊的那段收尾（ended_at = last_beat_at）
--   進行中：約每分鐘更新 last_beat_at 與 active_seconds；超過 5 分鐘沒更新，後台顯示「中斷」
--   結束：填 ended_at。時間一律以伺服器收到的時間為準，不採信手機的時鐘
--   跨過午夜的一段，整段算在開始那天
CREATE TABLE study_sessions (
  id             TEXT PRIMARY KEY,
  student_id     TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  subject        TEXT CHECK (subject IN ('math','physics','chemistry','biology','earth_science')), -- NULL = 沒選科目
  day            TEXT NOT NULL,              -- 開始那天的台灣日期
  started_at     INTEGER NOT NULL,
  last_beat_at   INTEGER NOT NULL,
  ended_at       INTEGER,                    -- NULL = 還沒結束
  active_seconds INTEGER NOT NULL DEFAULT 0 CHECK (active_seconds >= 0), -- 實際計時秒數，不含暫停
  CHECK (ended_at IS NULL OR ended_at >= started_at)
);
CREATE INDEX idx_study_student ON study_sessions(student_id, started_at DESC);
CREATE UNIQUE INDEX idx_study_open ON study_sessions(student_id) WHERE ended_at IS NULL;
