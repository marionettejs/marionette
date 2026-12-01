import { createMessage } from '@formkit/core';
import { clone } from '@formkit/utils';

const loading = createMessage({key: 'loading', value: true, visible: false});

// Resolve the adapter's wait on destroy, but continue observing the underlying
// promise so an abandoned rejection cannot go unhandled.
function untilDestroyed(promise, signal) {
  return new Promise((resolve,reject) => {
    const abort = () => resolve();
    signal.addEventListener('abort', abort, {once: true});
    if (signal.aborted) {
      signal.removeEventListener('abort', abort);
      abort();
    }
    Promise.resolve(promise).then(
      value => {signal.removeEventListener('abort', abort);resolve(value);},
      error => {signal.removeEventListener('abort', abort);reject(error);},
    );
  });
}

// FormKit Inputs 2.9 form submission, adapted under MIT (LICENSE.formkit).
// This entry is owned by a Marionette View that may be destroyed at any wait.
// It never invokes native navigation: the form submit belongs to its owner.
export function createNativeSubmit(node, signal) {
  let attempt = 0, active = 0;
  return async function submit(event) {
    event.preventDefault();
    if (signal.aborted || (active && node.props.submitBehavior !== 'live')) {return;}
    active++;
    try {
      const current = ++attempt;
      await untilDestroyed(node.settled,signal);
      if (signal.aborted) {return;}
      if (node.ledger.value('validating')) {
        node.store.set(loading);
        if (signal.aborted) {return;}
        await untilDestroyed(node.ledger.settled('validating'),signal);
        if (signal.aborted) {return;}
        node.store.remove('loading');
        if (signal.aborted || current !== attempt) {return;}
      }
      const mark = field => {
        if (!signal.aborted) {field.store.set(createMessage({key: 'submitted',value: true,visible: false}));}
      };
      node.walk(mark);
      mark(node);
      if (signal.aborted) {return;}
      node.emit('submit-raw');
      if (signal.aborted) {return;}
      if (typeof node.props.onSubmitRaw === 'function') {node.props.onSubmitRaw(event,node);}
      if (signal.aborted) {return;}
      if (node.ledger.value('blocking')) {
        if (typeof node.props.onSubmitInvalid === 'function') {node.props.onSubmitInvalid(node);}
        if (!signal.aborted && node.props.incompleteMessage !== false) {
          node.store.set(createMessage({
            key: 'incomplete', blocking: false, type: 'ui',
            value: node.props.incompleteMessage || 'Form incomplete.',
            meta: {localize: node.props.incompleteMessage === undefined, i18nArgs: [{node}], showAsMessage: true},
          }));
        }
        return;
      }
      if (typeof node.props.onSubmit !== 'function') {return;}
      const payload = node.hook.submit.dispatch(clone(node.value));
      if (signal.aborted) {return;}
      if (typeof node.props.onSubmit !== 'function') {return;}
      const result = node.props.onSubmit(payload,node);
      if (!result || typeof result.then !== 'function') {return;}
      const waiting = untilDestroyed(result,signal);
      const autoDisable = node.props.disabled === undefined && node.props.submitBehavior !== 'live';
      try {
        if (!signal.aborted && autoDisable) {node.props.disabled = true;}
        if (!signal.aborted) {node.store.set(loading);}
        await waiting;
      } catch (error) {
        if (!signal.aborted) {throw error;}
      } finally {
        if (!signal.aborted && autoDisable) {node.props.disabled = false;}
        if (!signal.aborted) {node.store.remove('loading');}
      }
    } finally {active--;}
  };
}
