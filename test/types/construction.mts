import { Application, Behavior, CollectionView, MnObject, Region, View } from 'marionette';

class NativeRoot extends MnObject {
  initialize(options?: object) {}
}
const nativeRoot: object = new NativeRoot({ label: 'root' }).options;

const Parent = MnObject.extend({
  initialize(options: { label: string }) {},
  read(): string { return this.options.label; }
}, { kind: 'parent' });
const Child = Parent.extend({ next(): string { return this.read(); } }, { kind: 1 });
class NativeChild extends Child { read(): string { return 'native'; } }
const inheritedMethod: string = new NativeChild({ label: 'child' }).next();
const replacementStatic: number = Child.kind;
// @ts-expect-error Required options are inherited through additive extensions.
new NativeChild();
// @ts-expect-error An overwritten static does not retain the old type.
const previousStatic: string = Child.kind;
const Changed = Child.extend({
  initialize(options: { count: number }) {},
  read(): number { return this.options.count; }
});
const replacementMethod: number = new Changed({ count: 1 }).read();
// @ts-expect-error The new initializer replaces the ordinary parent options.
new Changed({ label: 'old' });
// @ts-expect-error The old method return does not survive replacement.
const previousMethod: string = new Changed({ count: 1 }).read();

const Numeric = MnObject.extend({
  constructor: function(code: number) {
    MnObject.call(this, { code });
    this.code = code;
  },
  code: 0
});
const WithInitializer = Numeric.extend({
  initialize(options: { code: number }) { options.code.toFixed(); }
});
const inheritedConstructor: number = new WithInitializer(1).code;
// @ts-expect-error initialize cannot replace the inherited custom constructor's arguments.
new WithInitializer({ code: 1 });
const ReplacedConstructor = WithInitializer.extend({
  constructor: function(code: string) {
    MnObject.call(this, { code: Number(code) });
    this.code = Number(code);
  }
});
const replacedConstructor: number = new ReplacedConstructor('1').code;
// @ts-expect-error An explicit new constructor replaces inherited arguments.
new ReplacedConstructor(1);

const ReturningThis = MnObject.extend({
  constructor: function<Receiver extends object>(this: Receiver, options: { label: string }): Receiver {
    MnObject.call(this, options);
    return this;
  },
  read(): string { return this.options.label; }
});
const receiverResult: string = new ReturningThis({ label: 'Example' }).read();
const ForwardingThis = ReturningThis.extend({ extra(): boolean { return true; } });
const forwardingResult: boolean = new ForwardingThis({ label: 'Example' }).extra();
// @ts-expect-error Returning the receiver does not relax constructor arguments.
new ForwardingThis({ label: 1 });

// Parameterless lifecycle hooks retain the configured constructor options.
const SetupApplication = Application.extend({ initialize() {} });
const SetupList = CollectionView.extend({ initialize() {} });
const SetupObject = MnObject.extend({ initialize() {} });
const SetupRegion = Region.extend({ initialize() {} });
const SetupView = View.extend({ initialize() {} });
new SetupApplication({ region: { el: '#app' } });
new SetupList({ collection: {} });
new SetupObject({ label: 'setup' });
new SetupRegion({ el: '#app' });
new SetupView({ model: {} });

const SetupChild = Parent.extend({
  initialize() { this.options.label.toUpperCase(); }
});
new SetupChild({ label: 'inherited' });
// @ts-expect-error A parameterless initializer does not relax required parent options.
new SetupChild();
// @ts-expect-error Inherited option types are retained.
new SetupChild({ label: 1 });

const SetupBehavior = Behavior.extend({ initialize() {} });
new SetupBehavior({}, new View());
// @ts-expect-error The host remains required.
new SetupBehavior({});

const TupleUnion = View.extend({ initialize(...args: [] | [{ label: string }]) {} });
new TupleUnion();
new TupleUnion({ label: 'typed' });
// @ts-expect-error An explicitly declared tuple union does not widen to default options.
new TupleUnion({ model: {} });

const ZeroConstructor = View.extend({ constructor() { View.call(this); } });
const ZeroChild = ZeroConstructor.extend({ initialize() {} });
new ZeroChild();
// @ts-expect-error An explicit custom constructor retains its zero-argument contract.
new ZeroChild({ model: {} });
