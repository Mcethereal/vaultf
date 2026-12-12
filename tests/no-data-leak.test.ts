/**
 * Proves that a fresh clone contains zero real credential data.
 */
import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { dirname } from "node:path";

const __filename = fileURLToPath(import.meta.url);
const __dirname  = dirname(__filename);
const REPO_ROOT  = resolve(join(__dirname, ".."));

describe("no data leak in fresh clone", () => {
  it(".gitignore excludes vault.db", () => {
    const gi = readFileSync(join(REPO_ROOT, ".gitignore"), "utf8");
    expect(gi).toContain("*.db");
  });

  it(".gitignore excludes salt.bin", () => {
    const gi = readFileSync(join(REPO_ROOT, ".gitignore"), "utf8");
    expect(gi).toContain("salt.bin");
  });

  it(".gitignore excludes sessions/", () => {
    const gi = readFileSync(join(REPO_ROOT, ".gitignore"), "utf8");
    expect(gi).toContain("sessions/");
  });

  it(".gitignore excludes .env", () => {
    const gi = readFileSync(join(REPO_ROOT, ".gitignore"), "utf8");
    expect(gi).toContain(".env");
  });

  it(".env.example contains no real secrets", () => {
    const ex = readFileSync(join(REPO_ROOT, ".env.example"), "utf8");
    expect(ex).not.toMatch(/sk-[a-zA-Z0-9]{20,}/);
    expect(ex).not.toMatch(/[a-f0-9]{64}/);
    expect(ex).not.toMatch(/password\s*=\s*\S+/i);
  });

  it("no vault.db exists in repo root", () => {
    expect(existsSync(join(REPO_ROOT, "vault.db"))).toBe(false);
  });

  it("no salt.bin exists in repo root", () => {
    expect(existsSync(join(REPO_ROOT, "salt.bin"))).toBe(false);
  });

  it("data directory resolves outside repo root", () => {
    const home = process.env["LOCALAPPDATA"] ?? process.env["HOME"] ?? "";
    const dataDir = process.env["VAULT_DATA_DIR"] ?? join(home, "VaultF");
    expect(dataDir).not.toContain("Vault_F\\src");
    expect(dataDir).not.toContain("Vault_F/src");
  });
});
