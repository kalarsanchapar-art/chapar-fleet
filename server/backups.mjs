import crypto from 'node:crypto';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { createReadStream } from 'node:fs';
import { Readable } from 'node:stream';
import { createGzip } from 'node:zlib';
import { query } from './db.mjs';

export const UPLOAD_DIR = path.resolve(process.env.UPLOAD_DIR || '/app/uploads');
const BACKUP_DIR = path.join(UPLOAD_DIR, 'backups');
const TABLES = [
  ['users', 'id'], ['vehicles', 'id'], ['inspections', 'id'], ['activity_logs', 'id'], ['admin_audit_logs', 'id'],
  ['role_permissions', 'role_id, permission'], ['app_settings', 'id'], ['mail_accounts', 'user_id'],
  ['security_lines', 'id'], ['security_shifts', 'id'], ['security_gate_events', 'id'],
  ['security_violations', 'id'], ['internal_notifications', 'id'], ['vehicle_photos', 'id'],
  ['security_attachments', 'id'], ['guest_visits', 'id'], ['guest_registration_requests', 'id'],
  ['vehicle_gate_visits', 'id'], ['vehicle_visit_correction_requests', 'id'],
];

async function writeTableSnapshot(table, orderBy, directory) {
  const output = path.join(directory, `${table}.jsonl`);
  await fsp.writeFile(output, '', { mode: 0o600 });
  let offset = 0;
  let count = 0;
  while (true) {
    const rows = await query(`SELECT * FROM ${table} ORDER BY ${orderBy} LIMIT 500 OFFSET ?`, [offset]);
    if (rows.length === 0) break;
    await fsp.appendFile(output, `${rows.map((row) => JSON.stringify(row)).join('\n')}\n`, { mode: 0o600 });
    count += rows.length;
    offset += rows.length;
  }
  return { table, rows: count, file: `database/${table}.jsonl` };
}

async function snapshotFiles(directory, relative = '') {
  const current = path.join(directory, relative);
  const entries = await fsp.readdir(current, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const child = path.posix.join(relative.split(path.sep).join('/'), entry.name);
    if (entry.isDirectory()) files.push(...(await snapshotFiles(directory, child)));
    else if (entry.isFile()) files.push({ path: child, fullPath: path.join(directory, child) });
  }
  return files;
}

export async function createBackup() {
  await fsp.mkdir(BACKUP_DIR, { recursive: true, mode: 0o700 });
  const id = `backup-${new Date().toISOString().replace(/[:.]/g, '-')}-${crypto.randomBytes(3).toString('hex')}`;
  const directory = path.join(BACKUP_DIR, id);
  await fsp.mkdir(path.join(directory, 'database'), { recursive: true, mode: 0o700 });
  await fsp.mkdir(path.join(directory, 'images'), { recursive: true, mode: 0o700 });

  const tables = [];
  for (const [table, orderBy] of TABLES) tables.push(await writeTableSnapshot(table, orderBy, path.join(directory, 'database')));

  const photos = await query('SELECT id, file_name FROM vehicle_photos ORDER BY uploaded_at');
  let copiedPhotos = 0;
  const missingPhotos = [];
  for (const photo of photos) {
    const safeName = path.basename(String(photo.file_name || ''));
    if (!safeName) continue;
    const source = path.join(UPLOAD_DIR, safeName);
    const target = path.join(directory, 'images', safeName);
    try {
      await fsp.copyFile(source, target);
      copiedPhotos += 1;
    } catch (error) {
      if (error?.code === 'ENOENT') missingPhotos.push(String(photo.id));
      else throw error;
    }
  }

  const securityAttachments = await query('SELECT id, file_name FROM security_attachments ORDER BY uploaded_at');
  await fsp.mkdir(path.join(directory, 'images', 'security'), { recursive: true, mode: 0o700 });
  let copiedSecurityAttachments = 0;
  const missingSecurityAttachments = [];
  for (const attachment of securityAttachments) {
    const safeName = path.basename(String(attachment.file_name || ''));
    if (!safeName) continue;
    try {
      await fsp.copyFile(path.join(UPLOAD_DIR, safeName), path.join(directory, 'images', 'security', safeName));
      copiedSecurityAttachments += 1;
    } catch (error) {
      if (error?.code === 'ENOENT') missingSecurityAttachments.push(String(attachment.id));
      else throw error;
    }
  }

  const manifest = {
    id,
    createdAt: new Date().toISOString(),
    tables,
    photos: { metadataRows: photos.length, copiedFiles: copiedPhotos, missing: missingPhotos },
    securityAttachments: {
      metadataRows: securityAttachments.length,
      copiedFiles: copiedSecurityAttachments,
      missing: missingSecurityAttachments,
    },
    note: 'این نسخه پشتیبان شامل ردیف‌های MySQL به قالب JSON Lines و تصاویر ذخیره‌شده روی دیسک است؛ فایل‌ها را در محل امن دیگری نیز نگهداری کنید.'
  };
  await fsp.writeFile(path.join(directory, 'manifest.json'), JSON.stringify(manifest, null, 2), { mode: 0o600 });
  const files = await snapshotFiles(directory);
  const stats = await Promise.all(files.map(({ fullPath }) => fsp.stat(fullPath)));
  return { ...manifest, fileCount: files.length, sizeBytes: stats.reduce((sum, item) => sum + item.size, 0) };
}

export async function listBackups() {
  await fsp.mkdir(BACKUP_DIR, { recursive: true, mode: 0o700 });
  const entries = await fsp.readdir(BACKUP_DIR, { withFileTypes: true });
  const backups = [];
  for (const entry of entries) {
    if (!entry.isDirectory() || !/^backup-[a-z0-9-]+$/i.test(entry.name)) continue;
    try {
      const directory = path.join(BACKUP_DIR, entry.name);
      const manifest = JSON.parse(await fsp.readFile(path.join(directory, 'manifest.json'), 'utf8'));
      const files = await snapshotFiles(directory);
      const stats = await Promise.all(files.map(({ fullPath }) => fsp.stat(fullPath)));
      backups.push({
        ...manifest,
        fileCount: files.length,
        sizeBytes: stats.reduce((sum, item) => sum + item.size, 0),
      });
    } catch {
      /* نسخه ناقص در فهرست نمایش داده نمی‌شود. */
    }
  }
  return backups.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}

function tarHeader(name, size, mtime) {
  const header = Buffer.alloc(512);
  const writeText = (value, start, length) => header.write(String(value), start, length, 'utf8');
  const writeOctal = (value, start, length) => writeText(`${Math.max(0, value).toString(8).padStart(length - 1, '0')}\0`, start, length);
  writeText(name.slice(0, 100), 0, 100);
  writeOctal(0o600, 100, 8);
  writeOctal(0, 108, 8);
  writeOctal(0, 116, 8);
  writeOctal(size, 124, 12);
  writeOctal(Math.floor(mtime / 1000), 136, 12);
  header.fill(0x20, 148, 156);
  writeText('0', 156, 1);
  writeText('ustar\0', 257, 6);
  writeText('00', 263, 2);
  let checksum = 0;
  for (const byte of header) checksum += byte;
  writeText(`${checksum.toString(8).padStart(6, '0')}\0 `, 148, 8);
  return header;
}

export function backupArchive(id) {
  if (!/^backup-[a-z0-9-]+$/i.test(String(id || ''))) throw new Error('شناسه نسخه پشتیبان نامعتبر است.');
  const directory = path.join(BACKUP_DIR, id);
  const stream = Readable.from((async function* archive() {
    const files = await snapshotFiles(directory);
    if (files.length === 0) throw new Error('نسخه پشتیبان یافت نشد.');
    for (const file of files) {
      const stat = await fsp.stat(file.fullPath);
      yield tarHeader(`${id}/${file.path}`, stat.size, stat.mtimeMs);
      for await (const chunk of createReadStream(file.fullPath)) yield chunk;
      const padding = (512 - (stat.size % 512)) % 512;
      if (padding) yield Buffer.alloc(padding);
    }
    yield Buffer.alloc(1024);
  })());
  return { stream: stream.pipe(createGzip()), fileName: `${id}.tar.gz` };
}

export async function backupExists(id) {
  if (!/^backup-[a-z0-9-]+$/i.test(String(id || ''))) return false;
  try {
    const stat = await fsp.stat(path.join(BACKUP_DIR, id, 'manifest.json'));
    return stat.isFile();
  } catch {
    return false;
  }
}
