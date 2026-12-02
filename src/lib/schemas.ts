/* Twodo · form validation (Zod Mini: the same checks and messages, a fraction of the code). Messages match the app's own wording. */
import * as z from 'zod/mini';
import { USERNAME_RE } from './firebase';

const email = z.string().check(z.trim(), z.regex(/^\S+@\S+\.\S+$/, 'Enter a valid email.'), z.maxLength(254, 'Enter a valid email.'));
export const SignInForm = z.object({ email, password: z.string().check(z.minLength(1, 'Enter your password.'), z.maxLength(1024)) });
export const SignUpForm = z.object({ email, password: z.string().check(z.minLength(8, 'Use at least 8 characters.'), z.maxLength(1024)) });
export const CreateAccountForm = z.object({
  name: z.string().check(z.trim(), z.minLength(1, 'Enter your name.'), z.maxLength(24)),
  partner: z.string().check(z.trim(), z.maxLength(24)),
  email,
  password: z.string().check(z.minLength(8, 'Use at least 8 characters for your password.'), z.maxLength(1024)),
});
export const Username = z.string().check(z.regex(USERNAME_RE, 'Use 3–20 letters, numbers, dots or underscores.'));
/** first problem as a sentence, or '' when the form is fine */
export const firstError = (r: { success: boolean; error?: { issues: { message: string }[] } }): string => (r.success ? '' : r.error!.issues[0].message);
