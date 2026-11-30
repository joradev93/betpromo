import { redirectIfLoggedIn } from '@/auth/current.ts';
import { SignInForm } from '../sign-in-form.tsx';

export default async function SignInPage() {
  await redirectIfLoggedIn();
  return <SignInForm />;
}
