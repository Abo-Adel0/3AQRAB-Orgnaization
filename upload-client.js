import "./excel-client.js";
import { Upload } from "tus-js-client";
window.uploadAsset = async function (name, file, headers = {}, onProgress) {
  const url = new URL("/api/" + name, location.origin);
  const op = url.pathname.split("/").pop();
  const kind = {
    upload: "lesson",
    "upload-cover": "cover",
    "upload-prize": "prize",
    avatar: "avatar",
    proof: "proof",
  }[op];
  if (!kind) throw Error("Invalid upload type");
  const order = Number(url.searchParams.get("id"));
  const type = file.type || (/\.mp4$/i.test(file.name) ? "video/mp4" : "");
  const grant = await api("sign-upload", { type, bytes: file.size, kind, order, title: file.name });
  const message = t(
    "تعذّر الرفع. راجع حجم الملف وإعدادات التخزين.",
    "Upload failed. Check storage settings and file size.",
  );
  if (grant.provider === "cloudinary") {
    const form = new FormData();
    for (const [key, value] of Object.entries(grant.fields)) form.append(key, value);
    form.append("file", file);
    const res = await fetch(grant.url, { method: "POST", body: form, credentials: "omit" });
    if (!res.ok) throw Error(message);
  } else if (grant.provider === "bunny") {
    await new Promise((resolve, reject) => {
      const up = new Upload(file, {
        endpoint: grant.endpoint,
        headers: grant.headers,
        retryDelays: [0, 1500, 4000, 10000, 20000],
        chunkSize: 6 * 1024 ** 2,
        storeFingerprintForResuming: false,
        metadata: { filetype: type, title: file.name },
        onError: () => reject(Error(message)),
        onSuccess: resolve,
        onProgress: (n, total) => onProgress?.(Math.floor((100 * n) / total)),
      });
      up.start();
    });
    for (let attempt = 0; attempt < 20; attempt++) {
      const result = await api("upload", { kind, file: grant.file });
      if (!result.pending) return result;
      await new Promise(resolve => setTimeout(resolve, 3000));
    }
    throw Error(t("تم إرسال الفيديو لكن لم يتم تأكيده بعد. راجع مكتبة Bunny Stream قبل إعادة الرفع.", "Video sent but not yet confirmed. Check the Bunny Stream library before uploading again."));
  } else if (kind === "lesson") {
    if (grant.provider !== "r2" || grant.urls?.length !== Math.ceil(file.size / grant.partSize))
      throw Error(message);
    for (const [index, target] of grant.urls.entries()) {
      const start = index * grant.partSize;
      const chunk = file.slice(start, start + grant.partSize);
      for (let attempt = 0; ; attempt++) {
        const status = await new Promise((resolve) => {
          const xhr = new XMLHttpRequest();
          xhr.open("PUT", target);
          xhr.timeout = 15 * 60 * 1000;
          xhr.upload.onprogress = (event) =>
            onProgress?.(Math.min(99, Math.floor(100 * (start + event.loaded) / file.size)));
          xhr.onload = () => resolve(xhr.status);
          xhr.onerror = xhr.ontimeout = xhr.onabort = () => resolve(0);
          xhr.send(chunk);
        });
        if (status >= 200 && status < 300) {
          onProgress?.(Math.min(99, Math.floor(100 * (start + chunk.size) / file.size)));
          break;
        }
        if (attempt >= 3 || (status >= 400 && status < 500 && ![408, 429].includes(status)))
          throw Error(message);
        await new Promise((resolve) => setTimeout(resolve, 1000 * 2 ** attempt));
      }
    }
    const saved = await api(name, { kind, file: grant.file, uploadId: grant.uploadId }, headers);
    onProgress?.(100);
    return saved;
  } else {
    const result = await fetch(grant.url, {
      method: "PUT",
      headers: { "Content-Type": type, "x-upsert": "false", "cache-control": "max-age=0" },
      body: file,
      credentials: "omit",
    });
    if (!result.ok) throw Error(message);
  }
  return api(kind === "prize" ? "upload-cover" : name, { kind, file: grant.file }, headers);
};
