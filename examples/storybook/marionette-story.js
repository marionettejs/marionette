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
        host.replaceChildren();
        try {
          view = create(host.args);
          region = new Region({ el: host });
          region.show(view);
        } catch (error) {
          try {
            host.unmountStory();
          } finally {
            // Custom-element callbacks cannot throw back into Storybook's renderer.
            const alert = host.ownerDocument.createElement('p');
            alert.setAttribute('role', 'alert');
            alert.textContent = `Could not mount the story: ${ error instanceof Error ? error.message : String(error) }`;
            host.replaceChildren(alert);
          }
        }
      };
      host.unmountStory = () => {
        const mounted = region;
        const child = view;
        region = view = undefined;
        try {
          mounted?.destroy();
        } finally {
          // A failing show() may not have transferred View ownership to the Region.
          if (child && !child.isDestroyed()) {child.destroy();}
        }
      };
      host.updateStory = next => {
        host.args = next;
        if (view) {update(view, next);}
      };
      hosts.set(canvasElement, host);
    }

    host.updateStory(args);
    return host;
  };
}
