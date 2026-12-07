import { View } from 'marionette';

import { marionetteStory } from './marionette-story.js';

export default { title: 'Examples/Mount Failure', tags: ['!autodocs'] };

export const CreateFails = {
  render: marionetteStory({
    create() { throw new Error('Example create failure'); },
  }),
};

const FailingView = View.extend({
  template: () => '<p>Example View</p>',
  onRender() { throw new Error('Example render failure'); },
  onDestroy() { window.dispatchEvent(new Event('example:failed-view-destroyed')); },
});

export const RenderFails = {
  render: marionetteStory({ create: () => new FailingView() }),
};
