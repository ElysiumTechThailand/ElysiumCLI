import { getConnection } from "@/modules/database/connection.js";
import { runMigrations } from "@/modules/database/migrations.js";
import { INIT_SCHEMA_SQL } from "@/modules/database/schema.js";
// EG-fork: env-driven user auto-seed. Lives in a plain .js helper because it
// imports bcrypt, which ships no type declarations (no @types/bcrypt installed)
// and therefore cannot be imported from a strict .ts module. See auth-bootstrap.js
// for the EG_BOOTSTRAP_USER / VITE_IS_PLATFORM env-var contract.
import { seedBootstrapUser } from "@/modules/database/auth-bootstrap.js";

// Initialize database with schema
export const initializeDatabase = async () => {
    try {
        const db = getConnection();
        db.exec(INIT_SCHEMA_SQL);
        console.log('Database schema applied');
        runMigrations(db);
        await seedBootstrapUser();
    } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        console.log('Database initialization failed', { error: message });
        throw err;
    }
};
