/**
 * Малыш — трекер новорождённого: отправитель web push.
 *
 * Зачем это нужно: браузер не умеет показывать уведомление, когда приложение
 * закрыто. Service worker просыпается только на событие `push`, а его кто-то
 * должен прислать. Этот Worker раз в 15 минут смотрит, кому пора выпить воды,
 * и шлёт push. Данные не хранятся целиком: только подписка и метки времени.
 *
 * Бесплатного тарифа Cloudflare Workers хватает с большим запасом
 * (100 000 запросов в день, 5 cron-триггеров, 1 000 записей в KV в день).
 */

import { encryptPushMessage, vapidHeader, b64uToBytes } from "./webpush.js";

const REMIND_DEFAULT_MIN = 120;

/* ---------------- утилиты ---------------- */

function corsHeaders(env) {
  return {
    "Access-Control-Allow-Origin": env.ALLOWED_ORIGIN || "https://headmad.github.io",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
  };
}

function reply(env, data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...corsHeaders(env) },
  });
}

async function sha256Hex(text) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function ts(iso) {
  const n = iso ? Date.parse(iso) : NaN;
  return Number.isFinite(n) ? n : 0;
}

/** Date#getTimezoneOffset() отдаёт минуты, которые надо прибавить к локальному времени, чтобы получить UTC. */
function localHour(nowMs, tzMinutes) {
  return new Date(nowMs - (tzMinutes || 0) * 60000).getUTCHours();
}

async function allSubs(env) {
  const out = [];
  let cursor;
  do {
    const page = await env.SUBS.list({ prefix: "sub:", cursor });
    for (const key of page.keys) {
      const raw = await env.SUBS.get(key.name);
      if (!raw) continue;
      try { out.push(JSON.parse(raw)); } catch { /* битая запись — пропускаем */ }
    }
    cursor = page.list_complete ? null : page.cursor;
  } while (cursor);
  return out;
}

async function deleteSub(env, endpoint) {
  await env.SUBS.delete("sub:" + (await sha256Hex(endpoint)));
}

/* ---------------- отправка ---------------- */

async function sendPush(env, sub, payload) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const body = await encryptPushMessage({
    body: new TextEncoder().encode(JSON.stringify(payload)),
    salt,
    asPrivate: b64uToBytes(env.VAPID_PRIVATE),
    asPublic: b64uToBytes(env.VAPID_PUBLIC),
    uaPublic: b64uToBytes(sub.p256dh),
    authSecret: b64uToBytes(sub.auth),
  });

  const authorization = await vapidHeader(
    env.VAPID_PRIVATE, env.VAPID_PUBLIC, sub.endpoint, env.VAPID_SUBJECT || "mailto:noreply@example.com"
  );

  return fetch(sub.endpoint, {
    method: "POST",
    headers: {
      TTL: "900",
      Urgency: "normal",
      "Content-Encoding": "aes128gcm",
      "Content-Type": "application/octet-stream",
      Authorization: authorization,
    },
    body,
  });
}

/* ---------------- валидация ---------------- */

function normaliseState(state) {
  const s = state && typeof state === "object" ? state : {};
  return {
    waterRemind: !!s.waterRemind,
    waterLastAt: typeof s.waterLastAt === "string" ? s.waterLastAt : null,
    waterRemindAt: typeof s.waterRemindAt === "string" ? s.waterRemindAt : null,
    goal: Number.isFinite(+s.goal) ? Math.max(1, Math.min(20, +s.goal)) : 8,
    count: Number.isFinite(+s.count) ? Math.max(0, Math.min(50, +s.count)) : 0,
    tz: Number.isFinite(+s.tz) ? Math.max(-840, Math.min(840, +s.tz)) : 0,
  };
}

function parseSubscription(raw) {
  const sub = raw && typeof raw === "object" ? raw : {};
  const endpoint = String(sub.endpoint || "");
  const p256dh = String(sub.keys?.p256dh || "");
  const auth = String(sub.keys?.auth || "");
  if (!/^https:\/\//.test(endpoint)) return { error: "endpoint must be an https URL" };
  if (b64uToBytes(p256dh).length !== 65) return { error: "p256dh must be a 65-byte P-256 point" };
  if (b64uToBytes(auth).length !== 16) return { error: "auth secret must be 16 bytes" };
  return { endpoint, p256dh, auth };
}

/* ---------------- обработчики ---------------- */

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders(env) });
    }

    try {
      if (url.pathname === "/api/key" && request.method === "GET") {
        return reply(env, { vapidPublicKey: env.VAPID_PUBLIC });
      }

      if (url.pathname === "/api/subscribe" && request.method === "POST") {
        const data = await request.json();
        const sub = parseSubscription(data.subscription);
        if (sub.error) return reply(env, { error: sub.error }, 400);

        const record = {
          ...sub,
          ...normaliseState(data.state),
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
        await env.SUBS.put("sub:" + (await sha256Hex(sub.endpoint)), JSON.stringify(record));
        return reply(env, { ok: true });
      }

      if (url.pathname === "/api/sync" && request.method === "POST") {
        const data = await request.json();
        const endpoint = String(data.endpoint || "");
        if (!endpoint) return reply(env, { error: "endpoint required" }, 400);

        const key = "sub:" + (await sha256Hex(endpoint));
        const raw = await env.SUBS.get(key);
        if (!raw) return reply(env, { ok: false, reason: "unknown subscription" }, 404);

        const record = { ...JSON.parse(raw), ...normaliseState(data.state), updatedAt: new Date().toISOString() };
        await env.SUBS.put(key, JSON.stringify(record));
        return reply(env, { ok: true });
      }

      if (url.pathname === "/api/unsubscribe" && request.method === "POST") {
        const data = await request.json();
        if (data.endpoint) await deleteSub(env, String(data.endpoint));
        return reply(env, { ok: true });
      }

      if (url.pathname === "/api/test" && request.method === "POST") {
        const data = await request.json();
        const endpoint = String(data.endpoint || "");
        const key = "sub:" + (await sha256Hex(endpoint));
        const raw = await env.SUBS.get(key);
        if (!raw) return reply(env, { error: "unknown subscription" }, 404);

        const res = await sendPush(env, JSON.parse(raw), {
          title: "Малыш · Вода для мамы",
          body: "Это тестовое уведомление. Всё работает.",
          tag: "baby-water-test",
          url: "./",
        });
        if (res.status === 404 || res.status === 410) {
          await env.SUBS.delete(key);
          return reply(env, { ok: false, reason: "subscription expired, removed" }, 410);
        }
        return reply(env, { ok: res.ok, status: res.status });
      }

      if (url.pathname === "/" && request.method === "GET") {
        return reply(env, { service: "malysh-push", ok: true });
      }

      return reply(env, { error: "not found" }, 404);
    } catch (err) {
      return reply(env, { error: String(err && err.message || err) }, 500);
    }
  },

  async scheduled(event, env, ctx) {
    ctx.waitUntil((async () => {
      const now = Date.now();
      const remindMs = Number(env.REMIND_MINUTES || REMIND_DEFAULT_MIN) * 60000;
      const awakeFrom = Number(env.AWAKE_FROM ?? 8);
      const awakeTo = Number(env.AWAKE_TO ?? 22);

      for (const sub of await allSubs(env)) {
        if (!sub.waterRemind) continue;

        const hour = localHour(now, sub.tz);
        if (hour < awakeFrom || hour >= awakeTo) continue; // ночью не будим

        // отсчитываем от последнего стакана; createdAt — только если данных ещё нет
        const last = Math.max(ts(sub.waterLastAt), ts(sub.waterRemindAt)) || ts(sub.createdAt);
        if (now - last < remindMs) continue;

        const res = await sendPush(env, sub, {
          title: "Вода для мамы",
          body: `Пора выпить стакан воды. Сегодня ${sub.count || 0} из ${sub.goal || 8}.`,
          tag: "baby-water",
          url: "./",
        });

        if (res.status === 404 || res.status === 410) {
          await deleteSub(env, sub.endpoint);
          continue;
        }
        if (res.ok) {
          sub.waterRemindAt = new Date(now).toISOString();
          await env.SUBS.put("sub:" + (await sha256Hex(sub.endpoint)), JSON.stringify(sub));
        }
      }
    })());
  },
};
