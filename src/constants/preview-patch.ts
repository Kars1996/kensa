/** A small change to show in the settings, so a setting can be seen working. */
export const PREVIEW_PATCH = `diff --git a/src/auth/session.ts b/src/auth/session.ts
index 3f1c2a1..9b7d4e0 100644
--- a/src/auth/session.ts
+++ b/src/auth/session.ts
@@ -1,9 +1,12 @@
 import { users } from '../models/user';
-import { decode } from './jwt';
+import { jwtVerify } from 'jose';
+import { secret } from './keys';

 export async function verifySession(token: string) {
-  const payload = await decode(token);
-  if (!payload) return null;
+  const { payload } = await jwtVerify(token, secret, { algorithms: ['HS256'] });
+  const user = await users.byId(payload.sub);
+	if (!user || user.tokenVersion !== payload.ver) return null; // revoked
-  return users.byId(payload.sub);
+  return user;
 }
`;
