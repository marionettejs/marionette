import { Region } from 'marionette';

const tag = 'mn-storybook-host';

// The browser tells us when each HTML story's host is actually inserted or
// removed. In particular, Region.show must not run in the detached render callback.
if (!customElements.get(tag)) {
  customElements.define(tag, class extends HTMLElement {
    connectedCallback() {
      this.mountStory();
    }

    disconnectedCallback() {
      this.unmountStory();
    }
  });
}

export function marionetteStory({ create, update }) {
  // Controls reuse the same node; independent Docs canvases never share a View.
  const hosts = new WeakMap();

  return (args, { canvasElement }) => {
    let host = hosts.get(canvasElement);
    if (!host) {
      host = canvasElement.ownerDocument.createElement(tag);
      let region;
      let view;
      host.mountStory = () => {
        view = create(host.args);
        region = new Region({ el: host });
        region.show(view);
      };
      host.unmountStory = () => {
        region.destroy();
        region = view = undefined;
      };
      host.updateStory = next => {
        host.args = next;
        if (view) update(view, next);
      };
      hosts.set(canvasElement, host);
    }

    host.updateStory(args);
    return host;
  };
}
