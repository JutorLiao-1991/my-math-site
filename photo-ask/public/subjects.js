// 試營運開放的科目，伺服器與前端共用這一份。要增減科目時，資料庫的 CHECK 也要用新的 migration 一起改
export const SUBJECTS = { math: "數學", physics: "物理", chemistry: "化學", biology: "生物", earth_science: "地球科學" };
export const isSubject = (v) => typeof v === "string" && Object.hasOwn(SUBJECTS, v);
