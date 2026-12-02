import { Region, View } from 'marionette';
import { attachFormKit } from '@mnjs/formkit';
import { openForm } from './native-form-consumer.mjs';

export function openAnswer(options, spec = { name: 'answer' }) {
  const host = document.body.appendChild(document.createElement('main'));
  const { kit, owner, region } = openForm({ attachFormKit }, { Region, View }, { host, ...options });
  const field = owner.showChildView('fields', kit.field(spec));
  return { ...kit, field, host, owner, destroy() {try {region.destroy();} finally {host.remove();}} };
}
