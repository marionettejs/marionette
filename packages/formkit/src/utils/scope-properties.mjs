// Schema slot scopes intentionally include inherited enumerable aliases.
export function hasScopeProperty(source, key) {
  for (let current = source; current != null && current !== Object.prototype && current !== Function.prototype; current = Object.getPrototypeOf(current)) {
    if (Object.hasOwn(current, key)) {return true;}
  }
  return false;
}

export function enumerableKeys(source) {
  const keys = [], seen = new Set();
  for (let current = source; current != null && current !== Object.prototype && current !== Function.prototype; current = Object.getPrototypeOf(current)) {
    for (const key of Object.getOwnPropertyNames(current)) {
      if (seen.has(key)) {
        continue;
      }
      // A non-enumerable own property also shadows an enumerable ancestor.
      seen.add(key);
      if (Object.prototype.propertyIsEnumerable.call(current, key)) {
        keys.push(key);
      }
    }
  }
  return keys;
}

export function defineScopeProperties(target, keys, readValue, descriptor = {}) {
  for (const key of keys) {
    Object.defineProperty(target, key, {...descriptor, get: () => readValue(key)});
  }
}

// Assign lexical aliases as own data properties, even over inherited getters.
export function assignScopeProperties(target, source) {
  for (const key of Reflect.ownKeys(source)) {
    if (Object.prototype.propertyIsEnumerable.call(source,key)) {
      Object.defineProperty(target,key,{value: source[key],enumerable: true,writable: true,configurable: true});
    }
  }
  return target;
}
