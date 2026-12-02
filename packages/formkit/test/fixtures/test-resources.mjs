import { onTestFinished } from 'vitest';
import { openForm } from './native-form-consumer.mjs';

// Register test-owned resources as soon as construction succeeds. Vitest runs
// these hooks independently in reverse order, including after setup failures.
export function testResource(resource) {
  onTestFinished(() => resource.destroy());
  return resource;
}

export function testHost(host = document.body.appendChild(document.createElement('main'))) {
  onTestFinished(() => host.remove());
  return host;
}

// Keep the packed/script consumer helper independent of Vitest.
export function openTestForm(api, runtime, options) {
  onTestFinished(() => options.host.remove());
  return openForm(api, runtime, options, testResource);
}
