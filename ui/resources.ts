import { store } from "./storage";
import { sleep } from "./catalogue.mjs";

// One shared host budget for public tables, missing charts, and all image consumers.
export class Throttle {
  private queue: (() => void)[] = [];
  private active = 0;
  private next = 0;
  requests = 0;
  constructor(private online: () => boolean) {}
  async run<T>(send: () => Promise<T>) {
    if (this.active === 3)
      await new Promise<void>((resolve) => this.queue.push(resolve));
    else this.active++;
    try {
      const start = Math.max(Date.now(), this.next);
      this.next = start + 340;
      if (start > Date.now()) await sleep(start - Date.now());
      if (!this.online()) throw Error("离线模式");
      this.requests++;
      return await send();
    } finally {
      const next = this.queue.shift();
      if (next) next();
      else this.active--;
    }
  }
}
export type Task = {
  kind: string;
  keys: string[];
  cursor: number;
  failed: string[];
  status: string;
  error: string;
};
export class Batch {
  task?: Task;
  private running = false;
  constructor(
    private db: IDBDatabase,
    private fetchOne: (kind: string, key: string) => Promise<void>,
    private change: () => void,
    private online: () => boolean,
  ) {}
  async restore() {
    this.task = await store(this.db, "jobs", (s) => s.get("active"));
    if (this.task?.status === "running") this.task.status = "paused";
  }
  private async save() {
    const value = structuredClone(this.task);
    await store(this.db, "jobs", (s) => s.put(value, "active"), true);
    this.change();
  }
  async start(kind: string, keys: string[]) {
    if (
      this.running ||
      (this.task && ["paused", "running"].includes(this.task.status))
    )
      throw Error("请先完成或取消当前任务");
    if (!keys.length) throw Error("已缓存所有符合条件的资源");
    this.task = {
      kind,
      keys,
      cursor: 0,
      failed: [],
      status: "paused",
      error: "",
    };
    return this.control("resume");
  }
  async control(op: string) {
    const t = this.task;
    if (!t) return;
    if (op === "cancel" || op === "pause") {
      t.status = op === "cancel" ? "cancelled" : "paused";
      await this.save();
      return;
    }
    if (this.running) throw Error("请等待当前请求结束");
    if (!this.online()) throw Error("请先关闭离线模式");
    if (op === "retry" && t.failed.length) {
      t.keys = [...t.failed];
      t.failed = [];
      t.cursor = 0;
    }
    if (t.cursor >= t.keys.length) return;
    this.running = true;
    t.status = "running";
    t.error = "";
    try {
      await this.save();
      let consecutive = 0;
      while (
        t.cursor < t.keys.length &&
        t.status === "running" &&
        this.online()
      ) {
        const key = t.keys[t.cursor];
        try {
          await this.fetchOne(t.kind, key);
          consecutive = 0;
        } catch (e) {
          if (!this.online()) {
            t.status = "paused";
            break;
          }
          t.failed.push(key);
          t.error = String(e).slice(0, 180);
          if (++consecutive >= 4 || t.error.includes("429"))
            t.status = "paused";
        }
        t.cursor++;
        // The cursor is advanced only after the resource transaction commits.
        await this.save();
      }
      if (t.status !== "cancelled")
        t.status = t.cursor === t.keys.length ? "done" : "paused";
      await this.save();
    } finally {
      this.running = false;
      this.change();
    }
  }
}
