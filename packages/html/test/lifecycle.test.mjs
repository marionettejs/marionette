import './setup.mjs';
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
const { html } = await import('@mnjs/html');
const { default: HtmlDomApi } = await import('@mnjs/html/marionette');
const { createMarionette } = await import('marionette');
const cleanup = [];
afterEach(() => {
    const failures = [];
    for (const fn of cleanup.splice(0).reverse()) {
        try { fn(); } catch (error) { failures.push(error); }
    }
    document.body.replaceChildren();
    if (failures.length) throw new AggregateError(failures, 'Test cleanup failed');
});
function fixture() { const el = document.createElement('div'); document.body.append(el); return el; }
function runtime() { const mn = createMarionette(); mn.setDomApi(HtmlDomApi); return mn; }
test('adapter first render replaces existing markup and retains stable elements', () => {
    const el = fixture();
    el.innerHTML = '<i>old</i>';
    const t = v => html `<p>${v}</p>`;
    HtmlDomApi.setContents(el, t(1));
    const p = el.querySelector('p');
    assert.equal(el.querySelector('i'), null);
    HtmlDomApi.setContents(el, t(2));
    assert.equal(el.querySelector('p'), p);
    assert.equal(el.textContent, '2');
});
test('Marionette events and triggers work through repeated template updates', () => {
    const mn = runtime();
    const el = fixture();
    const region = new mn.Region({ el });
    cleanup.push(() => region.destroy());
    let clicks = 0, triggers = 0, label = 'first';
    const V = mn.View.extend({ template: () => html `<button class="go">${label}</button><button class="trigger">trigger</button>`, ui: { go: '.go' }, events: { 'click @ui.go'() { clicks++; } }, triggers: { 'click .trigger': 'chosen' } });
    const view = new V();
    view.on('chosen', () => triggers++);
    region.show(view);
    const button = view.el.querySelector('.go');
    button.click();
    label = 'second';
    view.render();
    assert.equal(view.el.querySelector('.go'), button);
    button.click();
    view.el.querySelector('.trigger').click();
    assert.equal(clicks, 2);
    assert.equal(triggers, 1);
    assert.equal(button.textContent, 'second');
});
test('CollectionView root emptyView clears the template and allows later template commits', () => {
    const mn = runtime();
    const region = new mn.Region({ el: fixture() });
    cleanup.push(() => region.destroy());
    const Empty = mn.View.extend({ template: () => html`<b>empty</b>` });
    let alternate = false;
    const list = new mn.CollectionView({
        emptyView: Empty,
        template: () => alternate ? html`<section>sub</section>` : html`<header>sub</header>`,
    });
    region.show(list);
    assert.equal(list.el.textContent, 'empty');
    alternate = true;
    list.emptyView = false;
    list.render();
    assert.equal(list.el.querySelector('section')?.textContent, 'sub');
    const section = list.el.querySelector('section');
    list.render();
    assert.equal(list.el.querySelector('section'), section);
    list.emptyView = Empty;
    const child = new mn.View({ template: () => html`<i>child</i>` });
    list.addChildView(child);
    assert.equal(child.el.parentNode, list.el);
    list.removeChildView(child);
    assert.equal(list.el.textContent, 'empty');
});

for (const mode of ['light', 'open', 'closed']) {
    test(`${mode} Region preserves a draft through re-show and stops updates on destroy`, () => {
        const mn = runtime();
        const host = fixture();
        const root = mode === 'light' ? host : host.attachShadow({mode});
        const el = root.appendChild(document.createElement('main'));
        const region = new mn.Region({el});
        cleanup.push(() => region.destroy());
        const stream = new window.EventTarget();
        const send = () => stream.dispatchEvent(new window.Event('chunk'));
        const Editor = mn.View.extend({
            templateContext() { return {message: this.message}; },
            template: ({message}) => html`<input><output>${message}</output>`,
            onAttach() {
                this.abort = new window.AbortController();
                stream.addEventListener('chunk', () => { this.message = 'next'; this.render(); },
                    {signal: this.abort.signal});
            },
            onDetach() { this.abort.abort(); }
        });
        const editor = new Editor();
        region.show(editor);
        const input = el.querySelector('input');
        input.value = 'draft';
        region.detachView();
        send();
        assert.equal(editor.message, undefined);
        region.show(editor);
        send();
        assert.equal(el.querySelector('input'), input);
        assert.equal(input.value, 'draft');
        assert.equal(el.textContent, 'next');
        region.empty();
        editor.message = 'done';
        send();
        assert.equal(editor.message, 'done');
    });
}

test('a failed node insertion invalidates only the cleared range', () => {
    const el = fixture();
    const text = value => html`<p>${value}</p>`;
    HtmlDomApi.setContents(el, text('before'));
    const sibling = el.appendChild(document.createElement('aside'));
    assert.throws(() => HtmlDomApi.setContents(el, document), {name: 'HierarchyRequestError'});
    HtmlDomApi.setContents(el, text('after'));
    assert.equal(el.textContent, 'after');
    assert.equal(el.lastChild, sibling);
});
