import { randomInt } from "crypto";
import { db, badges, legacyMembers } from "@esa/db";

/**
 * Random 4-digit ESA Member Numbering (`ESA-XXXX`):
 * - Preserves all existing member numbers untouched (e.g. ESA-0000, ESA-0001, ESA-0232, ESA-0562).
 * - Generates cryptographically random 4-digit numbers in `0100`..`9999` (`ESA-0100`..`ESA-9999`),
 *   keeping low reserved executive numbers (`0000`–`0099`) out of the random pool.
 * - Checks both the live `badges` table and the pre-platform `legacy_members` roster using
 *   direct SQL selects (compatible with both neon-http in prod and node-postgres in dev).
 * - Blocks both exact string matches and numeric equivalents (e.g. `ESA-232` and `ESA-0232`)
 *   so new numbers never collide with or interfere with current or legacy members.
 */

const MIN_RANDOM_4_DIGIT = 100;
const MAX_RANDOM_4_DIGIT_EXCLUSIVE = 10000; // 0100..9999

function extractDigits(badgeNumber: string): number | null {
  const match = badgeNumber.trim().toUpperCase().match(/^ESA-(\d+)$/);
  if (!match) return null;
  const n = Number(match[1]);
  return Number.isSafeInteger(n) ? n : null;
}

async function getTakenBadgeSets(excludeBadgeId?: number, excludeLegacyId?: number) {
  const [existingBadges, existingLegacy] = await Promise.all([
    db
      .select({ id: badges.id, badgeNumber: badges.badgeNumber })
      .from(badges),
    db
      .select({ id: legacyMembers.id, badgeNumber: legacyMembers.badgeNumber })
      .from(legacyMembers),
  ]);

  const takenStrings = new Set<string>();
  const takenNumbers = new Set<number>();

  for (const b of existingBadges) {
    if (excludeBadgeId !== undefined && b.id === excludeBadgeId) continue;
    if (!b.badgeNumber) continue;
    const norm = b.badgeNumber.trim().toUpperCase();
    takenStrings.add(norm);
    const num = extractDigits(norm);
    if (num !== null) takenNumbers.add(num);
  }

  for (const l of existingLegacy) {
    if (excludeLegacyId !== undefined && l.id === excludeLegacyId) continue;
    if (!l.badgeNumber) continue;
    const norm = l.badgeNumber.trim().toUpperCase();
    takenStrings.add(norm);
    const num = extractDigits(norm);
    if (num !== null) takenNumbers.add(num);
  }

  return { takenStrings, takenNumbers };
}

/**
 * Checks whether a candidate badge number is already assigned to another member
 * or reserved on the legacy physical roster.
 */
export async function isBadgeNumberTaken(
  badgeNumber: string,
  opts?: { excludeBadgeId?: number; excludeLegacyId?: number },
): Promise<boolean> {
  const norm = badgeNumber.trim().toUpperCase();
  const { takenStrings, takenNumbers } = await getTakenBadgeSets(
    opts?.excludeBadgeId,
    opts?.excludeLegacyId,
  );
  if (takenStrings.has(norm)) return true;
  const num = extractDigits(norm);
  if (num !== null && takenNumbers.has(num)) return true;
  return false;
}

export async function generateUniqueBadgeNumber(): Promise<string> {
  const { takenStrings, takenNumbers } = await getTakenBadgeSets();

  // Fast path: draw random 4-digit numbers in 0100..9999
  for (let attempt = 0; attempt < 60; attempt++) {
    const n = randomInt(MIN_RANDOM_4_DIGIT, MAX_RANDOM_4_DIGIT_EXCLUSIVE);
    const candidate = `ESA-${String(n).padStart(4, "0")}`;
    if (!takenNumbers.has(n) && !takenStrings.has(candidate)) {
      return candidate;
    }
  }

  // Deterministic random fallback over remaining unused 4-digit pool
  const available: number[] = [];
  for (let n = MIN_RANDOM_4_DIGIT; n < MAX_RANDOM_4_DIGIT_EXCLUSIVE; n++) {
    const candidate = `ESA-${String(n).padStart(4, "0")}`;
    if (!takenNumbers.has(n) && !takenStrings.has(candidate)) {
      available.push(n);
    }
  }
  if (available.length > 0) {
    const picked = available[randomInt(0, available.length)];
    return `ESA-${String(picked).padStart(4, "0")}`;
  }

  // Overflow fallback if all 4-digit slots are ever exhausted: random 5-digit
  for (let attempt = 0; attempt < 200; attempt++) {
    const n = randomInt(10000, 100000);
    const candidate = `ESA-${n}`;
    if (!takenNumbers.has(n) && !takenStrings.has(candidate)) {
      return candidate;
    }
  }

  let ext = 100000;
  while (takenNumbers.has(ext) || takenStrings.has(`ESA-${ext}`)) {
    ext++;
  }
  return `ESA-${ext}`;
}

/** Helper to detect Postgres unique constraint violation (code 23505). */
export function isUniqueViolation(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as { code?: string; cause?: { code?: string }; message?: string };
  if (e.code === "23505" || e.cause?.code === "23505") return true;
  if (typeof e.message === "string" && e.message.toLowerCase().includes("duplicate key value")) {
    return true;
  }
  return false;
}
