// Run explicitly from a trusted checkout. Never put an admin token in CI.
import { execFileSync } from 'node:child_process';
const [name, ...extra] = process.argv.slice(2);
if (!name || !/^[a-zA-Z0-9][a-zA-Z0-9.-]*$/.test(name) || extra.length)
  throw Error('Expected one Tendstead repository name');
const repo = 'repos/tendstead/' + name;
function api(path, args = [], input) {
  return execFileSync('gh', ['api', repo + path, ...args], {
    input,
    encoding: 'utf8',
  });
}
const info = JSON.parse(api(''));
if (
  !info.permissions?.admin ||
  info.archived ||
  info.full_name.toLowerCase() !== ('tendstead/' + name).toLowerCase()
)
  throw Error('Requires admin access to an active Tendstead repository');
for (const path of ['/vulnerability-alerts', '/automated-security-fixes'])
  api(path, ['--method', 'PUT']);
if (!info.private) {
  const security_and_analysis = {
    secret_scanning: { status: 'enabled' },
    secret_scanning_push_protection: { status: 'enabled' },
  };
  api(
    '',
    ['--method', 'PATCH', '--input', '-'],
    JSON.stringify({ security_and_analysis }),
  );
  const current = JSON.parse(api('')).security_and_analysis;
  for (const key of Object.keys(security_and_analysis))
    if (current?.[key]?.status !== 'enabled') throw Error('Check ' + key);
}
api('/vulnerability-alerts');
const fixes = JSON.parse(api('/automated-security-fixes'));
if (!fixes.enabled || fixes.paused)
  throw Error('Security updates are unavailable');
console.log(name, 'security settings verified');
