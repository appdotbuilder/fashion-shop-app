import { db } from '../db';
import { productsTable } from '../db/schema';
import { 
    type CreateProductInput, 
    type UpdateProductInput, 
    type GetProductsInput,
    type Product 
} from '../schema';
import { eq, and, SQL } from 'drizzle-orm';

export async function createProduct(input: CreateProductInput): Promise<Product> {
    try {
        // Insert product record
        const result = await db.insert(productsTable)
            .values({
                name: input.name,
                description: input.description,
                price: input.price.toString(), // Convert number to string for numeric column
                image_url: input.image_url || null,
                category: input.category,
                stock_quantity: input.stock_quantity,
                is_active: input.is_active ?? true
            })
            .returning()
            .execute();

        // Convert numeric fields back to numbers before returning
        const product = result[0];
        return {
            ...product,
            price: parseFloat(product.price) // Convert string back to number
        };
    } catch (error) {
        console.error('Product creation failed:', error);
        throw error;
    }
}

export async function getProducts(input?: GetProductsInput): Promise<Product[]> {
    try {
        // Build conditions array
        const conditions: SQL<unknown>[] = [];

        if (input?.category) {
            conditions.push(eq(productsTable.category, input.category));
        }

        if (input?.is_active !== undefined) {
            conditions.push(eq(productsTable.is_active, input.is_active));
        }

        // Start with base query
        let query = db.select().from(productsTable);

        // Apply where conditions if any exist
        if (conditions.length > 0) {
            query = query.where(conditions.length === 1 ? conditions[0] : and(...conditions)) as any;
        }

        // Apply limit if provided
        if (input?.limit) {
            query = (query as any).limit(input.limit);
        }

        // Apply offset if provided  
        if (input?.offset) {
            query = (query as any).offset(input.offset);
        }

        const results = await query.execute();

        // Convert numeric fields back to numbers
        return results.map(product => ({
            ...product,
            price: parseFloat(product.price)
        }));
    } catch (error) {
        console.error('Product fetch failed:', error);
        throw error;
    }
}

export async function getProductById(id: number): Promise<Product | null> {
    try {
        const results = await db.select()
            .from(productsTable)
            .where(eq(productsTable.id, id))
            .execute();

        if (results.length === 0) {
            return null;
        }

        const product = results[0];
        return {
            ...product,
            price: parseFloat(product.price) // Convert string back to number
        };
    } catch (error) {
        console.error('Product fetch by ID failed:', error);
        throw error;
    }
}

export async function updateProduct(input: UpdateProductInput): Promise<Product> {
    try {
        // Check if product exists
        const existing = await getProductById(input.id);
        if (!existing) {
            throw new Error(`Product with ID ${input.id} not found`);
        }

        // Build update values, converting numeric fields to strings
        const updateValues: any = {};
        
        if (input.name !== undefined) updateValues.name = input.name;
        if (input.description !== undefined) updateValues.description = input.description;
        if (input.price !== undefined) updateValues.price = input.price.toString();
        if (input.image_url !== undefined) updateValues.image_url = input.image_url;
        if (input.category !== undefined) updateValues.category = input.category;
        if (input.stock_quantity !== undefined) updateValues.stock_quantity = input.stock_quantity;
        if (input.is_active !== undefined) updateValues.is_active = input.is_active;

        // Always update the updated_at timestamp
        updateValues.updated_at = new Date();

        const result = await db.update(productsTable)
            .set(updateValues)
            .where(eq(productsTable.id, input.id))
            .returning()
            .execute();

        const product = result[0];
        return {
            ...product,
            price: parseFloat(product.price) // Convert string back to number
        };
    } catch (error) {
        console.error('Product update failed:', error);
        throw error;
    }
}

export async function deleteProduct(id: number): Promise<boolean> {
    try {
        // Check if product exists
        const existing = await getProductById(id);
        if (!existing) {
            throw new Error(`Product with ID ${id} not found`);
        }

        // Soft delete by setting is_active to false
        await db.update(productsTable)
            .set({ 
                is_active: false,
                updated_at: new Date()
            })
            .where(eq(productsTable.id, id))
            .execute();

        return true;
    } catch (error) {
        console.error('Product deletion failed:', error);
        throw error;
    }
}