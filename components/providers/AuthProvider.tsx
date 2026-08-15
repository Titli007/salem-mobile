/**
 * AuthProvider Component
 *
 * Provides authentication state to avoid duplicate useAuth calls.
 * Wraps the app to ensure single auth state management.
 */

import React, { createContext, useContext } from "react";
import { useAuth } from "@/hooks/useAuth";

interface AuthContextValue {
  session: ReturnType<typeof useAuth>["session"];
  user: ReturnType<typeof useAuth>["user"];
  isLoading: ReturnType<typeof useAuth>["isLoading"];
  isAuthenticated: ReturnType<typeof useAuth>["isAuthenticated"];
  signIn: ReturnType<typeof useAuth>["signIn"];
  signUp: ReturnType<typeof useAuth>["signUp"];
  signOut: ReturnType<typeof useAuth>["signOut"];
  resetPassword: ReturnType<typeof useAuth>["resetPassword"];
  updatePassword: ReturnType<typeof useAuth>["updatePassword"];
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuthContext() {
  const context = useContext(AuthContext);
  if (!context) {
    console.error("useAuthContext must be used within AuthProvider. Context is null.");
    // Return a safe fallback instead of throwing error to prevent crashes
    return {
      session: null,
      user: null,
      isLoading: true,
      isAuthenticated: false,
      signIn: async () => ({ success: false, error: "Context not available" }),
      signUp: async () => ({ success: false, error: "Context not available" }),
      signOut: async () => {},
      resetPassword: async () => {},
      updatePassword: async () => {},
    };
  }
  return context;
}

interface AuthProviderProps {
  children: React.ReactNode;
}

export function AuthProvider({ children }: AuthProviderProps) {
  const auth = useAuth();
  
  // Debug logging to track provider state
  console.log("[AuthProvider] Rendering with auth state:", {
    hasSession: !!auth.session,
    hasUser: !!auth.user,
    isLoading: auth.isLoading,
    isAuthenticated: auth.isAuthenticated,
  });

  return (
    <AuthContext.Provider value={auth}>
      {children}
    </AuthContext.Provider>
  );
}