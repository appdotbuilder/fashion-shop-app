import { initTRPC } from '@trpc/server';
import { createHTTPServer } from '@trpc/server/adapters/standalone';
import 'dotenv/config';
import cors from 'cors';
import superjson from 'superjson';
import { z } from 'zod';

// Import schema types
import {
  createUserInputSchema,
  loginInputSchema,
  createProductInputSchema,
  updateProductInputSchema,
  getProductsInputSchema,
  addToCartInputSchema,
  updateCartItemInputSchema,
  createOrderInputSchema,
  updateOrderStatusInputSchema,
  getUserOrdersInputSchema,
  createAffiliateInputSchema,
  updateAffiliateInputSchema,
  getAffiliateReportInputSchema,
} from './schema';

// Import handlers
import { registerUser, loginUser, getCurrentUser } from './handlers/auth';
import { 
  createProduct, 
  getProducts, 
  getProductById, 
  updateProduct, 
  deleteProduct 
} from './handlers/products';
import { 
  addToCart, 
  getCart, 
  updateCartItem, 
  removeFromCart, 
  clearCart 
} from './handlers/cart';
import { 
  createOrder, 
  getUserOrders, 
  getOrderById, 
  updateOrderStatus, 
  getAllOrders 
} from './handlers/orders';
import { 
  createAffiliate, 
  getAffiliateByCode, 
  getAffiliateByUserId, 
  updateAffiliate, 
  getAffiliateReport, 
  getAllAffiliates 
} from './handlers/affiliates';
import { 
  getCommissionsByAffiliate, 
  markCommissionAsPaid, 
  getUnpaidCommissions, 
  getCommissionById, 
  getTotalCommissionsForAffiliate 
} from './handlers/commissions';
import { 
  getSalesReport, 
  getDashboardStats, 
  getAllUsers, 
  updateUserRole, 
  getOrderAnalytics 
} from './handlers/admin';

const t = initTRPC.create({
  transformer: superjson,
});

const publicProcedure = t.procedure;
const router = t.router;

const appRouter = router({
  // Health check
  healthcheck: publicProcedure.query(() => {
    return { status: 'ok', timestamp: new Date().toISOString() };
  }),

  // Authentication routes
  auth: router({
    register: publicProcedure
      .input(createUserInputSchema)
      .mutation(({ input }) => registerUser(input)),
    
    login: publicProcedure
      .input(loginInputSchema)
      .mutation(({ input }) => loginUser(input)),
    
    getCurrentUser: publicProcedure
      .input(z.object({ userId: z.number() }))
      .query(({ input }) => getCurrentUser(input.userId)),
  }),

  // Product routes
  products: router({
    create: publicProcedure
      .input(createProductInputSchema)
      .mutation(({ input }) => createProduct(input)),
    
    getAll: publicProcedure
      .input(getProductsInputSchema.optional())
      .query(({ input }) => getProducts(input)),
    
    getById: publicProcedure
      .input(z.object({ id: z.number() }))
      .query(({ input }) => getProductById(input.id)),
    
    update: publicProcedure
      .input(updateProductInputSchema)
      .mutation(({ input }) => updateProduct(input)),
    
    delete: publicProcedure
      .input(z.object({ id: z.number() }))
      .mutation(({ input }) => deleteProduct(input.id)),
  }),

  // Cart routes
  cart: router({
    add: publicProcedure
      .input(addToCartInputSchema)
      .mutation(({ input }) => addToCart(input)),
    
    get: publicProcedure
      .input(z.object({ userId: z.number() }))
      .query(({ input }) => getCart(input.userId)),
    
    updateItem: publicProcedure
      .input(updateCartItemInputSchema)
      .mutation(({ input }) => updateCartItem(input)),
    
    removeItem: publicProcedure
      .input(z.object({ cartItemId: z.number() }))
      .mutation(({ input }) => removeFromCart(input.cartItemId)),
    
    clear: publicProcedure
      .input(z.object({ userId: z.number() }))
      .mutation(({ input }) => clearCart(input.userId)),
  }),

  // Order routes
  orders: router({
    create: publicProcedure
      .input(createOrderInputSchema)
      .mutation(({ input }) => createOrder(input)),
    
    getUserOrders: publicProcedure
      .input(getUserOrdersInputSchema)
      .query(({ input }) => getUserOrders(input)),
    
    getById: publicProcedure
      .input(z.object({ orderId: z.number() }))
      .query(({ input }) => getOrderById(input.orderId)),
    
    updateStatus: publicProcedure
      .input(updateOrderStatusInputSchema)
      .mutation(({ input }) => updateOrderStatus(input)),
    
    getAll: publicProcedure
      .query(() => getAllOrders()),
  }),

  // Affiliate routes
  affiliates: router({
    create: publicProcedure
      .input(createAffiliateInputSchema)
      .mutation(({ input }) => createAffiliate(input)),
    
    getByCode: publicProcedure
      .input(z.object({ affiliateCode: z.string() }))
      .query(({ input }) => getAffiliateByCode(input.affiliateCode)),
    
    getByUserId: publicProcedure
      .input(z.object({ userId: z.number() }))
      .query(({ input }) => getAffiliateByUserId(input.userId)),
    
    update: publicProcedure
      .input(updateAffiliateInputSchema)
      .mutation(({ input }) => updateAffiliate(input)),
    
    getReport: publicProcedure
      .input(getAffiliateReportInputSchema)
      .query(({ input }) => getAffiliateReport(input)),
    
    getAll: publicProcedure
      .query(() => getAllAffiliates()),
  }),

  // Commission routes
  commissions: router({
    getByAffiliate: publicProcedure
      .input(z.object({ affiliateId: z.number() }))
      .query(({ input }) => getCommissionsByAffiliate(input.affiliateId)),
    
    markAsPaid: publicProcedure
      .input(z.object({ commissionId: z.number() }))
      .mutation(({ input }) => markCommissionAsPaid(input.commissionId)),
    
    getUnpaid: publicProcedure
      .query(() => getUnpaidCommissions()),
    
    getById: publicProcedure
      .input(z.object({ commissionId: z.number() }))
      .query(({ input }) => getCommissionById(input.commissionId)),
    
    getTotalsForAffiliate: publicProcedure
      .input(z.object({ affiliateId: z.number() }))
      .query(({ input }) => getTotalCommissionsForAffiliate(input.affiliateId)),
  }),

  // Admin routes
  admin: router({
    getSalesReport: publicProcedure
      .query(() => getSalesReport()),
    
    getDashboardStats: publicProcedure
      .query(() => getDashboardStats()),
    
    getAllUsers: publicProcedure
      .query(() => getAllUsers()),
    
    updateUserRole: publicProcedure
      .input(z.object({ 
        userId: z.number(), 
        role: z.enum(['customer', 'affiliate', 'admin']) 
      }))
      .mutation(({ input }) => updateUserRole(input.userId, input.role)),
    
    getOrderAnalytics: publicProcedure
      .input(z.object({ days: z.number().optional() }))
      .query(({ input }) => getOrderAnalytics(input?.days)),
  }),
});

export type AppRouter = typeof appRouter;

async function start() {
  const port = process.env['SERVER_PORT'] || 2022;
  const server = createHTTPServer({
    middleware: (req, res, next) => {
      cors()(req, res, next);
    },
    router: appRouter,
    createContext() {
      return {};
    },
  });
  server.listen(port);
  console.log(`TRPC server listening at port: ${port}`);
}

start();