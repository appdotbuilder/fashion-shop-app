import { db } from '../db';
import { commissionsTable } from '../db/schema';
import { type Commission } from '../schema';
import { eq, desc, sum, and } from 'drizzle-orm';
import { SQL } from 'drizzle-orm';

export async function getCommissionsByAffiliate(affiliateId: number): Promise<Commission[]> {
  try {
    const results = await db.select()
      .from(commissionsTable)
      .where(eq(commissionsTable.affiliate_id, affiliateId))
      .orderBy(desc(commissionsTable.created_at))
      .execute();

    return results.map(commission => ({
      ...commission,
      commission_amount: parseFloat(commission.commission_amount)
    }));
  } catch (error) {
    console.error('Failed to fetch commissions by affiliate:', error);
    throw error;
  }
}

export async function markCommissionAsPaid(commissionId: number): Promise<Commission> {
  try {
    const results = await db.update(commissionsTable)
      .set({
        is_paid: true,
        updated_at: new Date()
      })
      .where(eq(commissionsTable.id, commissionId))
      .returning()
      .execute();

    if (results.length === 0) {
      throw new Error(`Commission with id ${commissionId} not found`);
    }

    const commission = results[0];
    return {
      ...commission,
      commission_amount: parseFloat(commission.commission_amount)
    };
  } catch (error) {
    console.error('Failed to mark commission as paid:', error);
    throw error;
  }
}

export async function getUnpaidCommissions(): Promise<Commission[]> {
  try {
    const results = await db.select()
      .from(commissionsTable)
      .where(eq(commissionsTable.is_paid, false))
      .orderBy(desc(commissionsTable.created_at))
      .execute();

    return results.map(commission => ({
      ...commission,
      commission_amount: parseFloat(commission.commission_amount)
    }));
  } catch (error) {
    console.error('Failed to fetch unpaid commissions:', error);
    throw error;
  }
}

export async function getCommissionById(commissionId: number): Promise<Commission | null> {
  try {
    const results = await db.select()
      .from(commissionsTable)
      .where(eq(commissionsTable.id, commissionId))
      .execute();

    if (results.length === 0) {
      return null;
    }

    const commission = results[0];
    return {
      ...commission,
      commission_amount: parseFloat(commission.commission_amount)
    };
  } catch (error) {
    console.error('Failed to fetch commission by id:', error);
    throw error;
  }
}

export async function getTotalCommissionsForAffiliate(affiliateId: number): Promise<{ total: number; unpaid: number }> {
  try {
    // Get total commissions
    const totalResult = await db.select({
      total: sum(commissionsTable.commission_amount)
    })
      .from(commissionsTable)
      .where(eq(commissionsTable.affiliate_id, affiliateId))
      .execute();

    // Get unpaid commissions total
    const unpaidResult = await db.select({
      unpaid: sum(commissionsTable.commission_amount)
    })
      .from(commissionsTable)
      .where(and(
        eq(commissionsTable.affiliate_id, affiliateId),
        eq(commissionsTable.is_paid, false)
      ))
      .execute();

    const total = totalResult[0]?.total ? parseFloat(totalResult[0].total) : 0;
    const unpaid = unpaidResult[0]?.unpaid ? parseFloat(unpaidResult[0].unpaid) : 0;

    return {
      total,
      unpaid
    };
  } catch (error) {
    console.error('Failed to calculate commission totals:', error);
    throw error;
  }
}