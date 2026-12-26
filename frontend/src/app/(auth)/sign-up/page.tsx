import type { Metadata } from 'next';
import Link from 'next/link';
import { SignUpForm } from '@/features/auth/components/sign-up-form';

export const metadata: Metadata = { title: 'Create your account' };

export default function SignUpPage() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="font-display text-3xl text-ink">Create your account</h1>
        <p className="text-sm text-ink/70">
          See exactly where you stand for European programs, and what to do next. Wayfare never
          promises admission — it shows you what&apos;s verified and what&apos;s missing.
        </p>
      </div>
      <SignUpForm />
      <p className="text-sm text-ink/70">
        Already have an account?{' '}
        <Link href="/sign-in" className="font-medium text-teal underline-offset-4 hover:underline">
          Sign in
        </Link>
      </p>
    </div>
  );
}
