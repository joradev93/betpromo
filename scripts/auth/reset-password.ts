/**
 * pnpm auth:reset-password <email>
 *
 * The only password reset path in the MVP (no email is ever sent). Reads the new password
 * twice with echo off, writes a new hash and ends that user's sessions.
 * Prints only "Password changed." or the reason.
 */
import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';
import pg from 'pg';
import { databaseUrl } from '../../db/config.ts';
import { MIN_PASSWORD_LENGTH, setPassword } from '../../apps/web/src/auth/accounts.ts';

/** Asks one question on the terminal. The typed answer is not echoed. */
function askHidden(question: string): Promise<string> {
  let muted = false;
  const output = new Writable({
    write(chunk, _encoding, done) {
      if (!muted) process.stdout.write(chunk);
      done();
    },
  });
  const rl = createInterface({ input: process.stdin, output, terminal: true });
  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      rl.close();
      process.stdout.write('\n');
      resolve(answer);
    });
    muted = true;
  });
}

async function main(): Promise<number> {
  const email = process.argv[2];
  if (!email) {
    console.error('Usage: pnpm auth:reset-password <email>');
    return 1;
  }
  const first = await askHidden('New password: ');
  if (first.length < MIN_PASSWORD_LENGTH) {
    console.error(`The password must have at least ${MIN_PASSWORD_LENGTH} characters.`);
    return 1;
  }
  const second = await askHidden('Repeat the new password: ');
  if (first !== second) {
    console.error('The two passwords do not match.');
    return 1;
  }
  const client = new pg.Client({ connectionString: databaseUrl() });
  await client.connect();
  try {
    if (!(await setPassword(client, email, first))) {
      console.error('No account has that email.');
      return 1;
    }
  } finally {
    await client.end();
  }
  console.log('Password changed.');
  return 0;
}

process.exitCode = await main();
