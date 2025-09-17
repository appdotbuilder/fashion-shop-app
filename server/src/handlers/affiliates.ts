import { db } from '../db';
import { 
  usersTable,
  affiliatesTable,
  ordersTable,
  commissionsTable 
} from '../db/schema';
import { 
  type CreateAffiliateInput, 
  type UpdateAffiliateInput, 
  type GetAffiliateReportInput,
  type Affiliate,
  type AffiliateReport 
} from '../schema';
import { eq, and, SQL } from 'drizzle-orm';

export async function createAffiliate(input: CreateAffiliateInput): Promise<Affiliate> {
  try {
    // 1. Validate user exists
    const user = await db.select()
      .from(usersTable)
      .where(eq(usersTable.id, input.user_id))
      .execute();

    if (user.length === 0) {
      throw new Error('User not found');
    }

    // 2. Check if user already has an affiliate account
    const existingAffiliate = await db.select()
      .from(affiliatesTable)
      .where(eq(affiliatesTable.user_id, input.user_id))
      .execute();

    if (existingAffiliate.length > 0) {
      throw new Error('User already has an affiliate account');
    }

    // 3. Generate unique affiliate code
    let affiliateCode: string;
    let isUnique = false;
    let attempts = 0;
    const maxAttempts = 10;

    while (!isUnique && attempts < maxAttempts) {
      affiliateCode = 'AFF' + Date.now().toString() + Math.random().toString(36).substr(2, 5).toUpperCase();
      
      const codeCheck = await db.select()
        .from(affiliatesTable)
        .where(eq(affiliatesTable.affiliate_code, affiliateCode))
        .execute();

      if (codeCheck.length === 0) {
        isUnique = true;
      }
      attempts++;
    }

    if (!isUnique) {
      throw new Error('Failed to generate unique affiliate code');
    }

    // 4. Create affiliate record
    const result = await db.insert(affiliatesTable)
      .values({
        user_id: input.user_id,
        affiliate_code: affiliateCode!,
        commission_rate: input.commission_rate.toString(), // Convert to string for numeric column
        total_earnings: '0.00',
        is_active: true
      })
      .returning()
      .execute();

    // 5. Update user role to 'affiliate' if currently 'customer'
    if (user[0].role === 'customer') {
      await db.update(usersTable)
        .set({ role: 'affiliate', updated_at: new Date() })
        .where(eq(usersTable.id, input.user_id))
        .execute();
    }

    // Convert numeric fields back to numbers
    const affiliate = result[0];
    return {
      ...affiliate,
      commission_rate: parseFloat(affiliate.commission_rate),
      total_earnings: parseFloat(affiliate.total_earnings)
    };
  } catch (error) {
    console.error('Affiliate creation failed:', error);
    throw error;
  }
}

export async function getAffiliateByCode(affiliateCode: string): Promise<Affiliate | null> {
  try {
    const results = await db.select()
      .from(affiliatesTable)
      .where(and(
        eq(affiliatesTable.affiliate_code, affiliateCode),
        eq(affiliatesTable.is_active, true)
      ))
      .execute();

    if (results.length === 0) {
      return null;
    }

    // Convert numeric fields back to numbers
    const affiliate = results[0];
    return {
      ...affiliate,
      commission_rate: parseFloat(affiliate.commission_rate),
      total_earnings: parseFloat(affiliate.total_earnings)
    };
  } catch (error) {
    console.error('Get affiliate by code failed:', error);
    throw error;
  }
}

export async function getAffiliateByUserId(userId: number): Promise<Affiliate | null> {
  try {
    const results = await db.select()
      .from(affiliatesTable)
      .where(eq(affiliatesTable.user_id, userId))
      .execute();

    if (results.length === 0) {
      return null;
    }

    // Convert numeric fields back to numbers
    const affiliate = results[0];
    return {
      ...affiliate,
      commission_rate: parseFloat(affiliate.commission_rate),
      total_earnings: parseFloat(affiliate.total_earnings)
    };
  } catch (error) {
    console.error('Get affiliate by user ID failed:', error);
    throw error;
  }
}

export async function updateAffiliate(input: UpdateAffiliateInput): Promise<Affiliate> {
  try {
    // Check if affiliate exists
    const existing = await db.select()
      .from(affiliatesTable)
      .where(eq(affiliatesTable.id, input.id))
      .execute();

    if (existing.length === 0) {
      throw new Error('Affiliate not found');
    }

    // Prepare update values
    const updateValues: any = {
      updated_at: new Date()
    };

    if (input.commission_rate !== undefined) {
      updateValues.commission_rate = input.commission_rate.toString();
    }

    if (input.is_active !== undefined) {
      updateValues.is_active = input.is_active;
    }

    // Update affiliate record
    const result = await db.update(affiliatesTable)
      .set(updateValues)
      .where(eq(affiliatesTable.id, input.id))
      .returning()
      .execute();

    // Convert numeric fields back to numbers
    const affiliate = result[0];
    return {
      ...affiliate,
      commission_rate: parseFloat(affiliate.commission_rate),
      total_earnings: parseFloat(affiliate.total_earnings)
    };
  } catch (error) {
    console.error('Affiliate update failed:', error);
    throw error;
  }
}

export async function getAffiliateReport(input: GetAffiliateReportInput): Promise<AffiliateReport> {
  try {
    // 1. Get affiliate basic information
    const affiliateResults = await db.select()
      .from(affiliatesTable)
      .where(eq(affiliatesTable.id, input.affiliate_id))
      .execute();

    if (affiliateResults.length === 0) {
      throw new Error('Affiliate not found');
    }

    const affiliate = {
      ...affiliateResults[0],
      commission_rate: parseFloat(affiliateResults[0].commission_rate),
      total_earnings: parseFloat(affiliateResults[0].total_earnings)
    };

    // 2. Get all commission records
    const commissionResults = await db.select()
      .from(commissionsTable)
      .where(eq(commissionsTable.affiliate_id, input.affiliate_id))
      .execute();

    const commissions = commissionResults.map(commission => ({
      ...commission,
      commission_amount: parseFloat(commission.commission_amount)
    }));

    // 3. Calculate total unpaid commissions
    const totalUnpaid = commissions
      .filter(commission => !commission.is_paid)
      .reduce((sum, commission) => sum + commission.commission_amount, 0);

    // 4. Get recent orders that generated commissions (last 10)
    const orderResults = await db.select()
      .from(ordersTable)
      .where(eq(ordersTable.affiliate_id, input.affiliate_id))
      .limit(10)
      .execute();
    
    const recentOrders = orderResults.map(order => ({
      ...order,
      total_amount: parseFloat(order.total_amount)
    }));

    return {
      affiliate,
      commissions,
      total_unpaid: totalUnpaid,
      recent_orders: recentOrders
    };
  } catch (error) {
    console.error('Get affiliate report failed:', error);
    throw error;
  }
}

export async function getAllAffiliates(): Promise<Affiliate[]> {
  try {
    const results = await db.select()
      .from(affiliatesTable)
      .execute();

    // Convert numeric fields back to numbers
    return results.map(affiliate => ({
      ...affiliate,
      commission_rate: parseFloat(affiliate.commission_rate),
      total_earnings: parseFloat(affiliate.total_earnings)
    }));
  } catch (error) {
    console.error('Get all affiliates failed:', error);
    throw error;
  }
}

export async function processCommission(orderId: number, affiliateId: number, orderTotal: number): Promise<boolean> {
  try {
    // 1. Get affiliate commission rate
    const affiliateResults = await db.select()
      .from(affiliatesTable)
      .where(and(
        eq(affiliatesTable.id, affiliateId),
        eq(affiliatesTable.is_active, true)
      ))
      .execute();

    if (affiliateResults.length === 0) {
      throw new Error('Active affiliate not found');
    }

    const affiliate = affiliateResults[0];
    const commissionRate = parseFloat(affiliate.commission_rate);

    // 2. Calculate commission amount
    const commissionAmount = orderTotal * commissionRate;

    // 3. Create commission record
    await db.insert(commissionsTable)
      .values({
        affiliate_id: affiliateId,
        order_id: orderId,
        commission_amount: commissionAmount.toString(), // Convert to string for numeric column
        is_paid: false
      })
      .execute();

    // 4. Update affiliate total earnings
    const newTotalEarnings = parseFloat(affiliate.total_earnings) + commissionAmount;
    
    await db.update(affiliatesTable)
      .set({
        total_earnings: newTotalEarnings.toString(),
        updated_at: new Date()
      })
      .where(eq(affiliatesTable.id, affiliateId))
      .execute();

    return true;
  } catch (error) {
    console.error('Process commission failed:', error);
    throw error;
  }
}