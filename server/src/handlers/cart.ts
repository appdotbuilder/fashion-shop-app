import { db } from '../db';
import { cartItemsTable, productsTable, usersTable } from '../db/schema';
import { 
    type AddToCartInput, 
    type UpdateCartItemInput, 
    type CartWithProducts,
    type CartItem 
} from '../schema';
import { eq, and } from 'drizzle-orm';

export async function addToCart(input: AddToCartInput): Promise<CartItem> {
    try {
        // Check if user exists
        const user = await db.select()
            .from(usersTable)
            .where(eq(usersTable.id, input.user_id))
            .execute();
        
        if (user.length === 0) {
            throw new Error('User not found');
        }

        // Check if product exists and has sufficient stock
        const product = await db.select()
            .from(productsTable)
            .where(eq(productsTable.id, input.product_id))
            .execute();
        
        if (product.length === 0) {
            throw new Error('Product not found');
        }

        const productData = product[0];
        if (!productData.is_active) {
            throw new Error('Product is not active');
        }

        if (productData.stock_quantity < input.quantity) {
            throw new Error('Insufficient stock');
        }

        // Check if item already exists in cart
        const existingCartItem = await db.select()
            .from(cartItemsTable)
            .where(and(
                eq(cartItemsTable.user_id, input.user_id),
                eq(cartItemsTable.product_id, input.product_id)
            ))
            .execute();

        if (existingCartItem.length > 0) {
            // Update existing cart item quantity
            const newQuantity = existingCartItem[0].quantity + input.quantity;
            
            if (productData.stock_quantity < newQuantity) {
                throw new Error('Insufficient stock for updated quantity');
            }

            const updatedCartItem = await db.update(cartItemsTable)
                .set({
                    quantity: newQuantity,
                    updated_at: new Date()
                })
                .where(eq(cartItemsTable.id, existingCartItem[0].id))
                .returning()
                .execute();

            return updatedCartItem[0];
        } else {
            // Create new cart item
            const newCartItem = await db.insert(cartItemsTable)
                .values({
                    user_id: input.user_id,
                    product_id: input.product_id,
                    quantity: input.quantity
                })
                .returning()
                .execute();

            return newCartItem[0];
        }
    } catch (error) {
        console.error('Add to cart failed:', error);
        throw error;
    }
}

export async function getCart(userId: number): Promise<CartWithProducts> {
    try {
        // Check if user exists
        const user = await db.select()
            .from(usersTable)
            .where(eq(usersTable.id, userId))
            .execute();
        
        if (user.length === 0) {
            throw new Error('User not found');
        }

        // Fetch cart items with product details
        const cartItems = await db.select()
            .from(cartItemsTable)
            .innerJoin(productsTable, eq(cartItemsTable.product_id, productsTable.id))
            .where(eq(cartItemsTable.user_id, userId))
            .execute();

        // Transform results to match CartWithProducts schema
        const items = cartItems.map(result => ({
            id: result.cart_items.id,
            product_id: result.cart_items.product_id,
            product_name: result.products.name,
            product_price: parseFloat(result.products.price),
            product_image_url: result.products.image_url,
            quantity: result.cart_items.quantity,
            created_at: result.cart_items.created_at
        }));

        // Calculate total amount
        const total_amount = items.reduce((total, item) => {
            return total + (item.product_price * item.quantity);
        }, 0);

        return {
            items,
            total_amount
        };
    } catch (error) {
        console.error('Get cart failed:', error);
        throw error;
    }
}

export async function updateCartItem(input: UpdateCartItemInput): Promise<CartItem> {
    try {
        // Check if cart item exists
        const cartItem = await db.select()
            .from(cartItemsTable)
            .innerJoin(productsTable, eq(cartItemsTable.product_id, productsTable.id))
            .where(eq(cartItemsTable.id, input.id))
            .execute();

        if (cartItem.length === 0) {
            throw new Error('Cart item not found');
        }

        const productData = cartItem[0].products;
        
        // Check stock availability for new quantity
        if (productData.stock_quantity < input.quantity) {
            throw new Error('Insufficient stock for requested quantity');
        }

        // Update cart item
        const updatedCartItem = await db.update(cartItemsTable)
            .set({
                quantity: input.quantity,
                updated_at: new Date()
            })
            .where(eq(cartItemsTable.id, input.id))
            .returning()
            .execute();

        return updatedCartItem[0];
    } catch (error) {
        console.error('Update cart item failed:', error);
        throw error;
    }
}

export async function removeFromCart(cartItemId: number): Promise<boolean> {
    try {
        // Check if cart item exists
        const cartItem = await db.select()
            .from(cartItemsTable)
            .where(eq(cartItemsTable.id, cartItemId))
            .execute();

        if (cartItem.length === 0) {
            throw new Error('Cart item not found');
        }

        // Delete cart item
        await db.delete(cartItemsTable)
            .where(eq(cartItemsTable.id, cartItemId))
            .execute();

        return true;
    } catch (error) {
        console.error('Remove from cart failed:', error);
        throw error;
    }
}

export async function clearCart(userId: number): Promise<boolean> {
    try {
        // Check if user exists
        const user = await db.select()
            .from(usersTable)
            .where(eq(usersTable.id, userId))
            .execute();
        
        if (user.length === 0) {
            throw new Error('User not found');
        }

        // Delete all cart items for the user
        await db.delete(cartItemsTable)
            .where(eq(cartItemsTable.user_id, userId))
            .execute();

        return true;
    } catch (error) {
        console.error('Clear cart failed:', error);
        throw error;
    }
}