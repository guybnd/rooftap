import { describe, expect, it } from 'vitest';
import {
  accountNameFromFile,
  csvAccountId,
  csvClosingBalance,
  csvDate,
  csvDateSpan,
  csvLooksFlipped,
  csvTransactionIds,
  matchCsvTransactions,
  CSV_READING,
  guessDateOrder,
  parseCsv,
  parseMoneyCents,
  readBankCsv,
} from './bank-csv';

describe('parseCsv', () => {
  it('reads quoted cells, doubled quotes, CRLF and a BOM', () => {
    expect(parseCsv('﻿a,"b, c","say ""hi"""\r\n1,2,3\r\n\r\n')).toEqual([
      ['a', 'b, c', 'say "hi"'],
      ['1', '2', '3'],
    ]);
  });

  it('finds a semicolon or tab between cells', () => {
    expect(parseCsv('a;b;c\n1;2;3')).toEqual([['a', 'b', 'c'], ['1', '2', '3']]);
    expect(parseCsv('a\tb\n1\t2')).toEqual([['a', 'b'], ['1', '2']]);
  });
});

describe('parseMoneyCents', () => {
  it.each([
    ['12.50', 1250],
    ['-12.50', -1250],
    ['+1,234.56', 123456],
    ['$1,234.56', 123456],
    ['-$4.00', -400],
    ['(7.25)', -725],
    ['12.00 DR', -1200],
    ['12.00 CR', 1200],
    ['12,50', 1250],
    ['1.234,50', 123450],
    ['AUD 3.10', 310],
    ['5', 500],
  ])('%s is %d cents', (cell, cents) => {
    expect(parseMoneyCents(cell)).toBe(cents);
  });

  it.each(['', 'Amount', 'WOOLWORTHS 1234', '12/03/2026'])('%s is not money', (cell) => {
    expect(parseMoneyCents(cell)).toBeNull();
  });
});

describe('dates', () => {
  it('reads day first by default, month first when a value proves it, and year first', () => {
    expect(guessDateOrder(['03/04/2026', '05/04/2026'])).toEqual({ order: 'dmy', unsure: true });
    expect(guessDateOrder(['03/04/2026', '12/31/2026'])).toEqual({ order: 'mdy', unsure: false });
    expect(guessDateOrder(['2026-04-03'])).toEqual({ order: 'ymd', unsure: false });
    expect(csvDate('03/04/2026', 'dmy')).toBe('2026-04-03');
    expect(csvDate('12/31/2026', 'mdy')).toBe('2026-12-31');
    expect(csvDate('2026-04-03T10:00:00', 'ymd')).toBe('2026-04-03');
    expect(csvDate('3/4/26', 'dmy')).toBe('2026-04-03');
    expect(csvDate('31/02/2026', 'dmy')).toBeNull();
  });

  it.each(['23 Dec 26', '23 Dec 2026', '23-Dec-2026', '23 December 2026', 'Dec 23, 2026', '23DEC2026'])('reads a date with its month in words: %s', (cell) => {
    expect(csvDate(cell, 'dmy')).toBe('2026-12-23');
    expect(csvDate(cell, 'mdy')).toBe('2026-12-23');
  });

  it('does not take words that look a bit like a date', () => {
    for (const cell of ['31 Feb 2026', '7 Eleven 2026', 'Mark 12 26 x', 'Dec 2026']) expect(csvDate(cell, 'dmy')).toBeNull();
  });
});

describe('a statement from the first days of a month', () => {
  const text = 'Date,Description,Amount\n12/05/2026,Target,-20.00\n12/03/2026,Costco,-120.00\n12/01/2026,Rent,-1200.00\n';

  it("is read the way the household's region writes dates", () => {
    expect(readBankCsv(text, 'US')!.transactions.map((t) => t.date)).toEqual(['2026-12-05', '2026-12-03', '2026-12-01']);
    expect(readBankCsv(text, 'AU')!.transactions.map((t) => t.date)).toEqual(['2026-05-12', '2026-03-12', '2026-01-12']);
  });

  it('lets the person change the order, and only when it is a guess', async () => {
    const { withCsvDateOrder } = await import('./use-bank-import');
    const read = readBankCsv(text, 'AU')!;
    expect(read.mapping.dateOrderUnsure).toBe(true);
    const draft = { fileName: 'x.csv', rows: parseCsv(text), read, accountName: 'X', joint: false, flipped: false };
    expect(withCsvDateOrder(draft, 'mdy').read.transactions[0].date).toBe('2026-12-05');
    expect(readBankCsv(`${text}12/31/2026,Gym,-9.00\n`, 'AU')!.mapping).toMatchObject({ dateOrder: 'mdy', dateOrderUnsure: false });
  });
});

describe("the payee's column", () => {
  const first = (text: string) => readBankCsv(text)?.transactions[0];

  it.each([
    ['Chase', 'Details,Posting Date,Description,Amount,Type,Balance,Check or Slip #\nDEBIT,12/23/2026,"SHOP 123",-5.75,DEBIT_CARD,1000.00,\nCREDIT,12/22/2026,PAYROLL,2000.00,ACH_CREDIT,1005.75,'],
    ['a reference before the description', 'Transaction Date,Reference,Description,Amount\n23/12/2026,000123,SHOP 123,-5.75'],
    ['Bank of America card', 'Posted Date,Reference Number,Payee,Address,Amount\n12/23/2026,2469216,SHOP 123,SEATTLE,-5.75'],
    ['NAB', 'Date,Amount,Account Number,,Transaction Type,Transaction Details,Balance,Category,Merchant Name\n23 Dec 26,-5.75,1234,,MISCELLANEOUS DEBIT,SHOP 123,100.00,Eating out,'],
    ['Westpac', 'Bank Account,Date,Narrative,Debit Amount,Credit Amount,Balance,Categories,Serial\n1234,23/12/2026,SHOP 123,5.75,,100.00,PAYMENT,'],
    ['ANZ in New Zealand', 'Type,Details,Particulars,Code,Reference,Amount,Date\nEft-Pos,SHOP 123,4835,,261223,-5.75,23/12/2026'],
    ['ASB', 'Date,Unique Id,Tran Type,Cheque Number,Payee,Memo,Amount\n2026/12/23,2026122301,EFTPOS,,SHOP 123,CARD 4835,-5.75'],
    ['Monzo', 'Transaction ID,Date,Time,Type,Name,Emoji,Category,Amount,Currency,Notes and #tags,Address,Receipt,Description\ntx_1,23/12/2026,10:00:00,Card payment,SHOP 123,,Groceries,-5.75,GBP,,1 High St,,SHOP 123 STORES 4835 LONDON GBR'],
  ])('is the one with the name: %s', (_bank, text) => {
    expect(first(text)).toMatchObject({ date: '2026-12-23', description: 'SHOP 123', amountCents: -575 });
  });
});

describe('csvClosingBalance', () => {
  const t = (date: string, amountCents: number, balanceCents: number | null) => ({ date, description: 'x', amountCents, balanceCents });
  // 1050 at the start, then -80 and -50 and +80 on the last day: 1000.
  const oldestFirst = [t('2026-12-20', -5_000, 105_000), t('2026-12-23', -8_000, 97_000), t('2026-12-23', -5_000, 92_000), t('2026-12-23', 8_000, 100_000)];

  it('is the balance after the last payment, whichever way the file runs', () => {
    expect(csvClosingBalance(oldestFirst)).toEqual({ date: '2026-12-23', balanceCents: 100_000 });
    expect(csvClosingBalance([...oldestFirst].reverse())).toEqual({ date: '2026-12-23', balanceCents: 100_000 });
    expect(csvClosingBalance([...oldestFirst.slice(1)].reverse())?.balanceCents).toBe(100_000);
  });

  it('is unknown when the last day has none', () => {
    expect(csvClosingBalance([t('2026-12-23', -1, null)])).toBeNull();
    expect(csvClosingBalance([])).toBeNull();
  });
});

describe('readBankCsv', () => {
  it('reads a CSV with no header: date, amount, description, balance', () => {
    const text = [
      '27/10/2026,"-12.50","WOOLWORTHS 1234 SYDNEY","+1,000.00"',
      '28/10/2026,"+2,000.00","Salary ACME PTY LTD","+3,000.00"',
      '28/10/2026,"-80.00","ORIGIN ENERGY 0400","+2,920.00"',
    ].join('\n');
    const read = readBankCsv(text)!;
    expect(read.mapping).toMatchObject({ header: false, date: 0, amount: 1, description: 2, balance: 3 });
    expect(read.transactions[0]).toEqual({ date: '2026-10-27', description: 'WOOLWORTHS 1234 SYDNEY', amountCents: -1250, balanceCents: 100000 });
    expect(read.skipped).toBe(0);
  });

  it('reads debit and credit columns from a header', () => {
    const text = [
      'Bank Account,Date,Narrative,Debit Amount,Credit Amount,Balance,Categories,Serial',
      '032000123456,28/10/2026,DEBIT CARD PURCHASE COLES,45.10,,954.90,POS,',
      '032000123456,29/10/2026,DEPOSIT FROM SAM,,100.00,1054.90,DEP,',
    ].join('\n');
    const read = readBankCsv(text)!;
    expect(read.mapping).toMatchObject({ header: true, date: 1, description: 2, debit: 3, credit: 4, balance: 5, amount: null });
    expect(read.transactions.map((t) => t.amountCents)).toEqual([-4510, 10000]);
  });

  it('reads an amount column by name and month-first dates', () => {
    const text = ['Posted Date,Payee,Amount', '10/30/2026,Netflix,-15.99', '10/13/2026,Refund,4.00', 'Total,,-11.99'].join('\n');
    const read = readBankCsv(text)!;
    expect(read.mapping.dateOrder).toBe('mdy');
    expect(read.transactions).toHaveLength(2);
    expect(read.transactions[0]).toMatchObject({ date: '2026-10-30', description: 'Netflix', amountCents: -1599 });
    expect(read.skipped).toBe(1);
  });

  it('gives up on a file with no dates', () => {
    expect(readBankCsv('name,age\nSam,4')).toBeNull();
  });
});

describe('payments saved before the way of reading changed', () => {
  const chase = 'Details,Posting Date,Description,Amount\nDEBIT,12/05/2026,SHOP 123,-5.75\nDEBIT,12/05/2026,GYM,-5.75\nCREDIT,12/03/2026,PAYROLL,2000.00';
  const read = readBankCsv(chase, 'US')!.transactions;
  // What the app took then: the first column called anything like a payee, day first.
  const before = [['2026-05-12', 'DEBIT', -575], ['2026-05-12', 'DEBIT', -575], ['2026-03-12', 'CREDIT', 200_000]] as const;
  const old = csvTransactionIds('csv-x', before.map(([date, description, amountCents]) => ({ date, description, amountCents, balanceCents: null })), 1);
  const stored = new Map(old.map((id, i) => [id, `row${i}`]));

  it('are found, and take their new id', () => {
    const matches = matchCsvTransactions('csv-x', read, stored, CSV_READING);
    expect(matches.map((m) => m.rowId)).toEqual(['row0', 'row1', 'row2']);
    expect(matches.map((m) => m.externalId)).toEqual(csvTransactionIds('csv-x', read));
    const after = new Map(matches.map((m) => [m.externalId, m.rowId!]));
    expect(matchCsvTransactions('csv-x', read, after, CSV_READING)).toEqual(matches.map((m) => ({ externalId: m.externalId, known: true })));
  });

  it('are never mistaken for one saved since that looks like them', () => {
    // The gym on 12 May, read the new way. The file's 5 December was once read as that day.
    const may = readBankCsv('Date,Description,Amount\n05/12/2026,GYM,-5.75', 'US')!.transactions;
    const saved = new Map([[csvTransactionIds('csv-x', may)[0], 'may']]);
    const december = readBankCsv('Date,Description,Amount\n12/05/2026,GYM,-5.75', 'US')!.transactions;
    expect(december[0].earlier?.date).toBe('2026-05-12');
    expect(matchCsvTransactions('csv-x', december, saved, CSV_READING)).toEqual([{ externalId: csvTransactionIds('csv-x', december)[0], known: false }]);
  });

  it('keep their id for an app that still reads the old way', () => {
    const list = before.map(([date, description, amountCents]) => ({ date, description, amountCents, balanceCents: null }));
    expect(matchCsvTransactions('csv-x', list, stored, undefined)).toEqual(old.map((externalId) => ({ externalId, known: true })));
  });
});

describe('ids and helpers', () => {
  it('gives identical payments on the same day their own stable ids', () => {
    const t = { date: '2026-10-28', description: 'Coffee', amountCents: -450, balanceCents: null };
    const ids = csvTransactionIds('csv-joint', [t, t]);
    expect(ids[0]).not.toBe(ids[1]);
    expect(csvTransactionIds('csv-joint', [t, t])).toEqual(ids);
    expect(ids[0].startsWith('csv-joint:')).toBe(true);
  });

  it('keeps an account id stable for a name', () => {
    expect(csvAccountId('Joint account')).toBe(csvAccountId(' joint ACCOUNT '));
    expect(csvAccountId('Joint account')).toMatch(/^csv-joint-account-[0-9a-f]{6}$/);
  });

  it('names an account from its file and spots a flipped statement', () => {
    expect(accountNameFromFile('joint-account_2026.csv')).toBe('Joint account 2026');
    const pos = (n: number) => ({ date: '2026-10-01', description: 'x', amountCents: n, balanceCents: null });
    expect(csvLooksFlipped([pos(1), pos(2), pos(3)])).toBe(true);
    expect(csvLooksFlipped([pos(1), pos(-2), pos(3)])).toBe(false);
    expect(csvDateSpan([{ ...pos(1), date: '2026-10-05' }, pos(2)])).toEqual({ from: '2026-10-01', to: '2026-10-05' });
  });
});

describe('bank data status', async () => {
  const { bankDataOn, bankShareModeOf, summariseAccounts } = await import('./up-bank');
  const { bankImportPreview } = await import('./use-bank-import');

  it('counts an imported statement as bank data, with its sharing', () => {
    const base = { allowed: false, canStore: true, connection: null };
    expect(bankDataOn(base)).toBe(false);
    expect(bankDataOn({ ...base, imported: { shareMode: 'joint' } })).toBe(true);
    expect(bankShareModeOf({ ...base, imported: { shareMode: 'joint' } })).toBe('joint');
    const up = { last4: '1234', shared: true, shareMode: 'all' as const, live: false, lastSyncedAt: null };
    expect(bankShareModeOf({ ...base, allowed: true, connection: up, imported: { shareMode: 'none' } })).toBe('all');
  });

  it('leaves an account with no known balance out of the totals', () => {
    const row = { user_id: 'u', group_id: 'g', source: 'csv', name: 'Joint', account_type: 'TRANSACTIONAL' as const, ownership: 'JOINT' as const, balance_cents: 0, currency: 'AUD' };
    const { accounts } = summariseAccounts([
      { ...row, external_id: 'a', has_balance: false },
      { ...row, external_id: 'b', balance_cents: 500 },
    ]);
    expect(accounts.map((a) => a.id)).toEqual(['b']);
  });

  it('previews a draft with its signs turned around', () => {
    const read = readBankCsv('01/10/2026,12.00,Coffee\n02/10/2026,30.00,Fuel\n03/10/2026,5.00,Bread')!;
    const preview = bankImportPreview({ fileName: 'x.csv', rows: [], read, accountName: 'X', joint: false, flipped: true });
    expect(preview.outCents).toBe(4700);
    expect(preview.sample[0].description).toBe('Bread');
    expect(preview.span).toEqual({ from: '2026-10-01', to: '2026-10-03' });
  });
});
