import { db } from '../db';
import { 
  ordersTable, 
  orderItemsTable, 
  productsTable, 
  affiliatesTable, 
  cartItemsTable,
  commissionsTable,
  usersTable
} from '../db/schema';
import { 
  type CreateOrderInput, 
  type UpdateOrderStatusInput, 
  type GetUserOrdersInput,
  type Order,
  type OrderWithItems 
} from '../schema';
import { eq, desc, and, SQL, gte } from 'drizzle-orm';

export async function createOrder(input: CreateOrderInput): Promise<OrderWithItems> {
  try {
    // Start transaction
    return await db.transaction(async (tx) => {
      // 1. Validate user exists
      const user = await tx.select()
        .from(usersTable)
        .where(eq(usersTable.id, input.user_id))
        .execute();

      if (user.length === 0) {
        throw new Error('User not found');
      }

      // 2. Validate products exist and have sufficient stock
      const productIds = input.items.map(item => item.product_id);
      const products = await tx.select()
        .from(productsTable)
        .where(and(
          eq(productsTable.is_active, true)
        ))
        .execute();

      const productMap = new Map(products.map(p => [p.id, p]));

      // Check all products exist and have sufficient stock
      for (const item of input.items) {
        const product = productMap.get(item.product_id);
        if (!product) {
          throw new Error(`Product with ID ${item.product_id} not found or inactive`);
        }
        if (product.stock_quantity < item.quantity) {
          throw new Error(`Insufficient stock for product ${product.name}. Available: ${product.stock_quantity}, requested: ${item.quantity}`);
        }
      }

      // 3. Handle affiliate if provided
      let affiliate = null;
      if (input.affiliate_code) {
        const affiliateResult = await tx.select()
          .from(affiliatesTable)
          .where(and(
            eq(affiliatesTable.affiliate_code, input.affiliate_code),
            eq(affiliatesTable.is_active, true)
          ))
          .execute();

        if (affiliateResult.length > 0) {
          affiliate = affiliateResult[0];
        }
      }

      // 4. Calculate total amount
      let totalAmount = 0;
      const orderItemsData = input.items.map(item => {
        const product = productMap.get(item.product_id)!;
        const price = parseFloat(product.price);
        const itemTotal = price * item.quantity;
        totalAmount += itemTotal;

        return {
          product_id: item.product_id,
          quantity: item.quantity,
          price: price.toString(),
          product
        };
      });

      // 5. Create order
      const orderResult = await tx.insert(ordersTable)
        .values({
          user_id: input.user_id,
          affiliate_id: affiliate?.id || null,
          total_amount: totalAmount.toString(),
          status: 'pending',
          shipping_address: input.shipping_address
        })
        .returning()
        .execute();

      const order = orderResult[0];

      // 6. Create order items
      const orderItemsInsertData = orderItemsData.map(item => ({
        order_id: order.id,
        product_id: item.product_id,
        quantity: item.quantity,
        price: item.price
      }));

      const orderItemsResult = await tx.insert(orderItemsTable)
        .values(orderItemsInsertData)
        .returning()
        .execute();

      // 7. Update product stock quantities
      for (const item of input.items) {
        const product = productMap.get(item.product_id)!;
        await tx.update(productsTable)
          .set({ 
            stock_quantity: product.stock_quantity - item.quantity,
            updated_at: new Date()
          })
          .where(eq(productsTable.id, item.product_id))
          .execute();
      }

      // 8. Create commission record if affiliate exists
      if (affiliate) {
        const commissionAmount = Math.round((totalAmount * parseFloat(affiliate.commission_rate)) * 100) / 100;
        await tx.insert(commissionsTable)
          .values({
            affiliate_id: affiliate.id,
            order_id: order.id,
            commission_amount: commissionAmount.toString(),
            is_paid: false
          })
          .execute();

        // Update affiliate total earnings
        const newTotalEarnings = parseFloat(affiliate.total_earnings) + commissionAmount;
        await tx.update(affiliatesTable)
          .set({ 
            total_earnings: newTotalEarnings.toString(),
            updated_at: new Date()
          })
          .where(eq(affiliatesTable.id, affiliate.id))
          .execute();
      }

      // 9. Clear user's cart
      await tx.delete(cartItemsTable)
        .where(eq(cartItemsTable.user_id, input.user_id))
        .execute();

      // Return order with items
      return {
        ...order,
        total_amount: parseFloat(order.total_amount),
        items: orderItemsResult.map(item => {
          const product = productMap.get(item.product_id)!;
          return {
            id: item.id,
            product_id: item.product_id,
            product_name: product.name,
            quantity: item.quantity,
            price: parseFloat(item.price)
          };
        })
      };
    });
  } catch (error) {
    console.error('Order creation failed:', error);
    throw error;
  }
}

export async function getUserOrders(input: GetUserOrdersInput): Promise<OrderWithItems[]> {
  try {
    // Get all orders for the user
    const orders = await db.select()
      .from(ordersTable)
      .where(eq(ordersTable.user_id, input.user_id))
      .orderBy(desc(ordersTable.created_at))
      .execute();

    if (orders.length === 0) {
      return [];
    }

    // Get all order items for these orders
    const orderIds = orders.map(order => order.id);

    const orderItemsWithProducts = await db.select({
      order_item: orderItemsTable,
      product: productsTable
    })
    .from(orderItemsTable)
    .innerJoin(productsTable, eq(orderItemsTable.product_id, productsTable.id))
    .execute();

    // Group items by order (only for user's orders)
    const orderItemsMap = new Map<number, any[]>();
    for (const result of orderItemsWithProducts) {
      const orderId = result.order_item.order_id;
      // Only include items for orders that belong to this user
      if (orderIds.includes(orderId)) {
        if (!orderItemsMap.has(orderId)) {
          orderItemsMap.set(orderId, []);
        }
        orderItemsMap.get(orderId)!.push({
          id: result.order_item.id,
          product_id: result.order_item.product_id,
          product_name: result.product.name,
          quantity: result.order_item.quantity,
          price: parseFloat(result.order_item.price)
        });
      }
    }

    // Combine orders with their items
    return orders.map(order => ({
      ...order,
      total_amount: parseFloat(order.total_amount),
      items: orderItemsMap.get(order.id) || []
    }));
  } catch (error) {
    console.error('Get user orders failed:', error);
    throw error;
  }
}

export async function getOrderById(orderId: number): Promise<OrderWithItems | null> {
  try {
    // Get the order
    const orderResult = await db.select()
      .from(ordersTable)
      .where(eq(ordersTable.id, orderId))
      .execute();

    if (orderResult.length === 0) {
      return null;
    }

    const order = orderResult[0];

    // Get order items with product information
    const orderItemsResult = await db.select({
      order_item: orderItemsTable,
      product: productsTable
    })
    .from(orderItemsTable)
    .innerJoin(productsTable, eq(orderItemsTable.product_id, productsTable.id))
    .where(eq(orderItemsTable.order_id, orderId))
    .execute();

    const items = orderItemsResult.map(result => ({
      id: result.order_item.id,
      product_id: result.order_item.product_id,
      product_name: result.product.name,
      quantity: result.order_item.quantity,
      price: parseFloat(result.order_item.price)
    }));

    return {
      ...order,
      total_amount: parseFloat(order.total_amount),
      items
    };
  } catch (error) {
    console.error('Get order by ID failed:', error);
    throw error;
  }
}

export async function updateOrderStatus(input: UpdateOrderStatusInput): Promise<Order> {
  try {
    // Check if order exists
    const existingOrder = await db.select()
      .from(ordersTable)
      .where(eq(ordersTable.id, input.id))
      .execute();

    if (existingOrder.length === 0) {
      throw new Error('Order not found');
    }

    // Update order status
    const result = await db.update(ordersTable)
      .set({ 
        status: input.status,
        updated_at: new Date()
      })
      .where(eq(ordersTable.id, input.id))
      .returning()
      .execute();

    const order = result[0];
    return {
      ...order,
      total_amount: parseFloat(order.total_amount)
    };
  } catch (error) {
    console.error('Update order status failed:', error);
    throw error;
  }
}

export async function getAllOrders(): Promise<OrderWithItems[]> {
  try {
    // Get all orders
    const orders = await db.select()
      .from(ordersTable)
      .orderBy(desc(ordersTable.created_at))
      .execute();

    if (orders.length === 0) {
      return [];
    }

    // Get all order items with product information
    const orderItemsResult = await db.select({
      order_item: orderItemsTable,
      product: productsTable
    })
    .from(orderItemsTable)
    .innerJoin(productsTable, eq(orderItemsTable.product_id, productsTable.id))
    .execute();

    // Group items by order
    const orderItemsMap = new Map<number, any[]>();
    for (const result of orderItemsResult) {
      const orderId = result.order_item.order_id;
      if (!orderItemsMap.has(orderId)) {
        orderItemsMap.set(orderId, []);
      }
      orderItemsMap.get(orderId)!.push({
        id: result.order_item.id,
        product_id: result.order_item.product_id,
        product_name: result.product.name,
        quantity: result.order_item.quantity,
        price: parseFloat(result.order_item.price)
      });
    }

    // Combine orders with their items
    return orders.map(order => ({
      ...order,
      total_amount: parseFloat(order.total_amount),
      items: orderItemsMap.get(order.id) || []
    }));
  } catch (error) {
    console.error('Get all orders failed:', error);
    throw error;
  }
}