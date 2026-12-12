/**
 * NextAuth route handlers for App Router.
 * Maps to /api/auth/[...nextauth]
 */

import { handlers } from "../../../../lib/auth/auth";

export const { GET, POST } = handlers;
