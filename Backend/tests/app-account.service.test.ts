import assert from 'node:assert/strict';
import test from 'node:test';

import { registerAppAccount } from '../src/services/app-account.service.ts';
import type { D1Database, PreparedStatement, SqlResult } from '../src/types/platform.ts';

interface AccountRow {
  user_id: string;
  email: string;
  phone: string;
  name: string;
}

class FakeD1 implements D1Database {
  readonly accountsByUser = new Map<string, AccountRow>();
  readonly emails = new Set<string>();
  readonly phones = new Set<string>();

  prepare(sql: string): PreparedStatement {
    const thisDatabase = this;
    let values: (string | number | null)[] = [];
    return {
      bind(...params) {
        values = params;
        return this;
      },
      async first<T>(): Promise<T | null> {
        const key = String(values[0] ?? '');
        return (thisDatabase.accountsByUser.get(key) as T | undefined) ?? null;
      },
      async all<T>(): Promise<SqlResult<T>> {
        return { success: true, results: [], meta: { changes: 0 } };
      },
      async run(): Promise<SqlResult> {
        if (sql.includes('INSERT INTO app_accounts')) {
          const [userId, email, phone, name] = values.map(String);
          if (thisDatabase.emails.has(email)) {
            throw new Error('UNIQUE constraint failed: app_accounts.email');
          }
          if (thisDatabase.phones.has(phone)) {
            throw new Error('UNIQUE constraint failed: app_accounts.phone');
          }
          thisDatabase.emails.add(email);
          thisDatabase.phones.add(phone);
          thisDatabase.accountsByUser.set(userId, {
            user_id: userId,
            email,
            phone,
            name,
          });
        }
        if (sql.includes('UPDATE app_accounts')) {
          const [email, phone, name, userId] = values.map(String);
          const row = thisDatabase.accountsByUser.get(userId);
          if (row) {
            thisDatabase.emails.delete(row.email);
            thisDatabase.phones.delete(row.phone);
            row.email = email;
            row.phone = phone;
            row.name = name;
            thisDatabase.emails.add(email);
            thisDatabase.phones.add(phone);
          }
        }
        return { success: true, results: [], meta: { changes: 1 } };
      },
    };
  }
}

test('registers a new account and reports it as created', async () => {
  const db = new FakeD1();
  const result = await registerAppAccount(db, {
    userId: 'user-1',
    email: 'Rahul@Example.com',
    phone: '+919876543210',
    name: 'Rahul',
  });

  assert.deepEqual(result, { created: true });
  const row = db.accountsByUser.get('user-1');
  assert.equal(row?.email, 'rahul@example.com');
  assert.equal(row?.phone, '+919876543210');
});

test('a duplicate email is rejected as a conflict', async () => {
  const db = new FakeD1();
  await registerAppAccount(db, {
    userId: 'user-1',
    email: 'same@example.com',
    phone: '+911111111111',
    name: 'One',
  });

  await assert.rejects(
    registerAppAccount(db, {
      userId: 'user-2',
      email: 'same@example.com',
      phone: '+912222222222',
      name: 'Two',
    }),
    { status: 409 },
  );
});

test('a duplicate phone is rejected as a conflict', async () => {
  const db = new FakeD1();
  await registerAppAccount(db, {
    userId: 'user-1',
    email: 'one@example.com',
    phone: '+919999999999',
    name: 'One',
  });

  await assert.rejects(
    registerAppAccount(db, {
      userId: 'user-2',
      email: 'two@example.com',
      phone: '+919999999999',
      name: 'Two',
    }),
    { status: 409 },
  );
});

test('re-registering the same user keeps one record and reports not created', async () => {
  const db = new FakeD1();
  await registerAppAccount(db, {
    userId: 'user-1',
    email: 'same@example.com',
    phone: '+911111111111',
    name: 'Old Name',
  });
  const result = await registerAppAccount(db, {
    userId: 'user-1',
    email: 'same@example.com',
    phone: '+911111111111',
    name: 'New Name',
  });

  assert.deepEqual(result, { created: false });
  assert.equal(db.accountsByUser.size, 1);
  assert.equal(db.accountsByUser.get('user-1')?.name, 'New Name');
});

test('invalid input is rejected before touching the database', async () => {
  const db = new FakeD1();
  await assert.rejects(
    registerAppAccount(db, {
      userId: 'user-1',
      email: 'not-an-email',
      phone: '+911111111111',
      name: 'One',
    }),
    { status: 400 },
  );
  await assert.rejects(
    registerAppAccount(db, {
      userId: 'user-1',
      email: 'one@example.com',
      phone: '12ab',
      name: 'One',
    }),
    { status: 400 },
  );
  // A phone that is not exactly 10 digits after +91 is rejected.
  await assert.rejects(
    registerAppAccount(db, {
      userId: 'user-1',
      email: 'one@example.com',
      phone: '+9112345',
      name: 'One',
    }),
    { status: 400 },
  );
  assert.equal(db.accountsByUser.size, 0);
});