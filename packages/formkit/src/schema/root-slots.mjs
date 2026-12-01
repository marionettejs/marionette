import { diagnostics } from '../runtime/diagnostics.mjs';
import { insertNode, removeNode, displayContents } from '../utils/dom-operations.mjs';
import {enumerableKeys, defineScopeProperties} from '../utils/scope-properties.mjs';
import {renderSections,destroyWithRemovalRoot} from './section-renderer.mjs';
// Shared rendering for literal schema slots.
export function renderSchemaSlot(view,content,args,slots = {}) {
  const Dom = view._formKitDom, host = Dom.createElement('span');displayContents(Dom,host);insertNode(Dom,args.parent,host,args.before);
  let renderer;
  let currentData = view._schemaData;
  const data = Object.create(currentData);
  defineScopeProperties(data, enumerableKeys(args.locals), key => args.locals[key]);
  try {renderer = renderSections({allowRawHtml: false,Dom,host,schema: content,context: args.context,data,parentNode: args.parentNode,configScope: args.configScope,domRoot: args.domRoot,components: view.components,metrics: view[diagnostics],slots});} catch (error) {try {removeNode(Dom,host);} catch { /* Preserve the render error. */ } throw error;}
  const destroy = (remove = true,bulkRemovalRoot)=>{renderer.destroy(remove,bulkRemovalRoot);if (remove) {removeNode(Dom,host);}};
  return {update() {if (currentData !== view._schemaData) {currentData = view._schemaData;Object.setPrototypeOf(data,currentData);}renderer.refresh();},destroy,[destroyWithRemovalRoot]: root=>destroy(false,root)};
}
