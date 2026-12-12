import { randomBytes } from 'node:crypto';
import { getDb } from './db.js';
import type { Profile } from '../shared/types.js';

const DEFAULT_COLORS = ['#6366f1', '#10b981', '#f59e0b', '#3b82f6', '#ec4899', '#8b5cf6'];

export function randomColor(): string {
  return DEFAULT_COLORS[Math.floor(Math.random() * DEFAULT_COLORS.length)] ?? '#6366f1';
}

// No hardcoded profiles — users create their own on first init.

export function listProfiles(): Profile[] {
  const db = getDb();
  return db.prepare(`SELECT * FROM profiles ORDER BY created_at ASC`).all() as Profile[];
}

export function getProfile(id: string): Profile | undefined {
  const db = getDb();
  return db.prepare(`SELECT * FROM profiles WHERE id = ?`).get(id) as Profile | undefined;
}

export function createProfile(input: { display: string; color?: string; icon?: string }): Profile {
  const db = getDb();
  // Generate a URL-safe slug from the display name
  const baseId = input.display
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 32);
  const id = baseId || randomBytes(4).toString('hex');
  // Ensure uniqueness
  const existing = db.prepare(`SELECT id FROM profiles WHERE id = ?`).get(id);
  const finalId = existing ? `${id}-${randomBytes(2).toString('hex')}` : id;

  const profile: Profile = {
    id: finalId,
    display: input.display,
    color: input.color ?? '#6366f1',
    created_at: Date.now(),
    ...(input.icon !== undefined ? { icon: input.icon } : {}),
  } as Profile;

  db.prepare(`
    INSERT INTO profiles (id, display, color, icon, created_at)
    VALUES (?, ?, ?, ?, ?)
  `).run(profile.id, profile.display, profile.color, profile.icon ?? null, profile.created_at);

  return profile;
}

export function updateProfile(id: string, input: Partial<Pick<Profile, 'display' | 'color' | 'icon'>>): Profile {
  const db = getDb();
  const existing = getProfile(id);
  if (!existing) throw new Error(`Profile "${id}" not found`);

  const updated = { ...existing, ...input };
  db.prepare(`
    UPDATE profiles SET display = ?, color = ?, icon = ? WHERE id = ?
  `).run(updated.display, updated.color, updated.icon ?? null, id);

  return updated;
}

export function deleteProfile(id: string): void {
  const db = getDb();
  // CASCADE deletes secrets automatically
  db.prepare(`DELETE FROM profiles WHERE id = ?`).run(id);
}
