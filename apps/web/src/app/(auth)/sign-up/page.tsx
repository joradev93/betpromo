import { hasUsers, redirectIfLoggedIn } from '@/auth/current.ts';
import { SignUpForm } from '../sign-up-form.tsx';

export default async function SignUpPage() {
  await redirectIfLoggedIn();
  return <SignUpForm closed={await hasUsers()} />;
}
