import { z } from 'zod';

// User role enum
export const userRoleSchema = z.enum(['customer', 'affiliate', 'admin']);
export type UserRole = z.infer<typeof userRoleSchema>;

// Product category enum
export const productCategorySchema = z.enum(['clothing', 'shoes', 'accessories', 'bags']);
export type ProductCategory = z.infer<typeof productCategorySchema>;

// Order status enum
export const orderStatusSchema = z.enum(['pending', 'processing', 'shipped', 'delivered', 'cancelled']);
export type OrderStatus = z.infer<typeof orderStatusSchema>;

// User schema
export const userSchema = z.object({
  id: z.number(),
  email: z.string().email(),
  password_hash: z.string(),
  first_name: z.string(),
  last_name: z.string(),
  role: userRoleSchema,
  created_at: z.coerce.date(),
  updated_at: z.coerce.date(),
});

export type User = z.infer<typeof userSchema>;

// Product schema
export const productSchema = z.object({
  id: z.number(),
  name: z.string(),
  description: z.string(),
  price: z.number(),
  image_url: z.string().nullable(),
  category: productCategorySchema,
  stock_quantity: z.number().int(),
  is_active: z.boolean(),
  created_at: z.coerce.date(),
  updated_at: z.coerce.date(),
});

export type Product = z.infer<typeof productSchema>;

// Affiliate schema
export const affiliateSchema = z.object({
  id: z.number(),
  user_id: z.number(),
  affiliate_code: z.string(),
  commission_rate: z.number(),
  total_earnings: z.number(),
  is_active: z.boolean(),
  created_at: z.coerce.date(),
  updated_at: z.coerce.date(),
});

export type Affiliate = z.infer<typeof affiliateSchema>;

// Order schema
export const orderSchema = z.object({
  id: z.number(),
  user_id: z.number(),
  affiliate_id: z.number().nullable(),
  total_amount: z.number(),
  status: orderStatusSchema,
  shipping_address: z.string(),
  created_at: z.coerce.date(),
  updated_at: z.coerce.date(),
});

export type Order = z.infer<typeof orderSchema>;

// Order item schema
export const orderItemSchema = z.object({
  id: z.number(),
  order_id: z.number(),
  product_id: z.number(),
  quantity: z.number().int(),
  price: z.number(),
  created_at: z.coerce.date(),
});

export type OrderItem = z.infer<typeof orderItemSchema>;

// Cart item schema
export const cartItemSchema = z.object({
  id: z.number(),
  user_id: z.number(),
  product_id: z.number(),
  quantity: z.number().int(),
  created_at: z.coerce.date(),
  updated_at: z.coerce.date(),
});

export type CartItem = z.infer<typeof cartItemSchema>;

// Commission schema
export const commissionSchema = z.object({
  id: z.number(),
  affiliate_id: z.number(),
  order_id: z.number(),
  commission_amount: z.number(),
  is_paid: z.boolean(),
  created_at: z.coerce.date(),
  updated_at: z.coerce.date(),
});

export type Commission = z.infer<typeof commissionSchema>;

// Input schemas for creating entities

// User input schemas
export const createUserInputSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
  first_name: z.string().min(1),
  last_name: z.string().min(1),
  role: userRoleSchema.default('customer'),
});

export type CreateUserInput = z.infer<typeof createUserInputSchema>;

export const updateUserInputSchema = z.object({
  id: z.number(),
  email: z.string().email().optional(),
  first_name: z.string().min(1).optional(),
  last_name: z.string().min(1).optional(),
  role: userRoleSchema.optional(),
});

export type UpdateUserInput = z.infer<typeof updateUserInputSchema>;

// Product input schemas
export const createProductInputSchema = z.object({
  name: z.string().min(1),
  description: z.string(),
  price: z.number().positive(),
  image_url: z.string().nullable().optional(),
  category: productCategorySchema,
  stock_quantity: z.number().int().nonnegative(),
  is_active: z.boolean().default(true),
});

export type CreateProductInput = z.infer<typeof createProductInputSchema>;

export const updateProductInputSchema = z.object({
  id: z.number(),
  name: z.string().min(1).optional(),
  description: z.string().optional(),
  price: z.number().positive().optional(),
  image_url: z.string().nullable().optional(),
  category: productCategorySchema.optional(),
  stock_quantity: z.number().int().nonnegative().optional(),
  is_active: z.boolean().optional(),
});

export type UpdateProductInput = z.infer<typeof updateProductInputSchema>;

// Affiliate input schemas
export const createAffiliateInputSchema = z.object({
  user_id: z.number(),
  commission_rate: z.number().min(0).max(1),
});

export type CreateAffiliateInput = z.infer<typeof createAffiliateInputSchema>;

export const updateAffiliateInputSchema = z.object({
  id: z.number(),
  commission_rate: z.number().min(0).max(1).optional(),
  is_active: z.boolean().optional(),
});

export type UpdateAffiliateInput = z.infer<typeof updateAffiliateInputSchema>;

// Order input schemas
export const createOrderInputSchema = z.object({
  user_id: z.number(),
  affiliate_code: z.string().optional(),
  shipping_address: z.string().min(1),
  items: z.array(z.object({
    product_id: z.number(),
    quantity: z.number().int().positive(),
  })).min(1),
});

export type CreateOrderInput = z.infer<typeof createOrderInputSchema>;

export const updateOrderStatusInputSchema = z.object({
  id: z.number(),
  status: orderStatusSchema,
});

export type UpdateOrderStatusInput = z.infer<typeof updateOrderStatusInputSchema>;

// Cart input schemas
export const addToCartInputSchema = z.object({
  user_id: z.number(),
  product_id: z.number(),
  quantity: z.number().int().positive(),
});

export type AddToCartInput = z.infer<typeof addToCartInputSchema>;

export const updateCartItemInputSchema = z.object({
  id: z.number(),
  quantity: z.number().int().positive(),
});

export type UpdateCartItemInput = z.infer<typeof updateCartItemInputSchema>;

// Query input schemas
export const getUserOrdersInputSchema = z.object({
  user_id: z.number(),
});

export type GetUserOrdersInput = z.infer<typeof getUserOrdersInputSchema>;

export const getAffiliateReportInputSchema = z.object({
  affiliate_id: z.number(),
});

export type GetAffiliateReportInput = z.infer<typeof getAffiliateReportInputSchema>;

export const getProductsInputSchema = z.object({
  category: productCategorySchema.optional(),
  is_active: z.boolean().optional(),
  limit: z.number().int().positive().optional(),
  offset: z.number().int().nonnegative().optional(),
});

export type GetProductsInput = z.infer<typeof getProductsInputSchema>;

// Response schemas for complex queries
export const orderWithItemsSchema = z.object({
  id: z.number(),
  user_id: z.number(),
  affiliate_id: z.number().nullable(),
  total_amount: z.number(),
  status: orderStatusSchema,
  shipping_address: z.string(),
  created_at: z.coerce.date(),
  updated_at: z.coerce.date(),
  items: z.array(z.object({
    id: z.number(),
    product_id: z.number(),
    product_name: z.string(),
    quantity: z.number().int(),
    price: z.number(),
  })),
});

export type OrderWithItems = z.infer<typeof orderWithItemsSchema>;

export const cartWithProductsSchema = z.object({
  items: z.array(z.object({
    id: z.number(),
    product_id: z.number(),
    product_name: z.string(),
    product_price: z.number(),
    product_image_url: z.string().nullable(),
    quantity: z.number().int(),
    created_at: z.coerce.date(),
  })),
  total_amount: z.number(),
});

export type CartWithProducts = z.infer<typeof cartWithProductsSchema>;

export const affiliateReportSchema = z.object({
  affiliate: affiliateSchema,
  commissions: z.array(commissionSchema),
  total_unpaid: z.number(),
  recent_orders: z.array(orderSchema),
});

export type AffiliateReport = z.infer<typeof affiliateReportSchema>;

// Authentication schemas
export const loginInputSchema = z.object({
  email: z.string().email(),
  password: z.string(),
});

export type LoginInput = z.infer<typeof loginInputSchema>;

export const authResponseSchema = z.object({
  user: userSchema,
  token: z.string(),
});

export type AuthResponse = z.infer<typeof authResponseSchema>;