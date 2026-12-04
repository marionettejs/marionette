import { Region, View } from 'marionette';
import { attachFormKit } from '@mnjs/formkit';
import { openTestForm, testHost } from './test-resources.mjs';

export function openAnswer(options, spec = { name: 'answer' }) {
  const host = testHost();
  const { kit, owner, region } = openTestForm({ attachFormKit }, { Region, View }, { host, ...options });
  const field = owner.showChildView('fields', kit.field(spec));
  return { ...kit, field, host, owner, destroy() {try {region.destroy();} finally {host.remove();}} };
}
