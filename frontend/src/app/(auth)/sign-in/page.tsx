import type { Metadata } from 'next';
import Link from 'next/link';
import { SignInForm } from '@/features/auth/components/sign-in-form';

export const metadata: Metadata = { title: 'Sign in' };

export default function SignInPage() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="font-display text-3xl text-ink">Sign in</h1>
        <p className="text-sm text-ink/70">Pick up where you left off.</p>
      </div>
      <SignInForm />
      <p className="text-sm text-ink/70">
        New to Wayfare?{' '}
        <Link href="/sign-up" className="font-medium text-teal underline-offset-4 hover:underline">
          Create an account
        </Link>
      </p>
    </div>
  );
}
