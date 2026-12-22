import type { Bindings } from '@mnjs/utils';
import { getValue } from '@mnjs/utils';
import subscribeBindings from '../utils/subscribe-bindings.ts';

import type { SubscriptionApi } from '../utils/subscribe-bindings.ts';

export interface EntityEventHost {
  modelEvents?: Bindings | (() => Bindings);
  collectionEvents?: Bindings | (() => Bindings);
  _modelEventCleanup?: () => void;
  _collectionEventCleanup?: () => void;
  _undelegateEntityEvents(): void;
}

// MixinOptions
// - collectionEvents
// - modelEvents

export default {
  // Handle `modelEvents`, and `collectionEvents` configuration
  _delegateEntityEvents(this: EntityEventHost, model: unknown, collection: unknown, Data: SubscriptionApi) {
    if (this._modelEventCleanup || this._collectionEventCleanup) {
      this._undelegateEntityEvents();
    }

    if (model != null) {
      const modelEvents = getValue(this, 'modelEvents') as Bindings | undefined;
      if (modelEvents) {
        this._modelEventCleanup = subscribeBindings(
          this,
          Data,
          model,
          modelEvents
        );
      }
    }

    if (collection != null) {
      const collectionEvents = getValue(this, 'collectionEvents') as Bindings | undefined;
      if (collectionEvents) {
        this._collectionEventCleanup = subscribeBindings(
          this,
          Data,
          collection,
          collectionEvents
        );
      }
    }
  },

  // Clear present cleanup slots before unsubscribing in declaration order.
  _undelegateEntityEvents(this: EntityEventHost) {
    const modelCleanup = this._modelEventCleanup;
    const collectionCleanup = this._collectionEventCleanup;
    if (!modelCleanup && !collectionCleanup) { return; }

    if (modelCleanup) { this._modelEventCleanup = undefined; }
    if (collectionCleanup) { this._collectionEventCleanup = undefined; }
    modelCleanup?.();
    collectionCleanup?.();
  }
};
