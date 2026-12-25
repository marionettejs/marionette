/**
 * @license
 * Copyright 2021 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */

import {nothing, Part, type DirectiveParent} from '../renderer.js';
import {
  directive,
  Directive,
  PartType,
  DirectiveParameters,
  DirectiveResult,
} from '../directive.js';
import {setChildPartValue, setCommittedValue} from '../directive-helpers.js';

// Match the empty, nonprimitive interpolation state used by AttributePart.
const resetInterpolation = new String();

class Keyed<T> extends Directive {
  key: unknown = nothing;

  render(k: unknown, v: T): T {
    this.key = k;
    return v;
  }

  override update(part: Part, [k, v]: DirectiveParameters<this>) {
    if (k !== this.key) {
      if (part.type === PartType.CHILD) {
        setChildPartValue(part, nothing, this);
      } else {
        // A nested directive can memoize its input. Start it fresh for this key.
        (this as DirectiveParent).__directives = undefined;
        if (part.strings !== undefined) {
          // Keep sibling values for noChange.
          (part._$committedValue as unknown[])[this.__attributeIndex!] = resetInterpolation;
        } else {
          setCommittedValue(part);
        }
      }
      this.key = k;
    }
    return v;
  }
}

interface KeyedFunc {
  <V>(k: unknown, v: V): DirectiveResult<typeof Keyed<V>>;
}

/**
 * Associates a renderable value with a unique key. A key change removes the
 * previous child DOM before rendering the next value, even for the same template.
 * In an attribute or property, it resets this expression's committed value and
 * nested directive state while preserving sibling interpolations.
 *
 * This is useful for forcing re-renders of stateful components, or working
 * with code that expects new data to generate new HTML elements, such as some
 * animation techniques.
 */
export const keyed: KeyedFunc = directive(Keyed);

/**
 * The type of the class that powers this directive. Necessary for naming the
 * directive's return type.
 */
export type {Keyed};
