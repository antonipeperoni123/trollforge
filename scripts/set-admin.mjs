import { ensureAdminAccount, closeDb } from '../db.mjs';

const login = process.env.ADMIN_LOGIN || process.argv[2] || '';
const password = process.env.ADMIN_PASSWORD || process.argv[3] || '';

if (!login || !password) {
  console.error('Użycie: ADMIN_LOGIN="nick#tag" ADMIN_PASSWORD="haslo" node scripts/set-admin.mjs');
  process.exit(1);
}

try {
  const user = ensureAdminAccount({ login, password });
  console.log(`Konto administratora gotowe: ${user.username}${user.riotTag} (role=${user.role}, id=${user.id})`);
} finally {
  closeDb();
}
