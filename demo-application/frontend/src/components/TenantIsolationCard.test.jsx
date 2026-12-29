import React from 'react';
import { it, expect } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import TenantIsolationCard from './TenantIsolationCard.jsx';

it('shows waiting and checking before a result', () => {
  const { rerender } = render(<TenantIsolationCard />);
  expect(screen.getByText('Waiting')).toBeTruthy();
  rerender(<TenantIsolationCard loading />);
  expect(screen.getByRole('status').textContent).toMatch(/each table alias/);
});

it('shows changed aliases and the final verified SQL separately from the draft', () => {
  render(<TenantIsolationCard result={{ status: 'REPAIRED', applied: true, finalVerification: 'PASS',
    message: 'Repaired.', originalSql: 'SELECT name FROM tenants WHERE id=102',
    finalSql: 'SELECT name FROM tenants WHERE id = 101',
    findings: [{ alias: 'tenants', table: 'tenants', column: 'id', status: 'WRONG_TENANT' }],
    changes: [{ alias: 'tenants', action: 'REPLACE_WRONG_TENANT', previousValue: '102' }] }} />);
  expect(screen.getByText('Repaired and verified')).toBeTruthy();
  expect(screen.getByLabelText('Final verified SQL').textContent).toMatch(/id = 101/);
  expect(within(screen.getByLabelText('Tenant isolation changes')).getByRole('listitem').textContent).toMatch(/was 102/);
});

it('does not expose a final SQL candidate on failure', () => {
  render(<TenantIsolationCard result={{ status: 'CANNOT_REPAIR', finalVerification: 'FAIL',
    message: 'Unsupported nested query.', reasonCode: 'UNSUPPORTED_QUERY_SHAPE', finalSql: 'unverified candidate' }} />);
  expect(screen.getByRole('alert').textContent).toMatch(/Unsupported nested query/);
  expect(screen.getByText(/Execution is blocked/)).toBeTruthy();
  expect(screen.queryByLabelText('Final verified SQL')).toBeNull();
});

it('names each required row filter the SQL must contain when blocked', () => {
  render(<TenantIsolationCard result={{
    status: 'BLOCKED', finalVerification: 'FAIL', reasonCode: 'ROW_FILTER_MISMATCH', applied: false, changes: [], findings: [],
    message: 'Required policy row filter missing or not verifiable. Add employees.department_id = 10 to the WHERE clause.',
    finalSql: null, requiredRowFilters: [
      { condition: 'employees.department_id = 10', column: 'department_id', problem: 'MISSING', placement: 'WHERE' },
      { condition: 'e.department_id = 10', column: 'department_id', problem: 'CONFLICT', foundValue: '20', placement: 'WHERE' },
      { condition: 'd.name = \'Local\'', column: 'name', problem: 'NOT_MANDATORY', placement: 'JOIN_ON_OR_WHERE' }
    ] }} />);
  const items = within(screen.getByRole('list', { name: 'Required row filters' })).getAllByRole('listitem').map((li) => li.textContent);
  expect(items[0]).toContain('employees.department_id = 10');
  expect(items[0]).toContain('add it to the WHERE clause');
  expect(items[1]).toContain('asks for department_id = 20 instead');
  expect(items[2]).toContain('must be an AND condition');
  expect(screen.getByText(/never added automatically/)).toBeTruthy();
  expect(screen.queryByLabelText('Final verified SQL')).toBeNull();
});

it('shows no required-filter list when verification passes', () => {
  render(<TenantIsolationCard result={{ status: 'UNCHANGED_VERIFIED', finalVerification: 'PASS', applied: false, changes: [], findings: [],
    message: 'Tenant isolation verified for every table alias.', finalSql: 'SELECT 1', requiredRowFilters: [{ condition: 'x = 1' }] }} />);
  expect(screen.queryByRole('list', { name: 'Required row filters' })).toBeNull();
});
