import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { resetDB, createDB } from '../helpers';
import { db } from '../db';
import { 
  usersTable, 
  productsTable, 
  affiliatesTable, 
  ordersTable, 
  orderItemsTable,
  cartItemsTable,
  commissionsTable
} from '../db/schema';
import { 
  type CreateOrderInput, 
  type UpdateOrderStatusInput, 
  type GetUserOrdersInput 
} from '../schema';
import { 
  createOrder, 
  getUserOrders, 
  getOrderById, 
  updateOrderStatus, 
  getAllOrders 
} from '../handlers/orders';
import { eq, and } from 'drizzle-orm';

// Test data
const testUser = {
  email: 'test@example.com',
  password_hash: 'hashedpassword',
  first_name: 'Test',
  last_name: 'User',
  role: 'customer' as const
};

const testProduct1 = {
  name: 'Test Product 1',
  description: 'A test product',
  price: '29.99',
  category: 'clothing' as const,
  stock_quantity: 10,
  is_active: true
};

const testProduct2 = {
  name: 'Test Product 2',
  description: 'Another test product',
  price: '49.99',
  category: 'shoes' as const,
  stock_quantity: 5,
  is_active: true
};

const testAffiliate = {
  user_id: 0, // Will be set in beforeEach
  affiliate_code: 'TEST123',
  commission_rate: '0.1000',
  total_earnings: '0.00',
  is_active: true
};

describe('Order Handlers', () => {
  let userId: number;
  let product1Id: number;
  let product2Id: number;
  let affiliateId: number;

  beforeEach(async () => {
    await createDB();

    // Create test user
    const userResult = await db.insert(usersTable)
      .values(testUser)
      .returning()
      .execute();
    userId = userResult[0].id;

    // Create test products
    const product1Result = await db.insert(productsTable)
      .values(testProduct1)
      .returning()
      .execute();
    product1Id = product1Result[0].id;

    const product2Result = await db.insert(productsTable)
      .values(testProduct2)
      .returning()
      .execute();
    product2Id = product2Result[0].id;

    // Create test affiliate
    const affiliateResult = await db.insert(affiliatesTable)
      .values({
        ...testAffiliate,
        user_id: userId
      })
      .returning()
      .execute();
    affiliateId = affiliateResult[0].id;
  });

  afterEach(resetDB);

  describe('createOrder', () => {
    it('should create an order without affiliate', async () => {
      const input: CreateOrderInput = {
        user_id: userId,
        shipping_address: '123 Test Street, Test City, TC 12345',
        items: [
          { product_id: product1Id, quantity: 2 },
          { product_id: product2Id, quantity: 1 }
        ]
      };

      const result = await createOrder(input);

      // Verify order details
      expect(result.user_id).toEqual(userId);
      expect(result.affiliate_id).toBeNull();
      expect(result.total_amount).toEqual(109.97); // (29.99 * 2) + 49.99
      expect(result.status).toEqual('pending');
      expect(result.shipping_address).toEqual(input.shipping_address);
      expect(result.id).toBeDefined();
      expect(result.created_at).toBeInstanceOf(Date);
      expect(result.updated_at).toBeInstanceOf(Date);

      // Verify order items
      expect(result.items).toHaveLength(2);
      expect(result.items[0].product_id).toEqual(product1Id);
      expect(result.items[0].quantity).toEqual(2);
      expect(result.items[0].price).toEqual(29.99);
      expect(result.items[0].product_name).toEqual('Test Product 1');
      expect(result.items[1].product_id).toEqual(product2Id);
      expect(result.items[1].quantity).toEqual(1);
      expect(result.items[1].price).toEqual(49.99);
      expect(result.items[1].product_name).toEqual('Test Product 2');

      // Verify database state
      const orders = await db.select()
        .from(ordersTable)
        .where(eq(ordersTable.id, result.id))
        .execute();
      expect(orders).toHaveLength(1);
      expect(parseFloat(orders[0].total_amount)).toEqual(109.97);

      // Verify stock was updated
      const products = await db.select()
        .from(productsTable)
        .execute();
      const product1 = products.find(p => p.id === product1Id);
      const product2 = products.find(p => p.id === product2Id);
      expect(product1!.stock_quantity).toEqual(8); // 10 - 2
      expect(product2!.stock_quantity).toEqual(4); // 5 - 1
    });

    it('should create an order with affiliate and commission', async () => {
      const input: CreateOrderInput = {
        user_id: userId,
        affiliate_code: 'TEST123',
        shipping_address: '123 Test Street, Test City, TC 12345',
        items: [
          { product_id: product1Id, quantity: 1 }
        ]
      };

      const result = await createOrder(input);

      // Verify affiliate was set
      expect(result.affiliate_id).toEqual(affiliateId);
      expect(result.total_amount).toEqual(29.99);

      // Verify commission was created
      const commissions = await db.select()
        .from(commissionsTable)
        .where(eq(commissionsTable.order_id, result.id))
        .execute();
      expect(commissions).toHaveLength(1);
      expect(parseFloat(commissions[0].commission_amount)).toEqual(3.00); // 29.99 * 0.1 rounded
      expect(commissions[0].is_paid).toBe(false);

      // Verify affiliate total earnings updated
      const affiliate = await db.select()
        .from(affiliatesTable)
        .where(eq(affiliatesTable.id, affiliateId))
        .execute();
      expect(parseFloat(affiliate[0].total_earnings)).toEqual(3.00);
    });

    it('should clear user cart after order creation', async () => {
      // Add items to cart first
      await db.insert(cartItemsTable)
        .values([
          { user_id: userId, product_id: product1Id, quantity: 1 },
          { user_id: userId, product_id: product2Id, quantity: 2 }
        ])
        .execute();

      const input: CreateOrderInput = {
        user_id: userId,
        shipping_address: '123 Test Street, Test City, TC 12345',
        items: [
          { product_id: product1Id, quantity: 1 }
        ]
      };

      await createOrder(input);

      // Verify cart was cleared
      const cartItems = await db.select()
        .from(cartItemsTable)
        .where(eq(cartItemsTable.user_id, userId))
        .execute();
      expect(cartItems).toHaveLength(0);
    });

    it('should throw error for non-existent user', async () => {
      const input: CreateOrderInput = {
        user_id: 99999,
        shipping_address: '123 Test Street',
        items: [
          { product_id: product1Id, quantity: 1 }
        ]
      };

      await expect(createOrder(input)).rejects.toThrow(/User not found/i);
    });

    it('should throw error for non-existent product', async () => {
      const input: CreateOrderInput = {
        user_id: userId,
        shipping_address: '123 Test Street',
        items: [
          { product_id: 99999, quantity: 1 }
        ]
      };

      await expect(createOrder(input)).rejects.toThrow(/Product with ID 99999 not found/i);
    });

    it('should throw error for insufficient stock', async () => {
      const input: CreateOrderInput = {
        user_id: userId,
        shipping_address: '123 Test Street',
        items: [
          { product_id: product1Id, quantity: 15 } // Only 10 in stock
        ]
      };

      await expect(createOrder(input)).rejects.toThrow(/Insufficient stock/i);
    });

    it('should handle inactive affiliate code gracefully', async () => {
      // Deactivate affiliate
      await db.update(affiliatesTable)
        .set({ is_active: false })
        .where(eq(affiliatesTable.id, affiliateId))
        .execute();

      const input: CreateOrderInput = {
        user_id: userId,
        affiliate_code: 'TEST123',
        shipping_address: '123 Test Street',
        items: [
          { product_id: product1Id, quantity: 1 }
        ]
      };

      const result = await createOrder(input);

      // Order should be created but without affiliate
      expect(result.affiliate_id).toBeNull();
      expect(result.total_amount).toEqual(29.99);

      // No commission should be created
      const commissions = await db.select()
        .from(commissionsTable)
        .where(eq(commissionsTable.order_id, result.id))
        .execute();
      expect(commissions).toHaveLength(0);
    });
  });

  describe('getUserOrders', () => {
    it('should return user orders with items', async () => {
      // Create test orders
      const order1 = await db.insert(ordersTable)
        .values({
          user_id: userId,
          affiliate_id: null,
          total_amount: '29.99',
          status: 'pending',
          shipping_address: '123 Test Street'
        })
        .returning()
        .execute();

      const order2 = await db.insert(ordersTable)
        .values({
          user_id: userId,
          affiliate_id: affiliateId,
          total_amount: '79.98',
          status: 'shipped',
          shipping_address: '456 Test Avenue'
        })
        .returning()
        .execute();

      // Create order items
      await db.insert(orderItemsTable)
        .values([
          { order_id: order1[0].id, product_id: product1Id, quantity: 1, price: '29.99' },
          { order_id: order2[0].id, product_id: product1Id, quantity: 2, price: '29.99' },
          { order_id: order2[0].id, product_id: product2Id, quantity: 1, price: '19.99' }
        ])
        .execute();

      const input: GetUserOrdersInput = { user_id: userId };
      const result = await getUserOrders(input);

      expect(result).toHaveLength(2);
      
      // Orders should be sorted by created_at desc (newest first)
      expect(result[0].id).toEqual(order2[0].id);
      expect(result[0].total_amount).toEqual(79.98);
      expect(result[0].status).toEqual('shipped');
      expect(result[0].items).toHaveLength(2);

      expect(result[1].id).toEqual(order1[0].id);
      expect(result[1].total_amount).toEqual(29.99);
      expect(result[1].status).toEqual('pending');
      expect(result[1].items).toHaveLength(1);
    });

    it('should return empty array for user with no orders', async () => {
      const input: GetUserOrdersInput = { user_id: userId };
      const result = await getUserOrders(input);

      expect(result).toHaveLength(0);
    });
  });

  describe('getOrderById', () => {
    it('should return order with items', async () => {
      // Create test order
      const orderResult = await db.insert(ordersTable)
        .values({
          user_id: userId,
          affiliate_id: affiliateId,
          total_amount: '59.98',
          status: 'processing',
          shipping_address: '789 Test Boulevard'
        })
        .returning()
        .execute();

      const orderId = orderResult[0].id;

      // Create order items
      await db.insert(orderItemsTable)
        .values([
          { order_id: orderId, product_id: product1Id, quantity: 2, price: '29.99' }
        ])
        .execute();

      const result = await getOrderById(orderId);

      expect(result).toBeDefined();
      expect(result!.id).toEqual(orderId);
      expect(result!.user_id).toEqual(userId);
      expect(result!.affiliate_id).toEqual(affiliateId);
      expect(result!.total_amount).toEqual(59.98);
      expect(result!.status).toEqual('processing');
      expect(result!.items).toHaveLength(1);
      expect(result!.items[0].product_id).toEqual(product1Id);
      expect(result!.items[0].product_name).toEqual('Test Product 1');
      expect(result!.items[0].quantity).toEqual(2);
      expect(result!.items[0].price).toEqual(29.99);
    });

    it('should return null for non-existent order', async () => {
      const result = await getOrderById(99999);
      expect(result).toBeNull();
    });
  });

  describe('updateOrderStatus', () => {
    it('should update order status', async () => {
      // Create test order
      const orderResult = await db.insert(ordersTable)
        .values({
          user_id: userId,
          affiliate_id: null,
          total_amount: '29.99',
          status: 'pending',
          shipping_address: '123 Test Street'
        })
        .returning()
        .execute();

      const orderId = orderResult[0].id;

      const input: UpdateOrderStatusInput = {
        id: orderId,
        status: 'shipped'
      };

      const result = await updateOrderStatus(input);

      expect(result.id).toEqual(orderId);
      expect(result.status).toEqual('shipped');
      expect(result.updated_at).toBeInstanceOf(Date);
      expect(result.total_amount).toEqual(29.99);

      // Verify database was updated
      const orders = await db.select()
        .from(ordersTable)
        .where(eq(ordersTable.id, orderId))
        .execute();
      expect(orders[0].status).toEqual('shipped');
    });

    it('should throw error for non-existent order', async () => {
      const input: UpdateOrderStatusInput = {
        id: 99999,
        status: 'shipped'
      };

      await expect(updateOrderStatus(input)).rejects.toThrow(/Order not found/i);
    });
  });

  describe('getAllOrders', () => {
    it('should return all orders with items', async () => {
      // Create test orders for different users
      const user2Result = await db.insert(usersTable)
        .values({
          ...testUser,
          email: 'user2@example.com'
        })
        .returning()
        .execute();
      const user2Id = user2Result[0].id;

      const order1 = await db.insert(ordersTable)
        .values({
          user_id: userId,
          affiliate_id: null,
          total_amount: '29.99',
          status: 'pending',
          shipping_address: '123 Test Street'
        })
        .returning()
        .execute();

      const order2 = await db.insert(ordersTable)
        .values({
          user_id: user2Id,
          affiliate_id: affiliateId,
          total_amount: '49.99',
          status: 'shipped',
          shipping_address: '456 Test Avenue'
        })
        .returning()
        .execute();

      // Create order items
      await db.insert(orderItemsTable)
        .values([
          { order_id: order1[0].id, product_id: product1Id, quantity: 1, price: '29.99' },
          { order_id: order2[0].id, product_id: product2Id, quantity: 1, price: '49.99' }
        ])
        .execute();

      const result = await getAllOrders();

      expect(result).toHaveLength(2);
      
      // Orders should be sorted by created_at desc (newest first)
      expect(result[0].id).toEqual(order2[0].id);
      expect(result[0].user_id).toEqual(user2Id);
      expect(result[0].total_amount).toEqual(49.99);
      expect(result[0].items).toHaveLength(1);

      expect(result[1].id).toEqual(order1[0].id);
      expect(result[1].user_id).toEqual(userId);
      expect(result[1].total_amount).toEqual(29.99);
      expect(result[1].items).toHaveLength(1);
    });

    it('should return empty array when no orders exist', async () => {
      const result = await getAllOrders();
      expect(result).toHaveLength(0);
    });
  });
});