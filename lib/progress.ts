const KEY = "db18.progress.v1";

/** 学完的课记在这里：一串课程 id。只存在浏览器本地，没有后端。 */
export function readCompleted(): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = window.localStorage.getItem(KEY);
    if (raw === null) return new Set();
    const list: unknown = JSON.parse(raw);
    if (!Array.isArray(list)) return new Set();
    return new Set(list.filter((v): v is string => typeof v === "string"));
  } catch {
    return new Set();
  }
}

export function writeCompleted(done: ReadonlySet<string>): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(KEY, JSON.stringify([...done]));
  } catch {
    // 存不进去就当这一节没记住，不影响播放
  }
}