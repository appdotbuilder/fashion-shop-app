import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { resetDB, createDB } from '../helpers';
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
  type GetAffiliateReportInput 
} from '../schema';
import { 
  createAffiliate,
  getAffiliateByCode,
  getAffiliateByUserId,
  updateAffiliate,
  getAffiliateReport,
  getAllAffiliates,
  processCommission
} from '../handlers/affiliates';
import { eq } from 'drizzle-orm';

// Test data
const testUser = {
  email: 'affiliate@test.com',
  password_hash: 'hashedpassword',
  first_name: 'John',
  last_name: 'Affiliate',
  role: 'customer' as const
};

const adminUser = {
  email: 'admin@test.com',
  password_hash: 'hashedpassword',
  first_name: 'Admin',
  last_name: 'User',
  role: 'admin' as const
};

describe('createAffiliate', () => {
  beforeEach(createDB);
  afterEach(resetDB);

  it('should create an affiliate account for existing user', async () => {
    // Create test user
    const userResult = await db.insert(usersTable)
      .values(testUser)
      .returning()
      .execute();
    const userId = userResult[0].id;

    const input: CreateAffiliateInput = {
      user_id: userId,
      commission_rate: 0.15
    };

    const result = await createAffiliate(input);

    // Verify affiliate creation
    expect(result.user_id).toBe(userId);
    expect(result.commission_rate).toBe(0.15);
    expect(result.total_earnings).toBe(0);
    expect(result.is_active).toBe(true);
    expect(result.affiliate_code).toBeDefined();
    expect(result.affiliate_code.startsWith('AFF')).toBe(true);
    expect(result.id).toBeDefined();
    expect(result.created_at).toBeInstanceOf(Date);
    expect(result.updated_at).toBeInstanceOf(Date);
  });

  it('should update user role to affiliate when role is customer', async () => {
    // Create test user
    const userResult = await db.insert(usersTable)
      .values(testUser)
      .returning()
      .execute();
    const userId = userResult[0].id;

    const input: CreateAffiliateInput = {
      user_id: userId,
      commission_rate: 0.10
    };

    await createAffiliate(input);

    // Verify user role was updated
    const updatedUser = await db.select()
      .from(usersTable)
      .where(eq(usersTable.id, userId))
      .execute();

    expect(updatedUser[0].role).toBe('affiliate');
  });

  it('should not update user role when user is already admin', async () => {
    // Create admin user
    const userResult = await db.insert(usersTable)
      .values(adminUser)
      .returning()
      .execute();
    const userId = userResult[0].id;

    const input: CreateAffiliateInput = {
      user_id: userId,
      commission_rate: 0.20
    };

    await createAffiliate(input);

    // Verify user role remains admin
    const updatedUser = await db.select()
      .from(usersTable)
      .where(eq(usersTable.id, userId))
      .execute();

    expect(updatedUser[0].role).toBe('admin');
  });

  it('should throw error for non-existent user', async () => {
    const input: CreateAffiliateInput = {
      user_id: 999,
      commission_rate: 0.10
    };

    expect(createAffiliate(input)).rejects.toThrow(/user not found/i);
  });

  it('should throw error when user already has affiliate account', async () => {
    // Create user and affiliate
    const userResult = await db.insert(usersTable)
      .values(testUser)
      .returning()
      .execute();
    const userId = userResult[0].id;

    await db.insert(affiliatesTable)
      .values({
        user_id: userId,
        affiliate_code: 'EXISTING123',
        commission_rate: '0.05'
      })
      .execute();

    const input: CreateAffiliateInput = {
      user_id: userId,
      commission_rate: 0.10
    };

    expect(createAffiliate(input)).rejects.toThrow(/already has an affiliate account/i);
  });

  it('should generate unique affiliate codes', async () => {
    // Create two users
    const user1Result = await db.insert(usersTable)
      .values(testUser)
      .returning()
      .execute();
    
    const user2Result = await db.insert(usersTable)
      .values({
        ...testUser,
        email: 'affiliate2@test.com'
      })
      .returning()
      .execute();

    const input1: CreateAffiliateInput = {
      user_id: user1Result[0].id,
      commission_rate: 0.10
    };

    const input2: CreateAffiliateInput = {
      user_id: user2Result[0].id,
      commission_rate: 0.12
    };

    const affiliate1 = await createAffiliate(input1);
    const affiliate2 = await createAffiliate(input2);

    expect(affiliate1.affiliate_code).not.toBe(affiliate2.affiliate_code);
    expect(affiliate1.affiliate_code).toBeDefined();
    expect(affiliate2.affiliate_code).toBeDefined();
  });
});

describe('getAffiliateByCode', () => {
  beforeEach(createDB);
  afterEach(resetDB);

  it('should return affiliate for valid active code', async () => {
    // Create user and affiliate
    const userResult = await db.insert(usersTable)
      .values(testUser)
      .returning()
      .execute();

    const affiliateResult = await db.insert(affiliatesTable)
      .values({
        user_id: userResult[0].id,
        affiliate_code: 'TESTCODE123',
        commission_rate: '0.15',
        is_active: true
      })
      .returning()
      .execute();

    const result = await getAffiliateByCode('TESTCODE123');

    expect(result).toBeDefined();
    expect(result!.affiliate_code).toBe('TESTCODE123');
    expect(result!.commission_rate).toBe(0.15);
    expect(result!.is_active).toBe(true);
    expect(typeof result!.commission_rate).toBe('number');
    expect(typeof result!.total_earnings).toBe('number');
  });

  it('should return null for inactive affiliate code', async () => {
    // Create user and inactive affiliate
    const userResult = await db.insert(usersTable)
      .values(testUser)
      .returning()
      .execute();

    await db.insert(affiliatesTable)
      .values({
        user_id: userResult[0].id,
        affiliate_code: 'INACTIVE123',
        commission_rate: '0.10',
        is_active: false
      })
      .execute();

    const result = await getAffiliateByCode('INACTIVE123');

    expect(result).toBeNull();
  });

  it('should return null for non-existent code', async () => {
    const result = await getAffiliateByCode('NONEXISTENT');

    expect(result).toBeNull();
  });
});

describe('getAffiliateByUserId', () => {
  beforeEach(createDB);
  afterEach(resetDB);

  it('should return affiliate for user with affiliate account', async () => {
    // Create user and affiliate
    const userResult = await db.insert(usersTable)
      .values(testUser)
      .returning()
      .execute();
    const userId = userResult[0].id;

    await db.insert(affiliatesTable)
      .values({
        user_id: userId,
        affiliate_code: 'USER123',
        commission_rate: '0.12'
      })
      .execute();

    const result = await getAffiliateByUserId(userId);

    expect(result).toBeDefined();
    expect(result!.user_id).toBe(userId);
    expect(result!.affiliate_code).toBe('USER123');
    expect(result!.commission_rate).toBe(0.12);
    expect(typeof result!.commission_rate).toBe('number');
  });

  it('should return null for user without affiliate account', async () => {
    // Create user without affiliate
    const userResult = await db.insert(usersTable)
      .values(testUser)
      .returning()
      .execute();

    const result = await getAffiliateByUserId(userResult[0].id);

    expect(result).toBeNull();
  });

  it('should return null for non-existent user', async () => {
    const result = await getAffiliateByUserId(999);

    expect(result).toBeNull();
  });
});

describe('updateAffiliate', () => {
  beforeEach(createDB);
  afterEach(resetDB);

  it('should update commission rate', async () => {
    // Create user and affiliate
    const userResult = await db.insert(usersTable)
      .values(testUser)
      .returning()
      .execute();

    const affiliateResult = await db.insert(affiliatesTable)
      .values({
        user_id: userResult[0].id,
        affiliate_code: 'UPDATE123',
        commission_rate: '0.10'
      })
      .returning()
      .execute();
    const affiliateId = affiliateResult[0].id;

    const input: UpdateAffiliateInput = {
      id: affiliateId,
      commission_rate: 0.20
    };

    const result = await updateAffiliate(input);

    expect(result.id).toBe(affiliateId);
    expect(result.commission_rate).toBe(0.20);
    expect(typeof result.commission_rate).toBe('number');
  });

  it('should update active status', async () => {
    // Create user and affiliate
    const userResult = await db.insert(usersTable)
      .values(testUser)
      .returning()
      .execute();

    const affiliateResult = await db.insert(affiliatesTable)
      .values({
        user_id: userResult[0].id,
        affiliate_code: 'ACTIVE123',
        commission_rate: '0.15',
        is_active: true
      })
      .returning()
      .execute();
    const affiliateId = affiliateResult[0].id;

    const input: UpdateAffiliateInput = {
      id: affiliateId,
      is_active: false
    };

    const result = await updateAffiliate(input);

    expect(result.id).toBe(affiliateId);
    expect(result.is_active).toBe(false);
  });

  it('should update both commission rate and active status', async () => {
    // Create user and affiliate
    const userResult = await db.insert(usersTable)
      .values(testUser)
      .returning()
      .execute();

    const affiliateResult = await db.insert(affiliatesTable)
      .values({
        user_id: userResult[0].id,
        affiliate_code: 'BOTH123',
        commission_rate: '0.10',
        is_active: true
      })
      .returning()
      .execute();
    const affiliateId = affiliateResult[0].id;

    const input: UpdateAffiliateInput = {
      id: affiliateId,
      commission_rate: 0.25,
      is_active: false
    };

    const result = await updateAffiliate(input);

    expect(result.commission_rate).toBe(0.25);
    expect(result.is_active).toBe(false);
  });

  it('should throw error for non-existent affiliate', async () => {
    const input: UpdateAffiliateInput = {
      id: 999,
      commission_rate: 0.15
    };

    expect(updateAffiliate(input)).rejects.toThrow(/affiliate not found/i);
  });
});

describe('getAffiliateReport', () => {
  beforeEach(createDB);
  afterEach(resetDB);

  it('should return comprehensive affiliate report', async () => {
    // Create user and affiliate
    const userResult = await db.insert(usersTable)
      .values(testUser)
      .returning()
      .execute();

    const affiliateResult = await db.insert(affiliatesTable)
      .values({
        user_id: userResult[0].id,
        affiliate_code: 'REPORT123',
        commission_rate: '0.15',
        total_earnings: '100.50'
      })
      .returning()
      .execute();
    const affiliateId = affiliateResult[0].id;

    // Create test order
    const orderResult = await db.insert(ordersTable)
      .values({
        user_id: userResult[0].id,
        affiliate_id: affiliateId,
        total_amount: '200.00',
        status: 'delivered',
        shipping_address: '123 Test St'
      })
      .returning()
      .execute();
    const orderId = orderResult[0].id;

    // Create commission records
    await db.insert(commissionsTable)
      .values([
        {
          affiliate_id: affiliateId,
          order_id: orderId,
          commission_amount: '30.00',
          is_paid: false
        },
        {
          affiliate_id: affiliateId,
          order_id: orderId,
          commission_amount: '25.00',
          is_paid: true
        }
      ])
      .execute();

    const input: GetAffiliateReportInput = {
      affiliate_id: affiliateId
    };

    const result = await getAffiliateReport(input);

    // Verify affiliate information
    expect(result.affiliate.id).toBe(affiliateId);
    expect(result.affiliate.commission_rate).toBe(0.15);
    expect(result.affiliate.total_earnings).toBe(100.50);
    expect(typeof result.affiliate.commission_rate).toBe('number');
    expect(typeof result.affiliate.total_earnings).toBe('number');

    // Verify commissions
    expect(result.commissions).toHaveLength(2);
    expect(result.commissions[0].commission_amount).toBe(30.00);
    expect(result.commissions[1].commission_amount).toBe(25.00);
    expect(typeof result.commissions[0].commission_amount).toBe('number');

    // Verify total unpaid (only the first commission)
    expect(result.total_unpaid).toBe(30.00);

    // Verify recent orders
    expect(result.recent_orders).toHaveLength(1);
    expect(result.recent_orders[0].id).toBe(orderId);
    expect(result.recent_orders[0].total_amount).toBe(200.00);
    expect(typeof result.recent_orders[0].total_amount).toBe('number');
  });

  it('should throw error for non-existent affiliate', async () => {
    const input: GetAffiliateReportInput = {
      affiliate_id: 999
    };

    expect(getAffiliateReport(input)).rejects.toThrow(/affiliate not found/i);
  });

  it('should handle affiliate with no commissions or orders', async () => {
    // Create user and affiliate
    const userResult = await db.insert(usersTable)
      .values(testUser)
      .returning()
      .execute();

    const affiliateResult = await db.insert(affiliatesTable)
      .values({
        user_id: userResult[0].id,
        affiliate_code: 'EMPTY123',
        commission_rate: '0.10'
      })
      .returning()
      .execute();
    const affiliateId = affiliateResult[0].id;

    const input: GetAffiliateReportInput = {
      affiliate_id: affiliateId
    };

    const result = await getAffiliateReport(input);

    expect(result.affiliate.id).toBe(affiliateId);
    expect(result.commissions).toHaveLength(0);
    expect(result.total_unpaid).toBe(0);
    expect(result.recent_orders).toHaveLength(0);
  });
});

describe('getAllAffiliates', () => {
  beforeEach(createDB);
  afterEach(resetDB);

  it('should return all affiliate accounts', async () => {
    // Create users
    const user1Result = await db.insert(usersTable)
      .values(testUser)
      .returning()
      .execute();

    const user2Result = await db.insert(usersTable)
      .values({
        ...testUser,
        email: 'affiliate2@test.com'
      })
      .returning()
      .execute();

    // Create affiliates
    await db.insert(affiliatesTable)
      .values([
        {
          user_id: user1Result[0].id,
          affiliate_code: 'ALL1',
          commission_rate: '0.10'
        },
        {
          user_id: user2Result[0].id,
          affiliate_code: 'ALL2',
          commission_rate: '0.15',
          is_active: false
        }
      ])
      .execute();

    const result = await getAllAffiliates();

    expect(result).toHaveLength(2);
    expect(result[0].affiliate_code).toBe('ALL1');
    expect(result[1].affiliate_code).toBe('ALL2');
    expect(result[0].commission_rate).toBe(0.10);
    expect(result[1].commission_rate).toBe(0.15);
    expect(typeof result[0].commission_rate).toBe('number');
    expect(typeof result[0].total_earnings).toBe('number');
  });

  it('should return empty array when no affiliates exist', async () => {
    const result = await getAllAffiliates();

    expect(result).toHaveLength(0);
  });
});

describe('processCommission', () => {
  beforeEach(createDB);
  afterEach(resetDB);

  it('should create commission record and update affiliate earnings', async () => {
    // Create user and affiliate
    const userResult = await db.insert(usersTable)
      .values(testUser)
      .returning()
      .execute();

    const affiliateResult = await db.insert(affiliatesTable)
      .values({
        user_id: userResult[0].id,
        affiliate_code: 'COMM123',
        commission_rate: '0.10',
        total_earnings: '50.00'
      })
      .returning()
      .execute();
    const affiliateId = affiliateResult[0].id;

    // Create order
    const orderResult = await db.insert(ordersTable)
      .values({
        user_id: userResult[0].id,
        total_amount: '200.00',
        status: 'delivered',
        shipping_address: '123 Test St'
      })
      .returning()
      .execute();
    const orderId = orderResult[0].id;

    const result = await processCommission(orderId, affiliateId, 200.00);

    expect(result).toBe(true);

    // Verify commission record was created
    const commissions = await db.select()
      .from(commissionsTable)
      .where(eq(commissionsTable.order_id, orderId))
      .execute();

    expect(commissions).toHaveLength(1);
    expect(parseFloat(commissions[0].commission_amount)).toBe(20.00); // 10% of 200
    expect(commissions[0].is_paid).toBe(false);

    // Verify affiliate earnings were updated
    const updatedAffiliate = await db.select()
      .from(affiliatesTable)
      .where(eq(affiliatesTable.id, affiliateId))
      .execute();

    expect(parseFloat(updatedAffiliate[0].total_earnings)).toBe(70.00); // 50 + 20
  });

  it('should throw error for non-existent affiliate', async () => {
    // Create a valid order first
    const userResult = await db.insert(usersTable)
      .values(testUser)
      .returning()
      .execute();

    const orderResult = await db.insert(ordersTable)
      .values({
        user_id: userResult[0].id,
        total_amount: '100.00',
        status: 'delivered',
        shipping_address: '123 Test St'
      })
      .returning()
      .execute();

    expect(processCommission(orderResult[0].id, 999, 100.00)).rejects.toThrow(/active affiliate not found/i);
  });

  it('should throw error for inactive affiliate', async () => {
    // Create user and inactive affiliate
    const userResult = await db.insert(usersTable)
      .values(testUser)
      .returning()
      .execute();

    const affiliateResult = await db.insert(affiliatesTable)
      .values({
        user_id: userResult[0].id,
        affiliate_code: 'INACTIVE123',
        commission_rate: '0.10',
        is_active: false
      })
      .returning()
      .execute();

    // Create a valid order first
    const orderResult = await db.insert(ordersTable)
      .values({
        user_id: userResult[0].id,
        total_amount: '100.00',
        status: 'delivered',
        shipping_address: '123 Test St'
      })
      .returning()
      .execute();

    expect(processCommission(orderResult[0].id, affiliateResult[0].id, 100.00)).rejects.toThrow(/active affiliate not found/i);
  });

  it('should calculate correct commission amounts', async () => {
    // Create user and affiliate with 15% commission
    const userResult = await db.insert(usersTable)
      .values(testUser)
      .returning()
      .execute();

    const affiliateResult = await db.insert(affiliatesTable)
      .values({
        user_id: userResult[0].id,
        affiliate_code: 'CALC123',
        commission_rate: '0.15',
        total_earnings: '0.00'
      })
      .returning()
      .execute();
    const affiliateId = affiliateResult[0].id;

    // Create a valid order first
    const orderResult = await db.insert(ordersTable)
      .values({
        user_id: userResult[0].id,
        total_amount: '150.00',
        status: 'delivered',
        shipping_address: '123 Test St'
      })
      .returning()
      .execute();

    await processCommission(orderResult[0].id, affiliateId, 150.00);

    const commissions = await db.select()
      .from(commissionsTable)
      .where(eq(commissionsTable.affiliate_id, affiliateId))
      .execute();

    expect(parseFloat(commissions[0].commission_amount)).toBe(22.50); // 15% of 150

    const updatedAffiliate = await db.select()
      .from(affiliatesTable)
      .where(eq(affiliatesTable.id, affiliateId))
      .execute();

    expect(parseFloat(updatedAffiliate[0].total_earnings)).toBe(22.50);
  });
});