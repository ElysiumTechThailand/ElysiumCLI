import bcrypt from 'bcrypt';
import { randomBytes } from 'crypto';
import { userDb } from './repositories/users.js';
import { IS_PLATFORM } from '../../constants/config.js';

// EG-fork: bcrypt cost factor. Kept identical to routes/auth.js (saltRounds = 12)
// so a user seeded here is indistinguishable from one created by the /register flow.
const BCRYPT_SALT_ROUNDS = 12;

// EG-fork: this helper lives in a .js file on purpose. bcrypt ships no type
// declarations and there is no @types/bcrypt installed, so importing it from a
// strict .ts module fails to compile. routes/auth.js and middleware/auth.js
// already import bcrypt from plain .js for the same reason; init-db.ts calls into
// this helper instead of importing bcrypt directly.
//
// Seeds a single user on first DB init so that (a) zero-login Platform mode never
// 500s on a fresh/wiped DB (authenticateToken's IS_PLATFORM branch calls
// userDb.getFirstUser() and 500s with "No user found in database" when the users
// table is empty), and (b) the normal login screen has a stable credential that
// survives volume wipes without ever showing the register/setup wizard.
//
// Env vars (read here at runtime via process.env):
//   EG_BOOTSTRAP_USER=username:password  e.g. admin:admin
//       Seeds that exact user; the login screen stays visible, register/setup is
//       skipped (hasUsers() becomes true). Wins over the platform fallback below.
//   VITE_IS_PLATFORM=true
//       Zero-login Platform mode. Read by server/constants/config.js (IS_PLATFORM)
//       at runtime AND by the client bundle at BUILD time (vite inlines
//       import.meta.env.VITE_IS_PLATFORM). When set and no EG_BOOTSTRAP_USER is
//       given, seeds a throwaway 'platform-user' with a random password so the
//       getFirstUser() gate resolves and the client skips the login screen.
//
// Degrades gracefully: if neither env var is set, no user is seeded and upstream
// OSS behaviour (setup wizard on first run) is preserved unchanged. Swallows its
// own errors so a malformed EG_BOOTSTRAP_USER can never crash boot.
export async function seedBootstrapUser() {
  try {
    if (userDb.hasUsers()) {
      return;
    }

    // Env-driven single-user bootstrap (login screen stays visible, no wizard).
    const bootstrap = (process.env.EG_BOOTSTRAP_USER || '').trim();
    if (bootstrap.includes(':')) {
      const colon = bootstrap.indexOf(':');
      const username = bootstrap.slice(0, colon).trim();
      const password = bootstrap.slice(colon + 1);
      // Match the validation in routes/auth.js /register (username 3+, password 6+).
      if (username.length >= 3 && password.length >= 6) {
        const passwordHash = await bcrypt.hash(password, BCRYPT_SALT_ROUNDS);
        userDb.createUser(username, passwordHash);
        console.log(`[EG-fork] Bootstrap: auto-seeded user "${username}" from EG_BOOTSTRAP_USER`);
        return;
      }
      console.warn('[EG-fork] EG_BOOTSTRAP_USER rejected: username must be 3+ chars, password 6+');
    }

    // Zero-login Platform mode: seed a throwaway 'platform-user' so that
    // authenticateToken's IS_PLATFORM -> getFirstUser() branch resolves. The
    // username deliberately matches the AuthContext.tsx client stub so the
    // displayed identity and the server identity agree.
    if (IS_PLATFORM) {
      const randomPassword = randomBytes(24).toString('hex');
      const passwordHash = await bcrypt.hash(randomPassword, BCRYPT_SALT_ROUNDS);
      userDb.createUser('platform-user', passwordHash);
      console.log('[EG-fork] Platform mode: auto-seeded default user "platform-user"');
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error('[EG-fork] Bootstrap user seed failed', { error: message });
  }
}
