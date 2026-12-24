import { usernameClient } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";

// No baseURL: requests go to /api/auth on whatever origin the app was opened from.
export const authClient = createAuthClient({ plugins: [usernameClient()] });
