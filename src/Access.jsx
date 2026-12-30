import { Minimize } from "./Tray.jsx";
import React, { useEffect, useState, useSyncExternalStore } from "react";
import {
  Settings2,
  LockKeyhole,
  FolderOpen,
  X,
  ShieldCheck,
} from "lucide-react";
import "./access.css";
import { AlarmButton } from "./Alarms.jsx";
import { TemplateEditor } from "./Reports.jsx";
import { templatesFor } from "./reports.mjs";
import Office, { WorkspaceHints } from "./Office.jsx";
function explain(t, code) {
  return (
    {
      templates: t(
        "请填写提示词和不重复的模板标题。",
        "Enter prompts and unique template titles.",
      ),
      pending: t(
        "有未保存的草稿，解锁后可恢复。请勿刷新或退出。",
        "Unsaved draft. Unlock to recover before closing or refreshing.",
      ),
      password: t("密码错误或数据文件损坏", "Wrong password or damaged data"),
      wait: t(
        "尝试次数过多，请稍后重试",
        "Too many attempts. Try again later.",
      ),
      exists: t(
        "目标已有同名文件，未覆盖。请选择其他目录。",
        "File already exists. Choose another directory.",
      ),
      large: t(
        "数据超过 16 MiB，请缩小内容后重试",
        "Data exceeds 16 MiB. Reduce the content.",
      ),
      unauthorized: t(
        "DSH 身份验证失败（401），请重新连接。",
        "DSH authentication failed (401). Reconnect.",
      ),
      deskHost: t(
        "403-H：未收到插件的授权响应。请检查 DSH 主窗口、连接方式和版本。",
        "403-H: No plugin authorization response. Check DSH version and connection.",
      ),
      deskLegacy: t(
        "403-V：收到旧版拒绝响应。请完全退出 DSH，确认已启用新版插件后重启。",
        "403-V: Restart DSH with the updated plugin enabled.",
      ),
      deskRequest: t(
        "403-R：请求格式不匹配。请检查插件版本并完全重启 DSH。",
        "403-R: Check plugin version and restart DSH.",
      ),
      deskIdentity: t(
        "403-I：DSH 未提供用户身份。请检查两台电脑的 DSH 版本是否一致。",
        "403-I: Missing DSH identity. Compare DSH versions.",
      ),
      deskOwner: t(
        "403-P：当前连接不是主用户。请在运行 DSH 的电脑上使用主用户窗口。",
        "403-P: Open the local DSH owner window.",
      ),
      deskLocal: t(
        "403-L：未识别为本机回环连接。请在运行服务的电脑上使用本地 DSH。",
        "403-L: A local loopback connection is required.",
      ),
      deskOrigin: t(
        "403-S：请求来源与 DSH 不一致。请从本机 DSH 主窗口打开。",
        "403-S: Same-origin request required. Open the local DSH window.",
      ),
      forbidden: t(
        "存储请求被拒绝（403），请在本机 DSH 主窗口打开。",
        "Storage access denied (403). Open in the local DSH window.",
      ),
      missing: t(
        "存储服务未加载（404），升级后请完全退出并重新打开 DSH。",
        "Storage route missing (404). Check the plugin is enabled.",
      ),
      unavailable: t(
        "DSH 服务尚未就绪（503），请稍后重试。",
        "DSH not ready (503). Retry shortly.",
      ),
      offline: t(
        "无法连接本机存储服务，请检查 DSH 连接后重试。",
        "Unable to reach storage. Check the DSH connection and retry.",
      ),
      conflict: t(
        "数据版本冲突，请先复制更改",
        "Version conflict. Copy changes first.",
      ),
      locked: t("请重新解锁", "Unlock again"),
      mismatch: t("两次新密码不一致", "Passwords do not match"),
      directory: t(
        "请选择已有目录或填写绝对路径",
        "Select an existing folder or enter an absolute path",
      ),
    }[code] ||
    t("读写失败，请检查目录及权限", "Check storage location and permissions")
  );
}
export function Gate({ store, t, children }) {
  useSyncExternalStore(store.subscribe, store.snapshot);
  const [pwd, set] = useState("");
  useEffect(() => {
    store.open();
    const check = () => store.check().catch(() => {});
    window.addEventListener("focus", check);
    const timer = setInterval(check, 4000);
    const flush = () => {
      if (store.status === "saving") store.flush().catch(() => {});
    };
    window.addEventListener("pagehide", flush);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", check);
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, [store]);
  const { status, message } = store;
  if (["ready", "failed", "saving"].includes(status)) return children;
  if (status === "recover")
    return (
      <section className="wd wdPanel wdGate">
        <div className="wdExit">
          <Minimize />
        </div>
        <div className="wdAccess">
          <strong>
            {t("发现未保存的工作空间草稿", "Unsaved workspace draft")}
          </strong>
          <p>
            {t(
              "恢复会用此窗口的草稿替换磁盘上的数据，放弃后将读取磁盘版本。",
              "Restoring replaces the saved workspace. Discard to keep the disk version.",
            )}
          </p>
          <button className="primary" onClick={() => store.recover(true)}>
            {t("恢复草稿", "Restore draft")}
          </button>
          <button onClick={() => store.recover(false)}>
            {t("放弃草稿", "Discard draft")}
          </button>
          <button onClick={() => store.lock()}>{t("锁定", "Lock")}</button>
        </div>
      </section>
    );
  const locked = status === "locked";
  return (
    <section className="wd wdPanel wdGate">
      <WorkspaceHints />
      <Office />
      <div className="wdExit">
        <Minimize />
      </div>
      <form
        className="wdAccess"
        onSubmit={(e) => {
          e.preventDefault();
          set("");
          store.open(pwd || undefined);
        }}
      >
        <LockKeyhole />
        <strong>
          {locked
            ? t("工作空间已锁定", "Workspace locked")
            : t("工作空间", "Workspace")}
        </strong>
        {locked && (
          <input
            type="password"
            autoFocus
            autoComplete="current-password"
            placeholder={t("输入密码", "Password")}
            required
            maxLength={128}
            value={pwd}
            onChange={(e) => set(e.target.value)}
          />
        )}
        {message && message !== "locked" && (
          <span role="alert">{explain(t, message)}</span>
        )}
        <button className="primary" disabled={status === "loading"}>
          {locked
            ? t("解锁", "Unlock")
            : status === "loading"
              ? t("正在连接…", "Connecting…")
              : t("重试", "Retry")}
        </button>
      </form>
    </section>
  );
}
export function Controls({ store, t, pick, Modal }) {
  const [open, show] = useState(false),
    [busy, wait] = useState(false),
    [error, warn] = useState(""),
    [dir, path] = useState(""),
    [saved, mark] = useState(false);
  const [items, change] = useState([]);
  const settings = t("配置", "Settings");
  const close = () => {
    if (!busy) show(false);
  };
  async function apply(e) {
    e.preventDefault();
    const { password, next, repeat } = Object.fromEntries(
      new FormData(e.currentTarget),
    );
    const templates = items.map(({ title, prompt }) => ({
      title: title.trim(),
      prompt: prompt.trim(),
    }));
    if (
      templates.some((x) => !x.title || !x.prompt) ||
      new Set(templates.map((x) => x.title)).size !== templates.length
    )
      return warn("templates");
    if (next !== repeat) return warn("mismatch");
    wait(true);
    warn("");
    try {
      await store.configure({ password, next, dir: dir.trim() });
      store.set("reportTemplates", templates);
      await store.flush();
      show(false);
      mark(true);
    } catch (e) {
      warn(e.message);
    } finally {
      wait(false);
    }
  }
  return (
    <>
      {store.status === "saving" ? (
        <small className="muted">{t("保存中", "Saving")}</small>
      ) : (
        saved && (
          <small className="muted">{t("配置已保存", "Settings saved")}</small>
        )
      )}
      <button
        title={settings}
        onClick={() => {
          warn("");
          mark(false);
          change(templatesFor(store, t));
          path(store.dir);
          show(true);
        }}
      >
        <Settings2 />
        {settings}
      </button>
      <AlarmButton {...{ store, t, Modal }} />
      <button onClick={() => store.lock().catch(() => {})}>
        <LockKeyhole />
        {t("锁定", "Lock")}
      </button>
      {open && (
        <Modal small close={close} title={settings}>
          <form className="wdConfig wdSettings" onSubmit={apply}>
            <div className="row">
              <Settings2 />
              <strong className="grow">
                {t("工作空间配置", "Workspace settings")}
              </strong>
              <Minimize />
              <button
                type="button"
                disabled={busy}
                title={t("关闭", "Close")}
                onClick={close}
              >
                <X />
              </button>
            </div>
            <div className="wdSettingsBody">
              <section className="wdGeneral">
                <label>
                  {t("数据保存基础目录", "Data directory")}
                  <div className="row">
                    <input
                      className="grow"
                      required
                      value={dir}
                      onChange={(e) => path(e.target.value)}
                    />
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        try {
                          const d = await pick();
                          if (d) path(d);
                        } catch {
                          warn("directory");
                        }
                      }}
                    >
                      <FolderOpen />
                      {t("选择目录", "Browse")}
                    </button>
                  </div>
                </label>
                <p className="muted">
                  {t(
                    "日历按月保存在 daydesk-data/calendar，工具数据保存在 daydesk-data/tools.json。文件均为明文，密码仅锁定界面。切换目录会复制数据，保留旧文件，不覆盖已有目录。",
                    "Monthly calendars and tools are plaintext JSON in daydesk-data. The password protects the UI only. Changing folders copies data without overwriting existing folders.",
                  )}
                </p>
                <strong className="row">
                  <ShieldCheck />
                  {t("密码与安全", "Security")}
                </strong>
                <label>
                  {t(
                    "当前密码（保存设置时必填）",
                    "Current password (required)",
                  )}
                  <input
                    name="password"
                    type="password"
                    autoComplete="current-password"
                    required
                    maxLength={128}
                  />
                </label>
                <div className="row">
                  {["next", "repeat"].map((name, i) => (
                    <label className="grow" key={name}>
                      {i
                        ? t("确认新密码", "Confirm password")
                        : t("新密码（选填）", "New password (optional)")}
                      <input
                        type="password"
                        name={name}
                        autoComplete="new-password"
                        minLength={4}
                        maxLength={128}
                      />
                    </label>
                  ))}
                </div>
                <small className="muted">
                  {t(
                    "新密码至少 4 位，建议使用长密码。请妥善保管密码。",
                    "Use at least 4 characters, preferably a long passphrase.",
                  )}
                </small>
              </section>
              <TemplateEditor {...{ items, change, t, busy }} />
            </div>
            <footer className="row">
              {error && <span role="alert">{explain(t, error)}</span>}
              <button className="primary" disabled={busy}>
                {busy
                  ? t("保存中…", "Saving…")
                  : t("保存配置", "Save settings")}
              </button>
            </footer>
          </form>
        </Modal>
      )}
    </>
  );
}
export function Failure({ store, t }) {
  return store.status === "failed" ? (
    <div role="alert" className="row wdFail">
      {t("尚未保存，请勿刷新。", "Unsaved. Do not refresh.")}{" "}
      {explain(t, store.message)}
      <button onClick={() => store.flush().catch(() => {})}>
        {t("重试", "Retry")}
      </button>
    </div>
  ) : null;
}
