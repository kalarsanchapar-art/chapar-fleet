import 'dotenv/config';
import { databaseHint, ensureSchema } from './migrate.mjs';

async function main() {
  console.log('→ ساخت و به‌روزرسانی دیتابیس…');
  await ensureSchema({ log: (message) => console.log(`  ${message}`) });
  console.log('✔ دیتابیس آماده است. حالا «npm run server» را اجرا کنید.');
  process.exit(0);
}

main().catch((error) => {
  console.error('✖ خطا در راه‌اندازی دیتابیس:', error.message);
  console.error(`  ${databaseHint(error)}`);
  console.error('  بررسی کنید MySQL در حال اجرا باشد و مقادیر DB_* در فایل .env درست باشند.');
  process.exit(1);
});
