import { query, run } from './db.mjs';
import { decryptValue, encryptValue } from './security.mjs';

/* ─────────────────────────────────────────────────────────────
   صندوق ایمیل سازمانی از طریق Microsoft Graph (اوت‌لوک)
   فقط دسترسی Mail.Read درخواست می‌شود و گذرواژه ایمیل هرگز
   ذخیره نمی‌شود؛ توکن‌ها رمزنگاری‌شده در دیتابیس نگه‌داری می‌شوند.
   ───────────────────────────────────────────────────────────── */

const CLIENT_ID = String(process.env.MICROSOFT_CLIENT_ID || '').trim();
const CLIENT_SECRET = String(process.env.MICROSOFT_CLIENT_SECRET || '').trim();
const TENANT = String(process.env.MICROSOFT_TENANT_ID || 'common').trim();
const REDIRECT_URI = String(process.env.MICROSOFT_REDIRECT_URI || '').trim();
const APP_ORIGIN = String(process.env.APP_ORIGIN || 'http://localhost:5173').replace(/\/+$/, '');

const AUTHORITY = `https://login.microsoftonline.com/${TENANT}/oauth2/v2.0`;
const GRAPH = 'https://graph.microsoft.com/v1.0';
const SCOPE = 'offline_access openid profile email User.Read Mail.Read';

function missingConfig() {
  const missing = [];
  if (!CLIENT_ID) missing.push('MICROSOFT_CLIENT_ID');
  if (!CLIENT_SECRET) missing.push('MICROSOFT_CLIENT_SECRET');
  if (!REDIRECT_URI) missing.push('MICROSOFT_REDIRECT_URI');
  return missing;
}

export const mailConfigured = () => missingConfig().length === 0;
export const appOrigin = () => APP_ORIGIN;

/**
 * چه چیزی برای اتصال اوت‌لوک تنظیم نشده است و آدرس بازگشت باید چه باشد.
 * «suggestedRedirect» از خود درخواست ساخته می‌شود تا همان را در پرتال Azure بگذارید.
 */
export function diagnostics({ suggestedRedirect = '' } = {}) {
  const missing = missingConfig();
  return {
    configured: missing.length === 0,
    missing,
    redirectUri: REDIRECT_URI || suggestedRedirect,
    suggestedRedirect,
    tenant: TENANT,
    scopes: SCOPE.split(' ').filter(Boolean),
    appOrigin: APP_ORIGIN,
  };
}

export function authorizationUrl(state) {
  const params = new URLSearchParams({
    client_id: CLIENT_ID,
    response_type: 'code',
    redirect_uri: REDIRECT_URI,
    response_mode: 'query',
    scope: SCOPE,
    state,
    prompt: 'select_account',
  });
  return `${AUTHORITY}/authorize?${params.toString()}`;
}

function sqlNow() {
  return new Date().toISOString().slice(0, 19).replace('T', ' ');
}

function sqlDateTime(date) {
  return date.toISOString().slice(0, 19).replace('T', ' ');
}

function toIso(value) {
  if (!value) return '';
  if (value instanceof Date) return value.toISOString();
  const text = String(value);
  if (text.includes('T')) return text.endsWith('Z') ? text : `${text}Z`;
  return `${text.replace(' ', 'T')}Z`;
}

async function tokenRequest(body) {
  const response = await fetch(`${AUTHORITY}/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: CLIENT_ID,
      client_secret: CLIENT_SECRET,
      ...body,
    }).toString(),
  });

  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload || !payload.access_token) {
    const detail = String(payload?.error_description || payload?.error || '').slice(0, 300);
    if (detail) console.warn('[chapar-mail] token:', detail);
    const error = new Error(
      'اتصال به اوت‌لوک برقرار نشد؛ تنظیمات اپلیکیشن مایکروسافت را بررسی کنید.',
    );
    const code = detail.match(/AADSTS\d+/);
    error.reason = code ? code[0] : sanitizeReason(payload?.error);
    throw error;
  }
  return payload;
}

function sanitizeReason(value) {
  return String(value ?? '')
    .replace(/[^A-Za-z0-9_]/g, '')
    .slice(0, 40);
}

async function graphRequest(accessToken, path, init = {}) {
  const response = await fetch(`${GRAPH}${path}`, {
    method: init.method || 'GET',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/json',
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: init.body ? JSON.stringify(init.body) : undefined,
  });

  if (response.status === 204) return null;

  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const raw = String(payload?.error?.message || response.statusText || '').slice(0, 200);
    if (raw) console.warn('[chapar-mail] graph:', raw);
    const error = new Error(
      response.status === 401
        ? 'دسترسی اوت‌لوک منقضی شده است؛ حساب ایمیل را دوباره متصل کنید.'
        : 'دریافت اطلاعات صندوق ایمیل از اوت‌لوک انجام نشد؛ چند لحظه بعد دوباره تلاش کنید.',
    );
    error.status = response.status === 401 ? 401 : 502;
    error.publicMessage = error.message;
    throw error;
  }
  return payload;
}

async function readAccount(userId) {
  try {
    const rows = await query('SELECT * FROM mail_accounts WHERE user_id = ? LIMIT 1', [userId]);
    return rows[0] || null;
  } catch (error) {
    /* اگر جدول هنوز ساخته نشده باشد، صفحه ایمیل نباید کل سامانه را خطا کند. */
    if (String(error?.code || '') === 'ER_NO_SUCH_TABLE') return null;
    throw error;
  }
}

async function writeAccount(userId, { email, accessToken, refreshToken, expiresIn }) {
  const now = sqlNow();
  const expires = sqlDateTime(new Date(Date.now() + (Number(expiresIn) || 3600) * 1000));
  const existing = await readAccount(userId);
  const refreshStored = refreshToken
    ? encryptValue(refreshToken)
    : existing?.refresh_token || '';
  const accountEmail = email || existing?.account_email || '';

  if (existing) {
    await run(
      `UPDATE mail_accounts SET account_email = ?, access_token = ?, refresh_token = ?,
         expires_at = ?, last_sync_at = ? WHERE user_id = ?`,
      [accountEmail, encryptValue(accessToken), refreshStored, expires, now, userId],
    );
    return;
  }

  await run(
    `INSERT INTO mail_accounts
       (user_id, account_email, access_token, refresh_token, scope, expires_at, connected_at, last_sync_at)
     VALUES (?,?,?,?,?,?,?,?)`,
    [userId, accountEmail, encryptValue(accessToken), refreshStored, SCOPE, expires, now, now],
  );
}

/** توکن معتبر برمی‌گرداند و در صورت انقضا آن را با refresh token تازه می‌کند. */
async function validAccess(userId) {
  const account = await readAccount(userId);
  if (!account) return null;

  const expiresAt = account.expires_at
    ? new Date(String(account.expires_at).replace(' ', 'T') + 'Z').getTime()
    : 0;

  if (expiresAt > Date.now() + 60 * 1000) {
    const token = decryptValue(account.access_token);
    if (token) return { account, token };
  }

  const refresh = decryptValue(account.refresh_token);
  if (!refresh) {
    throw new Error('نشست اوت‌لوک منقضی شده است؛ دوباره متصل شوید.');
  }

  const tokens = await tokenRequest({
    grant_type: 'refresh_token',
    refresh_token: refresh,
    scope: SCOPE,
    redirect_uri: REDIRECT_URI,
  });

  await writeAccount(userId, {
    email: account.account_email,
    accessToken: tokens.access_token,
    refreshToken: tokens.refresh_token || refresh,
    expiresIn: tokens.expires_in,
  });

  return { account, token: tokens.access_token };
}

function mapMessage(item) {
  const from = item?.from?.emailAddress || {};
  return {
    id: String(item?.id || ''),
    subject: String(item?.subject || '(بدون موضوع)'),
    fromName: String(from.name || ''),
    fromAddress: String(from.address || ''),
    receivedAt: toIso(item?.receivedDateTime),
    preview: String(item?.bodyPreview || '').slice(0, 240),
    isRead: Boolean(item?.isRead),
    hasAttachments: Boolean(item?.hasAttachments),
    webLink: String(item?.webLink || ''),
  };
}

function bodyToText(body) {
  const content = String(body?.content || '');
  if (!content) return '';
  if (body?.contentType !== 'html') return content.slice(0, 20000);
  return content
    .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>|<\/div>|<\/tr>|<\/li>|<\/h\d>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, 20000);
}

function validMessageId(value) {
  const id = String(value || '');
  return /^[A-Za-z0-9%_=:.+\-]{8,600}$/.test(id) ? id : '';
}

/* ── فرمان‌های عمومی ────────────────────────────────────────── */

export async function connectUser(userId, code) {
  const tokens = await tokenRequest({
    grant_type: 'authorization_code',
    code,
    redirect_uri: REDIRECT_URI,
    scope: SCOPE,
  });

  let email = '';
  try {
    const me = await graphRequest(tokens.access_token, '/me?$select=mail,userPrincipalName');
    email = String(me?.mail || me?.userPrincipalName || '');
  } catch {
    email = '';
  }

  await writeAccount(userId, {
    email,
    accessToken: tokens.access_token,
    refreshToken: tokens.refresh_token || '',
    expiresIn: tokens.expires_in,
  });

  return email;
}

export async function disconnectUser(userId) {
  await run('DELETE FROM mail_accounts WHERE user_id = ?', [userId]);
}

export async function status(userId, extra = {}) {
  const info = diagnostics(extra);

  if (!info.configured) {
    return { ...info, connected: false, accountEmail: '', unreadCount: 0 };
  }

  const account = await readAccount(userId);
  if (!account) {
    return {
      configured: true,
      missing: [],
      redirectUri: info.redirectUri,
      tenant: TENANT,
      connected: false,
      accountEmail: '',
      unreadCount: 0,
    };
  }

  let unreadCount = 0;
  let message = '';
  try {
    const access = await validAccess(userId);
    const folder = await graphRequest(
      access.token,
      '/me/mailFolders/inbox?$select=unreadItemCount,totalItemCount',
    );
    unreadCount = Number(folder?.unreadItemCount || 0);
  } catch (error) {
    message = String(error?.message || 'دریافت وضعیت صندوق ایمیل انجام نشد.').slice(0, 240);
  }

  return {
    configured: true,
    missing: [],
    redirectUri: info.redirectUri,
    tenant: TENANT,
    connected: true,
    accountEmail: account.account_email || '',
    connectedAt: toIso(account.connected_at),
    unreadCount,
    message,
  };
}

export async function inbox(userId, top = 20) {
  if (!mailConfigured()) {
    return {
      configured: false,
      missing: missingConfig(),
      connected: false,
      accountEmail: '',
      unreadCount: 0,
      messages: [],
      message: 'اتصال اوت‌لوک هنوز در سرور تنظیم نشده است.',
    };
  }

  const access = await validAccess(userId);
  if (!access) {
    return {
      configured: true,
      connected: false,
      accountEmail: '',
      unreadCount: 0,
      messages: [],
    };
  }

  const size = Math.max(1, Math.min(Number(top) || 20, 50));
  const list = await graphRequest(
    access.token,
    `/me/mailFolders/inbox/messages?$top=${size}&$orderby=receivedDateTime%20desc&$select=id,subject,from,receivedDateTime,bodyPreview,isRead,hasAttachments,webLink`,
  );

  let unreadCount = 0;
  try {
    const folder = await graphRequest(
      access.token,
      '/me/mailFolders/inbox?$select=unreadItemCount',
    );
    unreadCount = Number(folder?.unreadItemCount || 0);
  } catch {
    unreadCount = 0;
  }

  return {
    configured: true,
    connected: true,
    accountEmail: access.account.account_email || '',
    unreadCount,
    messages: (list?.value || []).map(mapMessage).filter((item) => item.id),
  };
}

export async function message(userId, id) {
  const messageId = validMessageId(id);
  if (!messageId) throw new Error('شناسه پیام نامعتبر است.');

  const access = await validAccess(userId);
  if (!access) throw new Error('ابتدا صندوق ایمیل را به اوت‌لوک متصل کنید.');

  const detail = await graphRequest(
    access.token,
    `/me/messages/${encodeURIComponent(messageId)}?$select=id,subject,from,toRecipients,receivedDateTime,body,bodyPreview,isRead,hasAttachments,webLink`,
  );

  return {
    ...mapMessage(detail),
    preview: String(detail?.bodyPreview || '').slice(0, 400),
    bodyText: bodyToText(detail?.body),
    toRecipients: (detail?.toRecipients || [])
      .map((item) => String(item?.emailAddress?.address || ''))
      .filter(Boolean),
  };
}

export async function markRead(userId, id) {
  const messageId = validMessageId(id);
  if (!messageId) throw new Error('شناسه پیام نامعتبر است.');

  const access = await validAccess(userId);
  if (!access) throw new Error('ابتدا صندوق ایمیل را به اوت‌لوک متصل کنید.');

  await graphRequest(access.token, `/me/messages/${encodeURIComponent(messageId)}`, {
    method: 'PATCH',
    body: { isRead: true },
  });

  return { ok: true };
}
