/**
 * Migration script - runs SCHEMA_SQL against PostgreSQL.
 * Usage: npm run migrate
 * Requires DATABASE_URL environment variable.
 */

import { pool } from "../lib/db/pool";
import { SCHEMA_SQL } from "../lib/db/schema";

async function main() {
  console.log("🔄 Starting database migration...");

  try {
    // Test connection
    console.log("📡 Testing database connection...");
    const health = await pool.query("SELECT 1 as connected");
    console.log("✅ Database connected:", health.rows[0].connected);

    // Run schema
    console.log("📋 Creating tables...");
    await pool.query(SCHEMA_SQL);
    console.log("✅ All tables created successfully");

    // Verify tables
    const tables = await pool.query(`
      SELECT table_name FROM information_schema.tables 
      WHERE table_schema = 'public' 
      ORDER BY table_name
    `);
    console.log("📊 Tables in database:");
    tables.rows.forEach((row) => console.log("  -", row.table_name));

    console.log("\n🎉 Migration completed successfully!");
  } catch (err) {
    console.error("❌ Migration failed:", err);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

main();
