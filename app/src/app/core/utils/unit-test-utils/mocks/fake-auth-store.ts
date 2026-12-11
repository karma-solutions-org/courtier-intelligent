import { signal } from '@angular/core';
import { AuthUser } from '../../../providers/authentication.provider';

/** Faux AuthStore pour les tests des pages d'accès : seulement ce que leurs conteneurs lisent et appellent. */
export function fakeAuthStore(user: Partial<AuthUser> | null = null) {
  return {
    user: signal<Partial<AuthUser> | null>(user),
    isAuthenticated: signal(user !== null),
    isPending: signal(false),
    error: signal<string | null>(null),
    verificationEmailSent: signal(false),
    resetEmailSent: signal(false),
    sessionNotice: signal<string | null>(null),
    redirectUrl: signal<string | null>(null),
    resetStatus: vi.fn(),
    signIn: vi.fn(),
    signUp: vi.fn(),
    signOut: vi.fn(),
    createCabinet: vi.fn(),
    resendEmailVerification: vi.fn(),
    watchEmailVerification: vi.fn(),
    sendPasswordReset: vi.fn(),
    setRedirectUrl: vi.fn(),
    pendingCabinetName: vi.fn(() => 'Cabinet Martin'),
  };
}

export type FakeAuthStore = ReturnType<typeof fakeAuthStore>;
