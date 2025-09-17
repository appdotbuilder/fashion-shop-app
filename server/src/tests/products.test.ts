import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { resetDB, createDB } from '../helpers';
import { db } from '../db';
import { productsTable } from '../db/schema';
import { 
    type CreateProductInput, 
    type UpdateProductInput, 
    type GetProductsInput 
} from '../schema';
import { 
    createProduct, 
    getProducts, 
    getProductById, 
    updateProduct, 
    deleteProduct 
} from '../handlers/products';
import { eq } from 'drizzle-orm';

// Test input data
const testCreateInput: CreateProductInput = {
    name: 'Test Product',
    description: 'A test product for testing purposes',
    price: 29.99,
    image_url: 'https://example.com/test-product.jpg',
    category: 'clothing',
    stock_quantity: 50,
    is_active: true
};

const testCreateInputMinimal: CreateProductInput = {
    name: 'Minimal Product',
    description: 'A minimal product',
    price: 19.99,
    category: 'shoes',
    stock_quantity: 10,
    is_active: true
};

describe('Product Handlers', () => {
    beforeEach(createDB);
    afterEach(resetDB);

    describe('createProduct', () => {
        it('should create a product with all fields', async () => {
            const result = await createProduct(testCreateInput);

            expect(result.name).toBe('Test Product');
            expect(result.description).toBe(testCreateInput.description);
            expect(result.price).toBe(29.99);
            expect(typeof result.price).toBe('number');
            expect(result.image_url).toBe('https://example.com/test-product.jpg');
            expect(result.category).toBe('clothing');
            expect(result.stock_quantity).toBe(50);
            expect(result.is_active).toBe(true);
            expect(result.id).toBeDefined();
            expect(result.created_at).toBeInstanceOf(Date);
            expect(result.updated_at).toBeInstanceOf(Date);
        });

        it('should create a product with minimal fields', async () => {
            const result = await createProduct(testCreateInputMinimal);

            expect(result.name).toBe('Minimal Product');
            expect(result.description).toBe('A minimal product');
            expect(result.price).toBe(19.99);
            expect(result.category).toBe('shoes');
            expect(result.stock_quantity).toBe(10);
            expect(result.is_active).toBe(true);
            expect(result.image_url).toBeNull();
        });

        it('should save product to database', async () => {
            const result = await createProduct(testCreateInput);

            const products = await db.select()
                .from(productsTable)
                .where(eq(productsTable.id, result.id))
                .execute();

            expect(products).toHaveLength(1);
            expect(products[0].name).toBe('Test Product');
            expect(parseFloat(products[0].price)).toBe(29.99);
            expect(products[0].category).toBe('clothing');
            expect(products[0].stock_quantity).toBe(50);
        });

        it('should handle null image_url', async () => {
            const inputWithoutImage: CreateProductInput = {
                ...testCreateInput,
                image_url: undefined
            };

            const result = await createProduct(inputWithoutImage);
            expect(result.image_url).toBeNull();
        });
    });

    describe('getProducts', () => {
        beforeEach(async () => {
            // Create test products
            await createProduct({
                name: 'Clothing Item 1',
                description: 'First clothing item',
                price: 25.99,
                category: 'clothing',
                stock_quantity: 20,
                is_active: true
            });

            await createProduct({
                name: 'Shoes Item 1',
                description: 'First shoes item',
                price: 59.99,
                category: 'shoes',
                stock_quantity: 15,
                is_active: true
            });

            await createProduct({
                name: 'Inactive Item',
                description: 'Inactive product',
                price: 39.99,
                category: 'accessories',
                stock_quantity: 5,
                is_active: false
            });
        });

        it('should get all products when no filters provided', async () => {
            const result = await getProducts();

            expect(result).toHaveLength(3);
            result.forEach(product => {
                expect(typeof product.price).toBe('number');
                expect(product.id).toBeDefined();
                expect(product.created_at).toBeInstanceOf(Date);
            });
        });

        it('should filter products by category', async () => {
            const input: GetProductsInput = {
                category: 'clothing'
            };

            const result = await getProducts(input);

            expect(result).toHaveLength(1);
            expect(result[0].name).toBe('Clothing Item 1');
            expect(result[0].category).toBe('clothing');
            expect(typeof result[0].price).toBe('number');
        });

        it('should filter products by active status', async () => {
            const input: GetProductsInput = {
                is_active: true
            };

            const result = await getProducts(input);

            expect(result).toHaveLength(2);
            result.forEach(product => {
                expect(product.is_active).toBe(true);
            });
        });

        it('should filter by both category and active status', async () => {
            const input: GetProductsInput = {
                category: 'shoes',
                is_active: true
            };

            const result = await getProducts(input);

            expect(result).toHaveLength(1);
            expect(result[0].name).toBe('Shoes Item 1');
            expect(result[0].category).toBe('shoes');
            expect(result[0].is_active).toBe(true);
        });

        it('should apply pagination with limit', async () => {
            const input: GetProductsInput = {
                limit: 2
            };

            const result = await getProducts(input);

            expect(result).toHaveLength(2);
        });

        it('should apply pagination with offset', async () => {
            const input: GetProductsInput = {
                limit: 1,
                offset: 1
            };

            const result = await getProducts(input);

            expect(result).toHaveLength(1);
        });
    });

    describe('getProductById', () => {
        it('should get existing product by ID', async () => {
            const created = await createProduct(testCreateInput);
            const result = await getProductById(created.id);

            expect(result).not.toBeNull();
            expect(result!.id).toBe(created.id);
            expect(result!.name).toBe('Test Product');
            expect(result!.price).toBe(29.99);
            expect(typeof result!.price).toBe('number');
        });

        it('should return null for non-existent product', async () => {
            const result = await getProductById(99999);
            expect(result).toBeNull();
        });
    });

    describe('updateProduct', () => {
        let testProductId: number;

        beforeEach(async () => {
            const created = await createProduct(testCreateInput);
            testProductId = created.id;
        });

        it('should update product name', async () => {
            const input: UpdateProductInput = {
                id: testProductId,
                name: 'Updated Product Name'
            };

            const result = await updateProduct(input);

            expect(result.name).toBe('Updated Product Name');
            expect(result.description).toBe(testCreateInput.description); // Should remain unchanged
            expect(result.price).toBe(29.99);
            expect(typeof result.price).toBe('number');
        });

        it('should update product price', async () => {
            const input: UpdateProductInput = {
                id: testProductId,
                price: 49.99
            };

            const result = await updateProduct(input);

            expect(result.price).toBe(49.99);
            expect(typeof result.price).toBe('number');
            expect(result.name).toBe(testCreateInput.name); // Should remain unchanged
        });

        it('should update multiple fields', async () => {
            const input: UpdateProductInput = {
                id: testProductId,
                name: 'Multi-Updated Product',
                price: 99.99,
                stock_quantity: 75,
                is_active: false
            };

            const result = await updateProduct(input);

            expect(result.name).toBe('Multi-Updated Product');
            expect(result.price).toBe(99.99);
            expect(result.stock_quantity).toBe(75);
            expect(result.is_active).toBe(false);
        });

        it('should update image_url to null', async () => {
            const input: UpdateProductInput = {
                id: testProductId,
                image_url: null
            };

            const result = await updateProduct(input);

            expect(result.image_url).toBeNull();
        });

        it('should throw error for non-existent product', async () => {
            const input: UpdateProductInput = {
                id: 99999,
                name: 'Non-existent Product'
            };

            await expect(updateProduct(input)).rejects.toThrow(/not found/i);
        });

        it('should save updated product to database', async () => {
            const input: UpdateProductInput = {
                id: testProductId,
                name: 'DB Updated Product'
            };

            await updateProduct(input);

            const products = await db.select()
                .from(productsTable)
                .where(eq(productsTable.id, testProductId))
                .execute();

            expect(products).toHaveLength(1);
            expect(products[0].name).toBe('DB Updated Product');
        });
    });

    describe('deleteProduct', () => {
        let testProductId: number;

        beforeEach(async () => {
            const created = await createProduct(testCreateInput);
            testProductId = created.id;
        });

        it('should soft delete product by setting is_active to false', async () => {
            const result = await deleteProduct(testProductId);

            expect(result).toBe(true);

            // Verify product still exists but is inactive
            const products = await db.select()
                .from(productsTable)
                .where(eq(productsTable.id, testProductId))
                .execute();

            expect(products).toHaveLength(1);
            expect(products[0].is_active).toBe(false);
        });

        it('should throw error for non-existent product', async () => {
            await expect(deleteProduct(99999)).rejects.toThrow(/not found/i);
        });

        it('should update product in database', async () => {
            await deleteProduct(testProductId);

            // Check that product is marked as inactive
            const product = await getProductById(testProductId);
            expect(product).not.toBeNull();
            expect(product!.is_active).toBe(false);
        });
    });
});