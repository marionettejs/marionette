import { formKitScope } from '../runtime/provider-scope.mjs';
import { loadFormKitConfig, preparedDefaults } from '../runtime/config-scope.mjs';
import { createConfig } from '@formkit/core';
import { kebab } from '@formkit/utils';

// A FormKit root config is mutable and may be shared with other forms.
const stockRootConfigs = new WeakMap();
export function hasStockRootConfig(config) {
  const defaults = stockRootConfigs.get(config);
  if (!defaults || Object.getPrototypeOf(config) !== Object.prototype ||
    Reflect.ownKeys(config).length !== defaults.length) {return false;}
  return defaults.every(([key, value]) => {
    const property = Object.getOwnPropertyDescriptor(config, key);
    return property && Object.hasOwn(property, 'value') && Object.is(property.value, value);
  });
}

export async function prepareFormKitScope(settings = {}, {signal} = {}) {
  signal?.throwIfAborted();
  const raw = await loadFormKitConfig(settings, signal), defaults = settings.defaultConfig !== false;
  signal?.throwIfAborted();
  const suppliedRootConfig = raw.config?.rootConfig;
  const rootConfig = suppliedRootConfig ?? createConfig({
    ...(defaults ? { locale: 'en', rootClasses: section => ({ [`formkit-${kebab(section)}`]: true }) } : {}),
    ...(raw.locale !== undefined ? { locale: raw.locale } : {}), ...raw.config
  });
  if (defaults && suppliedRootConfig == null && Object.keys(raw.config ?? {}).length === 0) {
    stockRootConfigs.set(rootConfig,Object.entries(rootConfig));
  }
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
