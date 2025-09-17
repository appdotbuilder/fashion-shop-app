import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { resetDB, createDB } from '../helpers';
import { db } from '../db';
import { usersTable, productsTable, affiliatesTable, ordersTable, orderItemsTable } from '../db/schema';
import { getSalesReport } from '../handlers/admin';
import { eq } from 'drizzle-orm';

// Test data
const testUser1 = {
  email: 'customer1@test.com',
  password_hash: 'hashed_password_1',
  first_name: 'John',
  last_name: 'Doe',
  role: 'customer' as const,
};

const testUser2 = {
  email: 'customer2@test.com', 
  password_hash: 'hashed_password_2',
  first_name: 'Jane',
  last_name: 'Smith',
  role: 'customer' as const,
};

const testAffiliateUser = {
  email: 'affiliate@test.com',
  password_hash: 'hashed_password_3',
  first_name: 'Bob',
  last_name: 'Wilson',
  role: 'affiliate' as const,
};

const testProduct1 = {
  name: 'Test Shirt',
  description: 'A comfortable test shirt',
  price: '29.99',
  category: 'clothing' as const,
  stock_quantity: 100,
  is_active: true,
};

const testProduct2 = {
  name: 'Test Shoes',
  description: 'Comfortable test shoes',
  price: '79.99', 
  category: 'shoes' as const,
  stock_quantity: 50,
  is_active: true,
};

describe('getSalesReport', () => {
  beforeEach(createDB);
  afterEach(resetDB);

  it('should return empty report when no data exists', async () => {
    const result = await getSalesReport();

    expect(result.total_revenue).toBe(0);
    expect(result.total_orders).toBe(0);
    expect(result.total_customers).toBe(0);
    expect(result.total_affiliates).toBe(0);
    expect(result.recent_orders).toHaveLength(0);
  });

  it('should calculate correct totals with sample data', async () => {
    // Create users
    const users = await db.insert(usersTable)
      .values([testUser1, testUser2, testAffiliateUser])
      .returning()
      .execute();

    // Create affiliate
    const affiliates = await db.insert(affiliatesTable)
      .values({
        user_id: users[2].id,
        affiliate_code: 'TEST123',
        commission_rate: '0.1000',
        total_earnings: '0.00',
        is_active: true,
      })
      .returning()
      .execute();

    // Create products
    const products = await db.insert(productsTable)
      .values([testProduct1, testProduct2])
      .returning()
      .execute();

    // Create orders
    const orders = await db.insert(ordersTable)
      .values([
        {
          user_id: users[0].id,
          affiliate_id: affiliates[0].id,
          total_amount: '109.98',
          status: 'delivered',
          shipping_address: '123 Test St, Test City, TC 12345',
        },
        {
          user_id: users[1].id,
          total_amount: '29.99',
          status: 'pending',
          shipping_address: '456 Sample Ave, Sample City, SC 67890',
        }
      ])
      .returning()
      .execute();

    // Create order items
    await db.insert(orderItemsTable)
      .values([
        {
          order_id: orders[0].id,
          product_id: products[0].id,
          quantity: 1,
          price: '29.99',
        },
        {
          order_id: orders[0].id,
          product_id: products[1].id,
          quantity: 1,
          price: '79.99',
        },
        {
          order_id: orders[1].id,
          product_id: products[0].id,
          quantity: 1,
          price: '29.99',
        }
      ])
      .execute();

    const result = await getSalesReport();

    // Verify totals
    expect(result.total_revenue).toBe(139.97);
    expect(result.total_orders).toBe(2);
    expect(result.total_customers).toBe(3); // All users count as customers
    expect(result.total_affiliates).toBe(1);

    // Verify recent orders structure
    expect(result.recent_orders).toHaveLength(2);
    expect(result.recent_orders[0].items).toBeDefined();
    expect(Array.isArray(result.recent_orders[0].items)).toBe(true);

    // Verify order with multiple items
    const orderWithMultipleItems = result.recent_orders.find(o => o.id === orders[0].id);
    expect(orderWithMultipleItems).toBeDefined();
    expect(orderWithMultipleItems!.items).toHaveLength(2);
    expect(orderWithMultipleItems!.total_amount).toBe(109.98);

    // Verify order with single item
    const orderWithSingleItem = result.recent_orders.find(o => o.id === orders[1].id);
    expect(orderWithSingleItem).toBeDefined();
    expect(orderWithSingleItem!.items).toHaveLength(1);
    expect(orderWithSingleItem!.total_amount).toBe(29.99);
  });

  it('should include product details in order items', async () => {
    // Create prerequisite data
    const users = await db.insert(usersTable)
      .values(testUser1)
      .returning()
      .execute();

    const products = await db.insert(productsTable)
      .values(testProduct1)
      .returning()
      .execute();

    const orders = await db.insert(ordersTable)
      .values({
        user_id: users[0].id,
        total_amount: '29.99',
        status: 'delivered',
        shipping_address: '123 Test St',
      })
      .returning()
      .execute();

    await db.insert(orderItemsTable)
      .values({
        order_id: orders[0].id,
        product_id: products[0].id,
        quantity: 2,
        price: '29.99',
      })
      .execute();

    const result = await getSalesReport();

    expect(result.recent_orders).toHaveLength(1);
    const order = result.recent_orders[0];
    
    expect(order.items).toHaveLength(1);
    const item = order.items[0];
    
    expect(item.product_id).toBe(products[0].id);
    expect(item.product_name).toBe('Test Shirt');
    expect(item.quantity).toBe(2);
    expect(typeof item.price).toBe('number');
    expect(item.price).toBe(29.99);
  });

  it('should limit recent orders to 10 most recent', async () => {
    // Create user and product
    const users = await db.insert(usersTable)
      .values(testUser1)
      .returning()
      .execute();

    const products = await db.insert(productsTable)
      .values(testProduct1)
      .returning()
      .execute();

    // Create 15 orders to test the limit
    const orderData = Array.from({ length: 15 }, (_, i) => ({
      user_id: users[0].id,
      total_amount: '10.00',
      status: 'delivered' as const,
      shipping_address: `${i + 1} Test St`,
    }));

    const orders = await db.insert(ordersTable)
      .values(orderData)
      .returning()
      .execute();

    // Create order items for all orders
    const orderItemsData = orders.map(order => ({
      order_id: order.id,
      product_id: products[0].id,
      quantity: 1,
      price: '10.00',
    }));

    await db.insert(orderItemsTable)
      .values(orderItemsData)
      .execute();

    const result = await getSalesReport();

    expect(result.total_orders).toBe(15);
    expect(result.recent_orders).toHaveLength(10);
    expect(result.total_revenue).toBe(150.00);
  });

  it('should handle numeric conversions correctly', async () => {
    // Create user and product
    const users = await db.insert(usersTable)
      .values(testUser1)
      .returning()
      .execute();

    const products = await db.insert(productsTable)
      .values(testProduct2) // Uses price '79.99'
      .returning()
      .execute();

    const orders = await db.insert(ordersTable)
      .values({
        user_id: users[0].id,
        total_amount: '159.98', // 79.99 * 2
        status: 'delivered',
        shipping_address: '123 Test St',
      })
      .returning()
      .execute();

    await db.insert(orderItemsTable)
      .values({
        order_id: orders[0].id,
        product_id: products[0].id,
        quantity: 2,
        price: '79.99',
      })
      .execute();

    const result = await getSalesReport();

    // Verify numeric types
    expect(typeof result.total_revenue).toBe('number');
    expect(result.total_revenue).toBe(159.98);
    
    expect(typeof result.recent_orders[0].total_amount).toBe('number');
    expect(result.recent_orders[0].total_amount).toBe(159.98);
    
    expect(typeof result.recent_orders[0].items[0].price).toBe('number');
    expect(result.recent_orders[0].items[0].price).toBe(79.99);
  });

  it('should handle orders without affiliate correctly', async () => {
    // Create user and product
    const users = await db.insert(usersTable)
      .values(testUser1)
      .returning()
      .execute();

    const products = await db.insert(productsTable)
      .values(testProduct1)
      .returning()
      .execute();

    const orders = await db.insert(ordersTable)
      .values({
        user_id: users[0].id,
        affiliate_id: null, // No affiliate
        total_amount: '29.99',
        status: 'delivered',
        shipping_address: '123 Test St',
      })
      .returning()
      .execute();

    await db.insert(orderItemsTable)
      .values({
        order_id: orders[0].id,
        product_id: products[0].id,
        quantity: 1,
        price: '29.99',
      })
      .execute();

    const result = await getSalesReport();

    expect(result.recent_orders).toHaveLength(1);
    expect(result.recent_orders[0].affiliate_id).toBeNull();
    expect(result.total_revenue).toBe(29.99);
  });
});