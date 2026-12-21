import assert from 'node:assert/strict';
import { test } from 'node:test';

import { searchedPeople } from './people.ts';

const person = (id: string, name: string, username: string) => ({ id, name, username });
const roster = [person('1', 'Zoë Park', 'zpark'), person('2', 'Ann Lee', 'alee')];

test('an empty search lists the roster and the host answer', () => {
  const found = [person('3', 'Bob Ray', 'bray')];
  assert.deepEqual(
    searchedPeople(roster, found, '').map((item) => item.id),
    ['1', '2', '3']
  );
});

test('roster people match every word without accents, in any order', () => {
  assert.deepEqual(
    searchedPeople(roster, [], 'park zoe').map((item) => item.id),
    ['1']
  );
});

test('someone outside the roster comes from the host and is not listed twice', () => {
  const found = [person('1', 'Zoë Park', 'zpark'), person('9', 'Zed Quinn', 'zquinn')];
  assert.deepEqual(
    searchedPeople(roster, found, 'z').map((item) => item.id),
    ['1', '9']
  );
});
