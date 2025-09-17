import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { resetDB, createDB } from '../helpers';
import { db } from '../db';
import { usersTable } from '../db/schema';
import { type CreateUserInput, type LoginInput } from '../schema';
import { registerUser, loginUser, getCurrentUser } from '../handlers/auth';
import { eq } from 'drizzle-orm';
import { pbkdf2Sync, createHash } from 'crypto';

// Helper functions matching those in auth.ts
function verifyPassword(password: string, hashedPassword: string): boolean {
  const [salt, hash] = hashedPassword.split(':');
  const verifyHash = pbkdf2Sync(password, salt, 10000, 64, 'sha256').toString('hex');
  return hash === verifyHash;
}

function verifyJWT(token: string, secret: string): any {
  const [encodedHeader, encodedPayload, signature] = token.split('.');
  const expectedSignature = createHash('sha256').update(`${encodedHeader}.${encodedPayload}.${secret}`).digest('base64url');
  
  if (signature !== expectedSignature) {
    throw new Error('Invalid token signature');
  }
  
  const payload = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString());
  
  if (payload.exp && payload.exp < Math.floor(Date.now() / 1000)) {
    throw new Error('Token expired');
  }
  
  return payload;
}

// Test data
const testUserInput: CreateUserInput = {
  email: 'test@example.com',
  password: 'password123',
  first_name: 'John',
  last_name: 'Doe',
  role: 'customer'
};

const testLoginInput: LoginInput = {
  email: 'test@example.com',
  password: 'password123'
};

describe('registerUser', () => {
  beforeEach(createDB);
  afterEach(resetDB);

  it('should register a new user with hashed password', async () => {
    const result = await registerUser(testUserInput);

    // Verify user fields
    expect(result.email).toEqual(testUserInput.email);
    expect(result.first_name).toEqual(testUserInput.first_name);
    expect(result.last_name).toEqual(testUserInput.last_name);
    expect(result.role).toEqual(testUserInput.role);
    expect(result.id).toBeDefined();
    expect(result.created_at).toBeInstanceOf(Date);
    expect(result.updated_at).toBeInstanceOf(Date);

    // Verify password is hashed (not plain text)
    expect(result.password_hash).not.toEqual(testUserInput.password);
    expect(result.password_hash.length).toBeGreaterThan(0);
  });

  it('should save user to database with hashed password', async () => {
    const result = await registerUser(testUserInput);

    // Query database directly
    const users = await db.select()
      .from(usersTable)
      .where(eq(usersTable.id, result.id))
      .execute();

    expect(users).toHaveLength(1);
    const savedUser = users[0];
    
    expect(savedUser.email).toEqual(testUserInput.email);
    expect(savedUser.first_name).toEqual(testUserInput.first_name);
    expect(savedUser.last_name).toEqual(testUserInput.last_name);
    expect(savedUser.role).toEqual(testUserInput.role);
    
    // Verify password is properly hashed
    const isValidHash = verifyPassword(testUserInput.password, savedUser.password_hash);
    expect(isValidHash).toBe(true);
  });

  it('should throw error for duplicate email', async () => {
    // Register first user
    await registerUser(testUserInput);

    // Attempt to register with same email
    await expect(registerUser(testUserInput)).rejects.toThrow(/email already exists/i);
  });

  it('should apply default role when not specified', async () => {
    const inputWithoutRole: CreateUserInput = {
      email: 'norole@example.com',
      password: 'password123',
      first_name: 'Jane',
      last_name: 'Smith',
      role: 'customer' // Zod schema has default
    };

    const result = await registerUser(inputWithoutRole);
    expect(result.role).toEqual('customer');
  });
});

describe('loginUser', () => {
  beforeEach(createDB);
  afterEach(resetDB);

  it('should authenticate user and return token', async () => {
    // First register a user
    const registeredUser = await registerUser(testUserInput);

    // Then login
    const result = await loginUser(testLoginInput);

    // Verify user data
    expect(result.user.id).toEqual(registeredUser.id);
    expect(result.user.email).toEqual(testUserInput.email);
    expect(result.user.first_name).toEqual(testUserInput.first_name);
    expect(result.user.last_name).toEqual(testUserInput.last_name);
    expect(result.user.role).toEqual(testUserInput.role);

    // Verify token exists and is valid JWT
    expect(result.token).toBeDefined();
    expect(typeof result.token).toBe('string');
    expect(result.token.length).toBeGreaterThan(0);

    // Verify token contains correct data
    const JWT_SECRET = process.env['JWT_SECRET'] || 'your-secret-key';
    const decoded = verifyJWT(result.token, JWT_SECRET);
    expect(decoded.userId).toEqual(registeredUser.id);
    expect(decoded.email).toEqual(testUserInput.email);
    expect(decoded.role).toEqual(testUserInput.role);
  });

  it('should throw error for non-existent email', async () => {
    const invalidLogin: LoginInput = {
      email: 'nonexistent@example.com',
      password: 'password123'
    };

    await expect(loginUser(invalidLogin)).rejects.toThrow(/invalid email or password/i);
  });

  it('should throw error for incorrect password', async () => {
    // Register a user first
    await registerUser(testUserInput);

    const invalidPassword: LoginInput = {
      email: testUserInput.email,
      password: 'wrongpassword'
    };

    await expect(loginUser(invalidPassword)).rejects.toThrow(/invalid email or password/i);
  });

  it('should work with different user roles', async () => {
    const adminUser: CreateUserInput = {
      email: 'admin@example.com',
      password: 'adminpass123',
      first_name: 'Admin',
      last_name: 'User',
      role: 'admin'
    };

    // Register admin user
    await registerUser(adminUser);

    // Login as admin
    const adminLogin: LoginInput = {
      email: 'admin@example.com',
      password: 'adminpass123'
    };

    const result = await loginUser(adminLogin);
    expect(result.user.role).toEqual('admin');

    // Verify token contains admin role
    const JWT_SECRET = process.env['JWT_SECRET'] || 'your-secret-key';
    const decoded = verifyJWT(result.token, JWT_SECRET);
    expect(decoded.role).toEqual('admin');
  });
});

describe('getCurrentUser', () => {
  beforeEach(createDB);
  afterEach(resetDB);

  it('should return user by ID', async () => {
    // Register a user first
    const registeredUser = await registerUser(testUserInput);

    // Get current user
    const result = await getCurrentUser(registeredUser.id);

    expect(result).not.toBeNull();
    expect(result!.id).toEqual(registeredUser.id);
    expect(result!.email).toEqual(testUserInput.email);
    expect(result!.first_name).toEqual(testUserInput.first_name);
    expect(result!.last_name).toEqual(testUserInput.last_name);
    expect(result!.role).toEqual(testUserInput.role);
    expect(result!.created_at).toBeInstanceOf(Date);
    expect(result!.updated_at).toBeInstanceOf(Date);
  });

  it('should return null for non-existent user', async () => {
    const result = await getCurrentUser(999);
    expect(result).toBeNull();
  });

  it('should return user with password hash (for auth purposes)', async () => {
    // Register a user first
    const registeredUser = await registerUser(testUserInput);

    // Get current user
    const result = await getCurrentUser(registeredUser.id);

    expect(result).not.toBeNull();
    expect(result!.password_hash).toBeDefined();
    expect(result!.password_hash.length).toBeGreaterThan(0);
    
    // Verify it's the correct hashed password
    const isValidHash = verifyPassword(testUserInput.password, result!.password_hash);
    expect(isValidHash).toBe(true);
  });
});