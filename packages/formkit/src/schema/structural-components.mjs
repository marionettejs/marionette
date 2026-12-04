import { destroyWithRemovalRoot } from './section-renderer.mjs';
import { providerBoundary, formKitDomRoot } from '../runtime/provider-scope.mjs';

export function createFormKitStructuralComponents(onHostPlacement,createSchemaOwner) {
  const FormKitSchema = args=>{
    const owner = createSchemaOwner(args);
    return {update: props=>owner.update(props),refresh: ()=>owner.refresh(),destroy: remove=>owner.destroy(remove),[destroyWithRemovalRoot]: root=>owner.destroy(false,root)};
  };
  const FormKitRoot = ({host,renderChildren})=>{
    let active = false,dead = false;
    const activate = ()=>{
      if (dead || active) {return;}
      const root = host.getRootNode();
      if (root.nodeType !== 9 && !(root.nodeType === 11 && root.host?.nodeType === 1)) {return;}
      stopPlacement();
      renderChildren(undefined,null,{[formKitDomRoot]: root});active = true;
    };
    const stopPlacement = onHostPlacement(activate);activate();queueMicrotask(activate);
    return {update() {},refresh: activate,destroy() {if (dead) {return;}dead = true;stopPlacement();}};
  };
  FormKitSchema[providerBoundary] = true;FormKitRoot[providerBoundary] = true;
  return {FormKitSchema,FormKitRoot};
}
