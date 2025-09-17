import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { resetDB, createDB } from '../helpers';
import { db } from '../db';
import { usersTable, affiliatesTable, ordersTable, commissionsTable } from '../db/schema';
import { eq } from 'drizzle-orm';
import {
  getCommissionsByAffiliate,
  markCommissionAsPaid,
  getUnpaidCommissions,
  getCommissionById,
  getTotalCommissionsForAffiliate
} from '../handlers/commissions';

describe('Commission Handlers', () => {
  beforeEach(createDB);
  afterEach(resetDB);

  // Setup test data
  const setupTestData = async () => {
    // Create test user
    const [user] = await db.insert(usersTable).values({
      email: 'affiliate@test.com',
      password_hash: 'hashed_password',
      first_name: 'Test',
      last_name: 'Affiliate',
      role: 'affiliate'
    }).returning().execute();

    // Create test affiliate
    const [affiliate] = await db.insert(affiliatesTable).values({
      user_id: user.id,
      affiliate_code: 'TEST123',
      commission_rate: '0.1000'
    }).returning().execute();

    // Create test customer
    const [customer] = await db.insert(usersTable).values({
      email: 'customer@test.com',
      password_hash: 'hashed_password',
      first_name: 'Test',
      last_name: 'Customer',
      role: 'customer'
    }).returning().execute();

    // Create test order
    const [order] = await db.insert(ordersTable).values({
      user_id: customer.id,
      affiliate_id: affiliate.id,
      total_amount: '100.00',
      shipping_address: '123 Test St, Test City, TC 12345'
    }).returning().execute();

    return { user, affiliate, customer, order };
  };

  describe('getCommissionsByAffiliate', () => {
    it('should return commissions for a specific affiliate ordered by newest first', async () => {
      const { affiliate, order } = await setupTestData();

      // Create multiple commissions with different dates
      const [commission1] = await db.insert(commissionsTable).values({
        affiliate_id: affiliate.id,
        order_id: order.id,
        commission_amount: '10.00',
        is_paid: false
      }).returning().execute();

      // Wait a bit to ensure different timestamps
      await new Promise(resolve => setTimeout(resolve, 10));

      const [commission2] = await db.insert(commissionsTable).values({
        affiliate_id: affiliate.id,
        order_id: order.id,
        commission_amount: '15.00',
        is_paid: true
      }).returning().execute();

      const results = await getCommissionsByAffiliate(affiliate.id);

      expect(results).toHaveLength(2);
      expect(results[0].id).toBe(commission2.id); // Newer commission first
      expect(results[0].commission_amount).toBe(15.00);
      expect(typeof results[0].commission_amount).toBe('number');
      expect(results[0].is_paid).toBe(true);
      
      expect(results[1].id).toBe(commission1.id);
      expect(results[1].commission_amount).toBe(10.00);
      expect(results[1].is_paid).toBe(false);
    });

    it('should return empty array when affiliate has no commissions', async () => {
      const { affiliate } = await setupTestData();

      const results = await getCommissionsByAffiliate(affiliate.id);

      expect(results).toHaveLength(0);
    });

    it('should only return commissions for the specified affiliate', async () => {
      const { affiliate, order } = await setupTestData();

      // Create another affiliate
      const [user2] = await db.insert(usersTable).values({
        email: 'affiliate2@test.com',
        password_hash: 'hashed_password',
        first_name: 'Test2',
        last_name: 'Affiliate2',
        role: 'affiliate'
      }).returning().execute();

      const [affiliate2] = await db.insert(affiliatesTable).values({
        user_id: user2.id,
        affiliate_code: 'TEST456',
        commission_rate: '0.1000'
      }).returning().execute();

      // Create commissions for both affiliates
      await db.insert(commissionsTable).values([
        {
          affiliate_id: affiliate.id,
          order_id: order.id,
          commission_amount: '10.00',
          is_paid: false
        },
        {
          affiliate_id: affiliate2.id,
          order_id: order.id,
          commission_amount: '15.00',
          is_paid: false
        }
      ]).execute();

      const results = await getCommissionsByAffiliate(affiliate.id);

      expect(results).toHaveLength(1);
      expect(results[0].affiliate_id).toBe(affiliate.id);
      expect(results[0].commission_amount).toBe(10.00);
    });
  });

  describe('markCommissionAsPaid', () => {
    it('should mark a commission as paid and update timestamp', async () => {
      const { affiliate, order } = await setupTestData();

      const [commission] = await db.insert(commissionsTable).values({
        affiliate_id: affiliate.id,
        order_id: order.id,
        commission_amount: '10.00',
        is_paid: false
      }).returning().execute();

      const result = await markCommissionAsPaid(commission.id);

      expect(result.id).toBe(commission.id);
      expect(result.is_paid).toBe(true);
      expect(result.commission_amount).toBe(10.00);
      expect(typeof result.commission_amount).toBe('number');
      expect(result.updated_at).toBeInstanceOf(Date);
      expect(result.updated_at.getTime()).toBeGreaterThan(commission.updated_at.getTime());

      // Verify in database
      const [dbCommission] = await db.select()
        .from(commissionsTable)
        .where(eq(commissionsTable.id, commission.id))
        .execute();

      expect(dbCommission.is_paid).toBe(true);
    });

    it('should throw error when commission not found', async () => {
      await expect(markCommissionAsPaid(999)).rejects.toThrow(/Commission with id 999 not found/);
    });
  });

  describe('getUnpaidCommissions', () => {
    it('should return only unpaid commissions ordered by newest first', async () => {
      const { affiliate, order } = await setupTestData();

      // Create paid and unpaid commissions
      const [paidCommission] = await db.insert(commissionsTable).values({
        affiliate_id: affiliate.id,
        order_id: order.id,
        commission_amount: '10.00',
        is_paid: true
      }).returning().execute();

      await new Promise(resolve => setTimeout(resolve, 10));

      const [unpaidCommission1] = await db.insert(commissionsTable).values({
        affiliate_id: affiliate.id,
        order_id: order.id,
        commission_amount: '15.00',
        is_paid: false
      }).returning().execute();

      await new Promise(resolve => setTimeout(resolve, 10));

      const [unpaidCommission2] = await db.insert(commissionsTable).values({
        affiliate_id: affiliate.id,
        order_id: order.id,
        commission_amount: '20.00',
        is_paid: false
      }).returning().execute();

      const results = await getUnpaidCommissions();

      expect(results).toHaveLength(2);
      expect(results[0].id).toBe(unpaidCommission2.id); // Newer unpaid commission first
      expect(results[0].commission_amount).toBe(20.00);
      expect(results[0].is_paid).toBe(false);
      
      expect(results[1].id).toBe(unpaidCommission1.id);
      expect(results[1].commission_amount).toBe(15.00);
      expect(results[1].is_paid).toBe(false);

      // Verify paid commission is not included
      expect(results.find(c => c.id === paidCommission.id)).toBeUndefined();
    });

    it('should return empty array when no unpaid commissions exist', async () => {
      const { affiliate, order } = await setupTestData();

      // Create only paid commission
      await db.insert(commissionsTable).values({
        affiliate_id: affiliate.id,
        order_id: order.id,
        commission_amount: '10.00',
        is_paid: true
      }).execute();

      const results = await getUnpaidCommissions();

      expect(results).toHaveLength(0);
    });
  });

  describe('getCommissionById', () => {
    it('should return commission when found', async () => {
      const { affiliate, order } = await setupTestData();

      const [commission] = await db.insert(commissionsTable).values({
        affiliate_id: affiliate.id,
        order_id: order.id,
        commission_amount: '10.00',
        is_paid: false
      }).returning().execute();

      const result = await getCommissionById(commission.id);

      expect(result).not.toBeNull();
      expect(result!.id).toBe(commission.id);
      expect(result!.affiliate_id).toBe(affiliate.id);
      expect(result!.order_id).toBe(order.id);
      expect(result!.commission_amount).toBe(10.00);
      expect(typeof result!.commission_amount).toBe('number');
      expect(result!.is_paid).toBe(false);
      expect(result!.created_at).toBeInstanceOf(Date);
      expect(result!.updated_at).toBeInstanceOf(Date);
    });

    it('should return null when commission not found', async () => {
      const result = await getCommissionById(999);

      expect(result).toBeNull();
    });
  });

  describe('getTotalCommissionsForAffiliate', () => {
    it('should calculate correct totals for affiliate with mixed paid/unpaid commissions', async () => {
      const { affiliate, order } = await setupTestData();

      // Create multiple commissions with different payment status
      await db.insert(commissionsTable).values([
        {
          affiliate_id: affiliate.id,
          order_id: order.id,
          commission_amount: '10.00',
          is_paid: true
        },
        {
          affiliate_id: affiliate.id,
          order_id: order.id,
          commission_amount: '15.00',
          is_paid: false
        },
        {
          affiliate_id: affiliate.id,
          order_id: order.id,
          commission_amount: '20.00',
          is_paid: false
        },
        {
          affiliate_id: affiliate.id,
          order_id: order.id,
          commission_amount: '5.00',
          is_paid: true
        }
      ]).execute();

      const result = await getTotalCommissionsForAffiliate(affiliate.id);

      expect(result.total).toBe(50.00); // 10 + 15 + 20 + 5
      expect(result.unpaid).toBe(35.00); // 15 + 20
    });

    it('should return zeros when affiliate has no commissions', async () => {
      const { affiliate } = await setupTestData();

      const result = await getTotalCommissionsForAffiliate(affiliate.id);

      expect(result.total).toBe(0);
      expect(result.unpaid).toBe(0);
    });

    it('should return correct totals when all commissions are paid', async () => {
      const { affiliate, order } = await setupTestData();

      await db.insert(commissionsTable).values([
        {
          affiliate_id: affiliate.id,
          order_id: order.id,
          commission_amount: '10.00',
          is_paid: true
        },
        {
          affiliate_id: affiliate.id,
          order_id: order.id,
          commission_amount: '15.00',
          is_paid: true
        }
      ]).execute();

      const result = await getTotalCommissionsForAffiliate(affiliate.id);

      expect(result.total).toBe(25.00);
      expect(result.unpaid).toBe(0);
    });

    it('should only include commissions for the specified affiliate', async () => {
      const { affiliate, order } = await setupTestData();

      // Create another affiliate
      const [user2] = await db.insert(usersTable).values({
        email: 'affiliate2@test.com',
        password_hash: 'hashed_password',
        first_name: 'Test2',
        last_name: 'Affiliate2',
        role: 'affiliate'
      }).returning().execute();

      const [affiliate2] = await db.insert(affiliatesTable).values({
        user_id: user2.id,
        affiliate_code: 'TEST456',
        commission_rate: '0.1000'
      }).returning().execute();

      // Create commissions for both affiliates
      await db.insert(commissionsTable).values([
        {
          affiliate_id: affiliate.id,
          order_id: order.id,
          commission_amount: '10.00',
          is_paid: false
        },
        {
          affiliate_id: affiliate2.id,
          order_id: order.id,
          commission_amount: '50.00',
          is_paid: false
        }
      ]).execute();

      const result = await getTotalCommissionsForAffiliate(affiliate.id);

      expect(result.total).toBe(10.00);
      expect(result.unpaid).toBe(10.00);
    });
  });
});