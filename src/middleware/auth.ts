import { Request, Response, NextFunction } from 'express'

export function authMiddleware(req: Request, _res: Response, next: NextFunction) {
  // JWT passthrough for now — will be implemented when auth is configured
  const token = req.headers.authorization?.replace('Bearer ', '')
  if (token) {
    (req as any).userId = 'authenticated-user'
  }
  next()
}
