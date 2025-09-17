import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { resetDB, createDB } from '../helpers';
import { db } from '../db';
import { usersTable, productsTable, cartItemsTable } from '../db/schema';
import { 
    type AddToCartInput,
    type UpdateCartItemInput
} from '../schema';
import { 
    addToCart, 
    getCart, 
    updateCartItem, 
    removeFromCart, 
    clearCart 
} from '../handlers/cart';
import { eq, and } from 'drizzle-orm';

describe('Cart Handlers', () => {
    beforeEach(createDB);
    afterEach(resetDB);

    let testUser: any;
    let testProduct1: any;
    let testProduct2: any;

    beforeEach(async () => {
        // Create test user
        const users = await db.insert(usersTable)
            .values({
                email: 'test@example.com',
                password_hash: 'hashed_password',
                first_name: 'Test',
                last_name: 'User',
                role: 'customer'
            })
            .returning()
            .execute();
        testUser = users[0];

        // Create test products
        const products = await db.insert(productsTable)
            .values([
                {
                    name: 'Test Product 1',
                    description: 'A test product',
                    price: '19.99',
                    category: 'clothing',
                    stock_quantity: 10,
                    is_active: true
                },
                {
                    name: 'Test Product 2',
                    description: 'Another test product',
                    price: '29.99',
                    category: 'shoes',
                    stock_quantity: 5,
                    is_active: true
                }
            ])
            .returning()
            .execute();
        testProduct1 = products[0];
        testProduct2 = products[1];
    });

    describe('addToCart', () => {
        it('should add new item to cart', async () => {
            const input: AddToCartInput = {
                user_id: testUser.id,
                product_id: testProduct1.id,
                quantity: 2
            };

            const result = await addToCart(input);

            expect(result.user_id).toEqual(testUser.id);
            expect(result.product_id).toEqual(testProduct1.id);
            expect(result.quantity).toEqual(2);
            expect(result.id).toBeDefined();
            expect(result.created_at).toBeInstanceOf(Date);
            expect(result.updated_at).toBeInstanceOf(Date);
        });

        it('should update quantity when item already exists in cart', async () => {
            // Add initial item
            await addToCart({
                user_id: testUser.id,
                product_id: testProduct1.id,
                quantity: 2
            });

            // Add same item again
            const result = await addToCart({
                user_id: testUser.id,
                product_id: testProduct1.id,
                quantity: 3
            });

            expect(result.quantity).toEqual(5); // 2 + 3
            
            // Verify only one cart item exists
            const cartItems = await db.select()
                .from(cartItemsTable)
                .where(and(
                    eq(cartItemsTable.user_id, testUser.id),
                    eq(cartItemsTable.product_id, testProduct1.id)
                ))
                .execute();
            
            expect(cartItems).toHaveLength(1);
        });

        it('should throw error for non-existent user', async () => {
            const input: AddToCartInput = {
                user_id: 999999,
                product_id: testProduct1.id,
                quantity: 1
            };

            expect(addToCart(input)).rejects.toThrow(/user not found/i);
        });

        it('should throw error for non-existent product', async () => {
            const input: AddToCartInput = {
                user_id: testUser.id,
                product_id: 999999,
                quantity: 1
            };

            expect(addToCart(input)).rejects.toThrow(/product not found/i);
        });

        it('should throw error for insufficient stock', async () => {
            const input: AddToCartInput = {
                user_id: testUser.id,
                product_id: testProduct1.id,
                quantity: 15 // More than available stock (10)
            };

            expect(addToCart(input)).rejects.toThrow(/insufficient stock/i);
        });

        it('should throw error for inactive product', async () => {
            // Create inactive product
            const inactiveProduct = await db.insert(productsTable)
                .values({
                    name: 'Inactive Product',
                    description: 'An inactive product',
                    price: '9.99',
                    category: 'accessories',
                    stock_quantity: 5,
                    is_active: false
                })
                .returning()
                .execute();

            const input: AddToCartInput = {
                user_id: testUser.id,
                product_id: inactiveProduct[0].id,
                quantity: 1
            };

            expect(addToCart(input)).rejects.toThrow(/product is not active/i);
        });

        it('should throw error when adding to existing item would exceed stock', async () => {
            // Add initial item with max stock
            await addToCart({
                user_id: testUser.id,
                product_id: testProduct2.id,
                quantity: 5 // Max stock for product2
            });

            // Try to add more
            const input: AddToCartInput = {
                user_id: testUser.id,
                product_id: testProduct2.id,
                quantity: 1
            };

            expect(addToCart(input)).rejects.toThrow(/insufficient stock for updated quantity/i);
        });
    });

    describe('getCart', () => {
        it('should return empty cart for user with no items', async () => {
            const result = await getCart(testUser.id);

            expect(result.items).toEqual([]);
            expect(result.total_amount).toEqual(0);
        });

        it('should return cart with items and correct total', async () => {
            // Add items to cart
            await addToCart({
                user_id: testUser.id,
                product_id: testProduct1.id,
                quantity: 2
            });
            await addToCart({
                user_id: testUser.id,
                product_id: testProduct2.id,
                quantity: 1
            });

            const result = await getCart(testUser.id);

            expect(result.items).toHaveLength(2);
            
            // Check first item
            const item1 = result.items.find(item => item.product_id === testProduct1.id);
            expect(item1).toBeDefined();
            expect(item1!.product_name).toEqual('Test Product 1');
            expect(item1!.product_price).toEqual(19.99);
            expect(typeof item1!.product_price).toEqual('number');
            expect(item1!.quantity).toEqual(2);
            expect(item1!.created_at).toBeInstanceOf(Date);
            
            // Check second item
            const item2 = result.items.find(item => item.product_id === testProduct2.id);
            expect(item2).toBeDefined();
            expect(item2!.product_name).toEqual('Test Product 2');
            expect(item2!.product_price).toEqual(29.99);
            expect(typeof item2!.product_price).toEqual('number');
            expect(item2!.quantity).toEqual(1);

            // Check total: (19.99 * 2) + (29.99 * 1) = 69.97
            expect(result.total_amount).toBeCloseTo(69.97, 2);
        });

        it('should throw error for non-existent user', async () => {
            expect(getCart(999999)).rejects.toThrow(/user not found/i);
        });
    });

    describe('updateCartItem', () => {
        let cartItem: any;

        beforeEach(async () => {
            cartItem = await addToCart({
                user_id: testUser.id,
                product_id: testProduct1.id,
                quantity: 2
            });
        });

        it('should update cart item quantity', async () => {
            const input: UpdateCartItemInput = {
                id: cartItem.id,
                quantity: 5
            };

            const result = await updateCartItem(input);

            expect(result.id).toEqual(cartItem.id);
            expect(result.quantity).toEqual(5);
            expect(result.user_id).toEqual(testUser.id);
            expect(result.product_id).toEqual(testProduct1.id);
            expect(result.updated_at).toBeInstanceOf(Date);
        });

        it('should throw error for non-existent cart item', async () => {
            const input: UpdateCartItemInput = {
                id: 999999,
                quantity: 3
            };

            expect(updateCartItem(input)).rejects.toThrow(/cart item not found/i);
        });

        it('should throw error for insufficient stock', async () => {
            const input: UpdateCartItemInput = {
                id: cartItem.id,
                quantity: 15 // More than available stock (10)
            };

            expect(updateCartItem(input)).rejects.toThrow(/insufficient stock for requested quantity/i);
        });
    });

    describe('removeFromCart', () => {
        let cartItem: any;

        beforeEach(async () => {
            cartItem = await addToCart({
                user_id: testUser.id,
                product_id: testProduct1.id,
                quantity: 2
            });
        });

        it('should remove cart item', async () => {
            const result = await removeFromCart(cartItem.id);

            expect(result).toBe(true);

            // Verify item is removed
            const remainingItems = await db.select()
                .from(cartItemsTable)
                .where(eq(cartItemsTable.id, cartItem.id))
                .execute();
            
            expect(remainingItems).toHaveLength(0);
        });

        it('should throw error for non-existent cart item', async () => {
            expect(removeFromCart(999999)).rejects.toThrow(/cart item not found/i);
        });
    });

    describe('clearCart', () => {
        beforeEach(async () => {
            // Add multiple items to cart
            await addToCart({
                user_id: testUser.id,
                product_id: testProduct1.id,
                quantity: 2
            });
            await addToCart({
                user_id: testUser.id,
                product_id: testProduct2.id,
                quantity: 1
            });
        });

        it('should clear all items from user cart', async () => {
            const result = await clearCart(testUser.id);

            expect(result).toBe(true);

            // Verify all items are removed
            const remainingItems = await db.select()
                .from(cartItemsTable)
                .where(eq(cartItemsTable.user_id, testUser.id))
                .execute();
            
            expect(remainingItems).toHaveLength(0);
        });

        it('should throw error for non-existent user', async () => {
            expect(clearCart(999999)).rejects.toThrow(/user not found/i);
        });

        it('should not affect other users carts', async () => {
            // Create another user with cart items
            const anotherUser = await db.insert(usersTable)
                .values({
                    email: 'another@example.com',
                    password_hash: 'hashed_password',
                    first_name: 'Another',
                    last_name: 'User',
                    role: 'customer'
                })
                .returning()
                .execute();

            await addToCart({
                user_id: anotherUser[0].id,
                product_id: testProduct1.id,
                quantity: 1
            });

            // Clear first user's cart
            await clearCart(testUser.id);

            // Verify second user's cart is not affected
            const otherUserItems = await db.select()
                .from(cartItemsTable)
                .where(eq(cartItemsTable.user_id, anotherUser[0].id))
                .execute();
            
            expect(otherUserItems).toHaveLength(1);
        });
    });
});