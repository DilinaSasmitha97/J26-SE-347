// The admin demo variant is preloaded into the editors on open and on Reset.
import policy from '../../docs/hrms-policy-variants/03-admin.policy.json';
import rules from '../../docs/hrms-policy-variants/03-admin.rules.json';
import user from '../../docs/hrms-policy-variants/03-admin.user.json';

const format = (value) => JSON.stringify(value, null, 2);

export const DEFAULT_POLICY_TEXT = format(policy);
export const DEFAULT_USER_TEXT = format(user);
export const DEFAULT_RULES_TEXT = format(rules);
export const DEFAULT_FILES = {
  policy: '03-admin.policy.json', user: '03-admin.user.json', rules: '03-admin.rules.json', business: ''
};
