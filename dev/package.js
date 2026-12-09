/**
 * Oracle-Compliant Packaging Script for Hosted OFS Plugin Archives.
 *
 * Enforces Oracle Field Service Hosted Plugin rules:
 * - Only ships the 5 root files: index.html, style.css, ofs-core.js, ofs-tools.js, app.js
 * - Total zip entries <= 10 (including any directories; 0 subdirectories here)
 * - index.html must be at the root of the archive
 * - Archive size < 500 KB (512,000 bytes)
 * - Every individual file < 1 MB (1,048,576 bytes)
 * - Only Oracle-allowed file extensions (.html, .css, .js, .appcache, .jpg, .jpeg, .png, .gif, .svg)
 *
 * Usage:
 *   node dev/package.js
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execSync } from "node:child_process";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, "..");
const OUTPUT_ZIP = path.join(ROOT_DIR, "plugin.zip");

const SHIP_FILES = [
  "index.html",
  "style.css",
  "ofs-core.js",
  "ofs-tools.js",
  "app.js"
];

const MAX_ENTRIES = 10;
const MAX_ARCHIVE_BYTES = 512000; // 500 KB
const MAX_FILE_BYTES = 1048576; // 1 MB
const ALLOWED_EXTENSIONS = new Set([
  ".html",
  ".css",
  ".js",
  ".appcache",
  ".jpg",
  ".jpeg",
  ".png",
  ".gif",
  ".svg"
]);

console.log("📦 Packaging Oracle Field Service Plugin (5-file Hosted Archive)...");

// 1. Validate source files exist, sizes < 1 MB, and extensions are allowed
for (const file of SHIP_FILES) {
  const filePath = path.join(ROOT_DIR, file);
  if (!fs.existsSync(filePath)) {
    console.error(`❌ Error: Missing required file "${file}"`);
    process.exit(1);
  }

  const ext = path.extname(file).toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    console.error(`❌ Error: Disallowed file extension "${ext}" on "${file}"`);
    process.exit(1);
  }

  const fileStats = fs.statSync(filePath);
  if (fileStats.size >= MAX_FILE_BYTES) {
    console.error(`❌ Error: "${file}" (${fileStats.size} bytes) exceeds 1 MB limit (${MAX_FILE_BYTES} bytes)`);
    process.exit(1);
  }
}

// 2. Delete existing archive before creating the new one
if (fs.existsSync(OUTPUT_ZIP)) {
  fs.unlinkSync(OUTPUT_ZIP);
}

// 3. Create zip archive with ONLY the 5 root files
try {
  execSync(`zip -q "${OUTPUT_ZIP}" ${SHIP_FILES.join(" ")}`, { cwd: ROOT_DIR });
} catch (err) {
  console.error("❌ Failed to create zip using system command:", err.message);
  process.exit(1);
}

// 4. Verify archive compliance
const zipStats = fs.statSync(OUTPUT_ZIP);
if (zipStats.size >= MAX_ARCHIVE_BYTES) {
  console.error(`❌ Error: plugin.zip (${zipStats.size} bytes) exceeds 500 KB limit (${MAX_ARCHIVE_BYTES} bytes)`);
  process.exit(1);
}

const rawEntries = execSync(`unzip -Z1 "${OUTPUT_ZIP}"`, { cwd: ROOT_DIR, encoding: "utf8" })
  .split("\n")
  .map((line) => line.trim())
  .filter(Boolean);

if (rawEntries.length > MAX_ENTRIES) {
  console.error(`❌ Error: plugin.zip has ${rawEntries.length} entries (Oracle max is ${MAX_ENTRIES})`);
  process.exit(1);
}

if (!rawEntries.includes("index.html")) {
  console.error("❌ Error: index.html must be at the root of plugin.zip");
  process.exit(1);
}

for (const entry of rawEntries) {
  const ext = path.extname(entry).toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    console.error(`❌ Error: Disallowed archive entry "${entry}" (extension "${ext}")`);
    process.exit(1);
  }
}

console.log(`✅ Created "${path.basename(OUTPUT_ZIP)}" (${zipStats.size} bytes / ${(zipStats.size / 1024).toFixed(1)} KB)`);
console.log(`✅ Oracle Compliance: ${rawEntries.length}/${MAX_ENTRIES} entries, root index.html verified`);
rawEntries.forEach((entry) => console.log(`  - ${entry}`));
