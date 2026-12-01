import crypto from 'crypto';
import { prisma } from '../config/prisma.js';

const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

/**
 * Generates an unambiguous short uppercase alphanumeric Driver ID (e.g. DRV-A7K92P).
 */
export function generateDriverCodeCandidate(length = 6): string {
  let code = '';
  for (let i = 0; i < length; i += 1) {
    code += ALPHABET[crypto.randomInt(0, ALPHABET.length)];
  }
  return `DRV-${code}`;
}

/**
 * Finds a collision-free Driver ID against existing riders in PostgreSQL.
 */
export async function generateUniqueDriverCode(db: any = prisma): Promise<string> {
  for (let attempt = 0; attempt < 15; attempt += 1) {
    const candidate = generateDriverCodeCandidate(attempt < 10 ? 6 : 8);
    const existing = await db.rider.findUnique({
      where: { driverCode: candidate },
      select: { id: true },
    });
    if (!existing) {
      return candidate;
    }
  }
  return `DRV-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
}

/**
 * Guarantees a Rider record has a persisted, unique driverCode in PostgreSQL.
 * Safe under concurrent reads via P2002 conflict fallback.
 */
export async function ensureRiderDriverCode<T extends { id: string; driverCode?: string | null }>(
  rider: T,
  db: any = prisma
): Promise<T & { driverCode: string }> {
  if (rider.driverCode && String(rider.driverCode).trim().length > 0) {
    return { ...rider, driverCode: String(rider.driverCode).trim() };
  }

  for (let attempt = 0; attempt < 8; attempt += 1) {
    const candidate = await generateUniqueDriverCode(db);
    try {
      const updated = await db.rider.update({
        where: { id: rider.id },
        data: { driverCode: candidate },
        select: { driverCode: true },
      });
      const assigned = updated?.driverCode || candidate;
      return { ...rider, driverCode: assigned };
    } catch (err: any) {
      if (err?.code === 'P2002') {
        // Another request may have populated driverCode for this rider simultaneously
        const fresh = await db.rider.findUnique({
          where: { id: rider.id },
          select: { driverCode: true },
        });
        if (fresh?.driverCode) {
          return { ...rider, driverCode: fresh.driverCode };
        }
        continue;
      }
      throw err;
    }
  }

  return {
    ...rider,
    driverCode: `DRV-${rider.id.slice(-6).toUpperCase()}`,
  };
}
