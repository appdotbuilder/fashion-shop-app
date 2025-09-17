import { type OrderWithItems, type User, type Product, type Affiliate } from '../schema';
import { db } from '../db';
import { usersTable, ordersTable, orderItemsTable, productsTable, affiliatesTable } from '../db/schema';
import { count, sum, eq, desc } from 'drizzle-orm';

export async function getSalesReport(): Promise<{
    total_revenue: number;
    total_orders: number;
    total_customers: number;
    total_affiliates: number;
    recent_orders: OrderWithItems[];
}> {
    try {
        // Get total revenue from all orders
        const revenueResult = await db.select({
            total: sum(ordersTable.total_amount)
        })
        .from(ordersTable)
        .execute();

        const total_revenue = parseFloat(revenueResult[0]?.total || '0');

        // Get total orders count
        const ordersResult = await db.select({
            count: count()
        })
        .from(ordersTable)
        .execute();

        const total_orders = ordersResult[0]?.count || 0;

        // Get total customers count
        const customersResult = await db.select({
            count: count()
        })
        .from(usersTable)
        .execute();

        const total_customers = customersResult[0]?.count || 0;

        // Get total affiliates count
        const affiliatesResult = await db.select({
            count: count()
        })
        .from(affiliatesTable)
        .execute();

        const total_affiliates = affiliatesResult[0]?.count || 0;

        // Get recent orders (last 10) with their items
        const recentOrdersRaw = await db.select()
            .from(ordersTable)
            .innerJoin(orderItemsTable, eq(ordersTable.id, orderItemsTable.order_id))
            .innerJoin(productsTable, eq(orderItemsTable.product_id, productsTable.id))
            .orderBy(desc(ordersTable.created_at))
            .limit(50) // Get more items to ensure we get at least 10 complete orders
            .execute();

        // Group order items by order ID
        const orderItemsMap = new Map<number, any[]>();
        recentOrdersRaw.forEach(row => {
            const orderId = row.orders.id;
            if (!orderItemsMap.has(orderId)) {
                orderItemsMap.set(orderId, []);
            }
            orderItemsMap.get(orderId)!.push({
                id: row.order_items.id,
                product_id: row.order_items.product_id,
                product_name: row.products.name,
                quantity: row.order_items.quantity,
                price: parseFloat(row.order_items.price),
            });
        });

        // Build recent orders with their items (limit to 10 orders)
        const recent_orders: OrderWithItems[] = [];
        const processedOrderIds = new Set<number>();

        for (const row of recentOrdersRaw) {
            const order = row.orders;
            if (processedOrderIds.has(order.id) || recent_orders.length >= 10) {
                continue;
            }

            processedOrderIds.add(order.id);
            recent_orders.push({
                id: order.id,
                user_id: order.user_id,
                affiliate_id: order.affiliate_id,
                total_amount: parseFloat(order.total_amount),
                status: order.status,
                shipping_address: order.shipping_address,
                created_at: order.created_at,
                updated_at: order.updated_at,
                items: orderItemsMap.get(order.id) || []
            });
        }

        return {
            total_revenue,
            total_orders,
            total_customers,
            total_affiliates,
            recent_orders
        };
    } catch (error) {
        console.error('Sales report generation failed:', error);
        throw error;
    }
}

export async function getDashboardStats(): Promise<{
    daily_revenue: number;
    weekly_revenue: number;
    monthly_revenue: number;
    pending_orders: number;
    low_stock_products: Product[];
    top_selling_products: Array<Product & { sales_count: number }>;
}> {
    // This is a placeholder declaration! Real code should be implemented here.
    // The goal of this handler is providing real-time dashboard statistics for admin.
    // Should include time-based revenue, inventory alerts, and product performance metrics.
    return Promise.resolve({
        daily_revenue: 0,
        weekly_revenue: 0,
        monthly_revenue: 0,
        pending_orders: 0,
        low_stock_products: [],
        top_selling_products: [],
    });
}

export async function getAllUsers(): Promise<User[]> {
    // This is a placeholder declaration! Real code should be implemented here.
    // The goal of this handler is fetching all users for admin user management.
    // Should return all users with their basic information (excluding password hashes).
    return Promise.resolve([]);
}

export async function updateUserRole(userId: number, role: 'customer' | 'affiliate' | 'admin'): Promise<User> {
    // This is a placeholder declaration! Real code should be implemented here.
    // The goal of this handler is updating a user's role (admin function).
    // Should validate user exists and update their role with proper authorization checks.
    return Promise.resolve({
        id: userId,
        email: 'placeholder@example.com',
        password_hash: 'hashed_password',
        first_name: 'Placeholder',
        last_name: 'User',
        role: role,
        created_at: new Date(),
        updated_at: new Date(),
    } as User);
}

export async function getOrderAnalytics(days: number = 30): Promise<{
    orders_by_day: Array<{ date: string; count: number; revenue: number }>;
    orders_by_status: Array<{ status: string; count: number }>;
    orders_by_category: Array<{ category: string; count: number; revenue: number }>;
}> {
    // This is a placeholder declaration! Real code should be implemented here.
    // The goal of this handler is generating detailed order analytics for specified time period.
    // Should provide breakdown of orders by day, status, and product categories.
    return Promise.resolve({
        orders_by_day: [],
        orders_by_status: [],
        orders_by_category: [],
    });
}