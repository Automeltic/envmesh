import { Router, Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';

export const authRouter = Router();

const JWT_SECRET = process.env.JWT_SECRET || 'envmesh-dev-secret';
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '24h';

authRouter.post('/register', async (req: Request, res: Response) => {
  try {
    const { email, password, displayName } = req.body;
    if (!email || !password) {
      res.status(400).json({
        error: { code: 'validation-error', message: 'Email and password are required' },
      });
      return;
    }

    const db = (req as any).db;
    const existing = db.getUserByEmail(email);
    if (existing) {
      res.status(409).json({
        error: { code: 'conflict', message: 'User with this email already exists' },
      });
      return;
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const user = db.createUser(email, displayName || email.split('@')[0], passwordHash);

    const token = jwt.sign({ id: user.id, email: user.email }, JWT_SECRET, {
      expiresIn: JWT_EXPIRES_IN as any,
    });

    res.status(201).json({
      token,
      user: { id: user.id, email: user.email, displayName: user.displayName },
    });
  } catch (err: any) {
    res.status(500).json({
      error: { code: 'internal-error', message: err.message },
    });
  }
});

authRouter.post('/login', async (req: Request, res: Response) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      res.status(400).json({
        error: { code: 'validation-error', message: 'Email and password are required' },
      });
      return;
    }

    const db = (req as any).db;
    const user = db.getUserByEmail(email);
    if (!user || !user.passwordHash) {
      res.status(401).json({
        error: { code: 'invalid-credentials', message: 'Invalid email or password' },
      });
      return;
    }

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      res.status(401).json({
        error: { code: 'invalid-credentials', message: 'Invalid email or password' },
      });
      return;
    }

    const token = jwt.sign({ id: user.id, email: user.email }, JWT_SECRET, {
      expiresIn: JWT_EXPIRES_IN as any,
    });

    res.json({
      token,
      user: { id: user.id, email: user.email, displayName: user.displayName },
    });
  } catch (err: any) {
    res.status(500).json({
      error: { code: 'internal-error', message: err.message },
    });
  }
});
