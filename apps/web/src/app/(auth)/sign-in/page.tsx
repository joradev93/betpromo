import { hasUsers, redirectIfLoggedIn } from '@/auth/current.ts';
import { SignInForm } from '../sign-in-form.tsx';

export default async function SignInPage() {
  await redirectIfLoggedIn();
  // Sign-up is open only until the first account exists, so the link is shown only until then.
  return <SignInForm signUpOpen={!(await hasUsers())} />;
}
