import { formKitScope } from '../runtime/provider-scope.mjs';
import { loadFormKitConfig, preparedDefaults } from '../runtime/config-scope.mjs';
import { createConfig } from '@formkit/core';
import { kebab } from '@formkit/utils';

export async function prepareFormKitScope(settings = {}, {signal} = {}) {
  signal?.throwIfAborted();
  const raw = await loadFormKitConfig(settings, signal), defaults = settings.defaultConfig !== false;
  signal?.throwIfAborted();
  const suppliedRootConfig = raw.config?.rootConfig;
  const rootConfig = suppliedRootConfig ?? createConfig({
    ...(defaults ? { locale: 'en', rootClasses: section => ({ [`formkit-${kebab(section)}`]: true }) } : {}),
    ...(raw.locale !== undefined ? { locale: raw.locale } : {}), ...raw.config
  });
  return { options: raw, defaultConfig: defaults, rootConfig };
}

export function formOptionsForScope(scope, form = {}) {
  const inherited = scope.options[preparedDefaults], local = form[preparedDefaults];
  const prepared = inherited || local ?
    [...(inherited ?? []), {plugins: [],options: scope.options}, ...(local ?? [])] : undefined;
  return {
    ...scope.options, ...form, [formKitScope]: true,
    [preparedDefaults]: prepared,
    config: { rootConfig: scope.rootConfig, ...(form.locale !== undefined ? { locale: form.locale } : {}), ...form.config },
    plugins: [...(scope.options.plugins ?? []), ...(form.plugins ?? [])],
    defaultConfig: scope.defaultConfig
  };
}
