/**
 * Load .env from project root into process.env so scripts (e.g. seed) work without Next.js.
 * Import this first in any standalone script that uses ~/env or the database.
 */
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const envPath = join(process.cwd(), ".env");
if (existsSync(envPath)) {
  const content = readFileSync(envPath, "utf-8");
  for (const line of content.split("\n")) {
    const match = line.match(/^([^#=]+)=(.*)$/);
    const key = match?.[1]?.trim();
    const value = match?.[2]?.trim().replace(/^["']|["']$/g, "");
    if (key && value !== undefined && !process.env[key]) process.env[key] = value;
  }
}
