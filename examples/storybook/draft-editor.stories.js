import { fn } from 'storybook/test';

import { DraftEditor } from './draft-editor.js';
import { marionetteStory } from './marionette-story.js';

const editorStory = () => marionetteStory({
  create({ title, initialDraft, onSave }) {
    const view = new DraftEditor({ title, initialDraft });
    view.on('save', onSave);
    return view;
  },
  update(view, { title }) {
    view.setTitle(title);
  },
});

export default {
  title: 'Examples/Draft Editor',
  tags: ['autodocs'],
  argTypes: {
    title: { control: 'text', description: 'Changes the heading without replacing the input.' },
    initialDraft: { control: false },
    onSave: { table: { disable: true } },
  },
};

export const Blank = {
  render: editorStory(),
  args: { title: 'New draft', initialDraft: '', onSave: fn() },
};

export const Prefilled = {
  render: editorStory(),
  args: { title: 'Continue editing', initialDraft: 'An existing draft', onSave: fn() },
};
