import { ui } from "./ui-language.js";
import { storage as localStorage } from "./storage.js";
const load = (src) =>
  new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = src;
    s.onload = resolve;
    s.onerror = reject;
    document.head.append(s);
  });
const filename = "eArchive.json";
async function request(url, token, options = {}) {
  const r = await fetch(url, {
    ...options,
    headers: { Authorization: "Bearer " + token, ...options.headers },
  });
  if (!r.ok) throw Error(String(r.status));
  return r;
}
async function drive(id) {
  if (!window.google?.accounts)
    await load("https://accounts.google.com/gsi/client");
  const token = await new Promise((resolve, reject) => {
    window.google.accounts.oauth2
      .initTokenClient({
        client_id: id,
        scope: "https://www.googleapis.com/auth/drive.appdata",
        callback: (r) => (r.access_token ? resolve(r.access_token) : reject()),
        error_callback: reject,
      })
      .requestAccessToken();
  });
  const files = "https://www.googleapis.com/drive/v3/files";
  const list = await (
    await request(
      files +
        "?spaces=appDataFolder&q=" +
        encodeURIComponent("name='eArchive.json' and trashed=false"),
      token,
    )
  ).json();
  let file = list.files[0]?.id;
  return async (data) => {
    if (!data) {
      if (!file) throw Error("404");
      return (await request(files + "/" + file + "?alt=media", token)).json();
    }
    if (!file)
      file = (
        await (
          await request(files, token, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              name: filename,
              parents: ["appDataFolder"],
            }),
          })
        ).json()
      ).id;
    await request(
      "https://www.googleapis.com/upload/drive/v3/files/" +
        file +
        "?uploadType=media",
      token,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      },
    );
  };
}
async function onedrive(id) {
  const { PublicClientApplication } = await import("@azure/msal-browser");
  const app = new PublicClientApplication({
    auth: {
      clientId: id,
      redirectUri: new URL("./redirect.html", location.href).href,
    },
    cache: { cacheLocation: "memoryStorage" },
  });
  await app.initialize();
  const { accessToken } = await app.loginPopup({
    scopes: ["Files.ReadWrite.AppFolder"],
    prompt: "select_account",
  });
  const url =
    "https://graph.microsoft.com/v1.0/me/drive/special/approot:/" +
    filename +
    ":/content";
  return async (data) => {
    if (data)
      await request(url, accessToken, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
    else {
      const item = await (await request(url.slice(0, -9), accessToken)).json();
      const r = await fetch(item["@microsoft.graph.downloadUrl"]);
      if (!r.ok) throw Error();
      return r.json();
    }
  };
}
async function icloud(id, token) {
  if (!window.CloudKit)
    await load("https://cdn.apple-cloudkit.com/ck/2/cloudkit.js");
  const ck = window.CloudKit;
  ck.configure({
    containers: [
      {
        containerIdentifier: id,
        apiTokenAuth: {
          apiToken: token,
          persist: false,
          signInButton: { id: "appleIn" },
          signOutButton: { id: "appleOut" },
        },
        environment: "production",
      },
    ],
  });
  const c = ck.getDefaultContainer();
  if (!(await c.setUpAuth())) await c.whenUserSignsIn();
  const db = c.privateCloudDatabase;
  return async (data) => {
    const r = await db.fetchRecords(["earchive"]);
    const record = r.records?.[0];
    if (!data) {
      if (!record) throw Error("404");
      return JSON.parse(record.fields.payload.value);
    }
    if (!record && r.hasErrors && r.errors[0]?.ckErrorCode !== "NOT_FOUND")
      throw Error();
    const result = await db.saveRecords([
      {
        recordName: "earchive",
        recordType: "ArchiveBackup",
        ...(record ? { recordChangeTag: record.recordChangeTag } : {}),
        fields: { payload: { value: JSON.stringify(data) } },
      },
    ]);
    if (result.hasErrors) throw Error();
  };
}
export function setupCloud(box, backup, restore) {
  box.innerHTML = `<h3>النسخ الاحتياطي والسحابة</h3><p>انقل المحفوظات والتضبيطات عبر ملف JSON. يمكنك حفظه في iCloud Drive أو Google Drive أو OneDrive من تطبيق الملفات. تُعطّل المصادر المستوردة حتى تراجعها.</p>
 <div class="actions"><button id="download">تنزيل نسخة</button><button id="upload">استعادة ملف</button><input type="file" hidden accept=".json" id="file"></div>
 <details><summary>الربط المباشر بحساب سحابي</summary>
 <p>يتطلب إعداد تطبيق لدى المزوّد. أدخل المعرفات العامة فقط. تُحفظ على هذا الجهاز وتبقى خارج النسخة الاحتياطية.</p>
 <label>الخدمة<select id="service"><option value="google">Google Drive</option><option value="ms">Microsoft OneDrive</option><option value="apple">Apple iCloud • CloudKit</option></select></label>
 <label><span id="hint"></span><input id="client" dir="ltr" autocomplete="off"></label>
 <label hidden id="tokenBox">رمز CloudKit العام المقيّد بالنطاق<input id="token" dir="ltr" autocomplete="off"></label>
 <div class="actions"><button id="connect">ربط الحساب</button><button id="disconnect">مسح الربط المحلي</button></div>
 <div id="appleIn"></div><div id="appleOut"></div>
 <div class="actions" hidden id="sync"><button id="write">حفظ في السحابة</button><button id="read">استعادة من السحابة</button></div>
 </details><p role="status"></p>`;
  const $ = (s) => box.querySelector(s),
    service = $("#service"),
    id = $("#client"),
    token = $("#token"),
    status = $("[role=status]");
  let session;
  const run = (fn) => async () => {
    status.textContent = "جارٍ التنفيذ…";
    try {
      await fn();
      status.textContent = "اكتملت العملية.";
    } catch (e) {
      status.textContent =
        e?.message === "404"
          ? "لا توجد نسخة محفوظة بعد."
          : "تعذّرت العملية. تحقق من الملف أو إعدادات الحساب والاتصال والسماح بالنوافذ المنبثقة.";
    }
  };
  $("#download").onclick = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify(backup())], { type: "application/json" }),
    );
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 3000);
  };
  $("#upload").onclick = () => $("#file").click();
  $("#file").onchange = run(async () => {
    const file = $("#file").files[0];
    $("#file").value = "";
    if (file.size > 2000000) throw Error();
    restore(JSON.parse(await file.text()));
  });
  service.onchange = () => {
    session = null;
    $("#sync").hidden = true;
    status.textContent = "";
    id.value = localStorage.getItem("client-" + service.value) || "";
    token.value = localStorage.getItem("cloudkit") || "";
    $("#tokenBox").hidden = service.value !== "apple";
    $("#hint").textContent =
      service.value === "apple"
        ? "معرّف حاوية iCloud"
        : "معرّف التطبيق العام (Client ID)";
    $("#appleIn").hidden = $("#appleOut").hidden = service.value !== "apple";
  };
  service.onchange();
  $("#connect").onclick = run(async () => {
    if (!id.value.trim() || (service.value === "apple" && !token.value.trim()))
      throw Error();
    const provider = service.value;
    localStorage.setItem("client-" + provider, id.value.trim());
    if (provider === "apple")
      localStorage.setItem("cloudkit", token.value.trim());
    const fn = await { google: drive, ms: onedrive, apple: icloud }[provider](
      id.value.trim(),
      token.value.trim(),
    );
    if (provider === service.value) {
      session = fn;
      $("#sync").hidden = false;
    }
  });
  $("#disconnect").onclick = () => {
    localStorage.removeItem("client-" + service.value);
    if (service.value === "apple") localStorage.removeItem("cloudkit");
    location.reload();
  };
  $("#write").onclick = run(async () => {
    if (confirm(ui("استبدال النسخة السحابية بمحتوى هذا الجهاز؟")))
      await session(backup());
  });
  $("#read").onclick = run(async () => restore(await session()));
}
