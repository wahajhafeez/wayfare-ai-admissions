import type { AuthContext } from './auth-context.js';

// Express merges this global interface into its own Request type. Augmenting the global namespace
// (rather than the `express-serve-static-core` module) does not depend on a transitive package.
declare global {
  namespace Express {
    interface Request {
      requestId?: string;
      auth?: AuthContext;
    }
  }
}
