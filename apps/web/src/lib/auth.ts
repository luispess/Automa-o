import NextAuth from "next-auth";
import Google from "next-auth/providers/google";
import { getSessionCookieOptions, isAllowedOperatorEmail } from "@automator/shared";

const cookieSecurity = getSessionCookieOptions(process.env.NODE_ENV === "production");

export const { handlers, auth, signIn, signOut } = NextAuth({
  providers: [
    Google({
      clientId: process.env.GOOGLE_CLIENT_ID ?? "",
      clientSecret: process.env.GOOGLE_CLIENT_SECRET ?? "",
    }),
  ],
  session: {
    strategy: "jwt",
  },
  cookies: {
    sessionToken: {
      name:
        process.env.NODE_ENV === "production"
          ? "__Secure-authjs.session-token"
          : "authjs.session-token",
      options: cookieSecurity,
    },
  },
  callbacks: {
    async signIn({ profile }) {
      return isAllowedOperatorEmail(
        {
          email: profile?.email ?? null,
          emailVerified:
            typeof profile?.email_verified === "boolean" ? profile.email_verified : null,
        },
        process.env.ALLOWED_USER_EMAIL
      );
    },
    async jwt({ token, user }) {
      if (user?.id) token.sub = user.id;
      return token;
    },
    async session({ session, token }) {
      if (session.user && token.sub) {
        session.user.id = token.sub;
      }
      return session;
    },
  },
  pages: {
    signIn: "/login",
  },
});
