// Creates an admin account. Run on the server, by someone with database access. There is no default admin and no
// password in any file: the password is typed at a hidden prompt and only its bcrypt hash is stored.
//
// Usage:
//   npm run admin:create -- --email ops@your-domain.example --name "Your Name" --role super_admin
// Roles: super_admin, operations_admin, product_manager, support_agent, analyst.
// After the first super admin exists, further admins can be added from the admin panel (Admins page).
import readline from 'node:readline';
import { pool, withTransaction } from '../src/db/pool.js';
import { createAdmin } from '../src/services/admin/adminService.js';
import { MIN_ADMIN_PASSWORD_LENGTH } from '../src/services/admin/adminAuth.js';
import { ROLE_NAMES } from '../src/services/admin/rbac.js';

function arg(name) {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : undefined;
}

function hiddenPrompt(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl._writeToOutput = (text) => { if (text.includes(question)) rl.output.write(text); };
    rl.question(question, (answer) => { rl.close(); process.stdout.write('\n'); resolve(answer); });
  });
}

async function main() {
  const email = String(arg('email') || '').trim().toLowerCase();
  const displayName = String(arg('name') || '').trim();
  const role = arg('role') || 'super_admin';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Give --email with a valid address');
  if (!displayName) throw new Error('Give --name "Display Name"');
  if (!ROLE_NAMES.includes(role)) throw new Error(`--role must be one of: ${ROLE_NAMES.join(', ')}`);
  if (!process.stdin.isTTY) throw new Error('Run this in an interactive terminal: the password is typed at a hidden prompt');

  const password = await hiddenPrompt(`Password for ${email} (at least ${MIN_ADMIN_PASSWORD_LENGTH} characters): `);
  const again = await hiddenPrompt('Repeat the password: ');
  if (password !== again) throw new Error('The passwords do not match');

  const id = await withTransaction(({ query }) => createAdmin({ email, displayName, role, password }, null, query));
  console.log(`Admin #${id} created with role ${role}.`);
}

main()
  .catch((error) => { console.error(`Not created: ${error.message}`); process.exitCode = 1; })
  .finally(() => pool.end());
